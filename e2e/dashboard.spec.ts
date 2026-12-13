import { expect, test } from "@playwright/test";
import { attachErrorCollectors } from "./support";

type DashboardPayload = {
  revenue_won: number;
  deals_won: number;
  open_pipeline_value: number;
  open_count: number;
  expected_revenue: number;
};

function formatMoney(value: number): string {
  return `$${Math.abs(Math.trunc(value)).toLocaleString("en-US")}`;
}

test("test_charts_and_figures_match_the_api", async ({ page, request }) => {
  const { assertNoErrors } = attachErrorCollectors(page);

  const apiRes = await request.get("/api/dashboard");
  expect(apiRes.ok()).toBeTruthy();
  const api = (await apiRes.json()) as DashboardPayload;

  await page.goto("/");

  await expect(page.getByTestId("revenue-chart")).toBeVisible();
  await expect(page.getByTestId("deals-chart")).toBeVisible();
  await expect(page.getByTestId("pipeline-funnel")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Pipeline by stage" }),
  ).toBeVisible();

  await expect(page.getByTestId("figure-revenue-won")).toContainText(
    formatMoney(api.revenue_won),
  );
  await expect(page.getByTestId("figure-deals-won")).toContainText(
    String(api.deals_won),
  );
  await expect(page.getByTestId("figure-open-pipeline")).toContainText(
    formatMoney(api.open_pipeline_value),
  );
  await expect(page.getByTestId("figure-expected-revenue")).toContainText(
    formatMoney(api.expected_revenue),
  );

  assertNoErrors();
});

test("test_marking_won_updates_the_dashboard_without_a_reload", async ({
  page,
  request,
}) => {
  const { assertNoErrors } = attachErrorCollectors(page);

  const dealsRes = await request.get("/api/deals");
  expect(dealsRes.ok()).toBeTruthy();
  const deals = (await dealsRes.json()) as Array<{
    id: number;
    name: string;
    stage: string;
    value: number;
  }>;
  const open = deals.find((d) =>
    ["New", "Qualified", "Proposal", "Negotiation"].includes(d.stage),
  );
  expect(open).toBeTruthy();
  const deal = open!;

  const beforeRes = await request.get("/api/dashboard");
  expect(beforeRes.ok()).toBeTruthy();
  const before = (await beforeRes.json()) as DashboardPayload;

  await page.goto("/");
  await expect(page.getByTestId("figure-open-pipeline")).toContainText(
    formatMoney(before.open_pipeline_value),
  );
  const openBeforeText = await page
    .getByTestId("figure-open-pipeline")
    .innerText();
  const wonBeforeText = await page.getByTestId("figure-revenue-won").innerText();
  const dealsWonBefore = await page.getByTestId("figure-deals-won").innerText();

  await page.goto(`/deals/${deal.id}`);
  await expect(page.getByRole("heading", { name: deal.name })).toBeVisible();
  await page.getByRole("button", { name: "Mark won" }).click();
  await expect(page.getByText(/marked won/i)).toBeVisible();

  await page.goto("/");
  await expect(page.getByTestId("figure-open-pipeline")).toBeVisible();

  // Without reload after navigation: query refetch should show moved figures.
  await expect(page.getByTestId("figure-open-pipeline")).not.toHaveText(
    openBeforeText,
  );
  await expect(page.getByTestId("figure-revenue-won")).not.toHaveText(
    wonBeforeText,
  );
  await expect(page.getByTestId("figure-deals-won")).not.toHaveText(
    dealsWonBefore,
  );

  const afterRes = await request.get("/api/dashboard");
  const after = (await afterRes.json()) as DashboardPayload;
  expect(after.open_pipeline_value).toBeLessThan(before.open_pipeline_value);
  expect(after.revenue_won).toBeGreaterThan(before.revenue_won);
  expect(after.deals_won).toBe(before.deals_won + 1);

  await expect(page.getByTestId("figure-open-pipeline")).toContainText(
    formatMoney(after.open_pipeline_value),
  );
  await expect(page.getByTestId("figure-revenue-won")).toContainText(
    formatMoney(after.revenue_won),
  );
  await expect(page.getByTestId("figure-deals-won")).toContainText(
    String(after.deals_won),
  );

  assertNoErrors();
});
