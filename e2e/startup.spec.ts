import { expect, test } from "@playwright/test";
import { attachErrorCollectors } from "./support";

test("test_opens_on_the_dashboard_with_sample_data", async ({ page }) => {
  const { assertNoErrors } = attachErrorCollectors(page);

  await page.goto("/");

  const nav = page.getByRole("navigation", { name: "Main" });
  const links = nav.getByRole("link");
  await expect(links).toHaveCount(5);

  await expect(links.nth(0)).toHaveText("Dashboard");
  await expect(links.nth(1)).toHaveText("Pipeline");
  await expect(links.nth(2)).toHaveText("Deals");
  await expect(links.nth(3)).toHaveText("Contacts");
  await expect(links.nth(4)).toHaveText("Organizations");

  await expect(links.nth(0)).toHaveClass(/shell__link--active/);

  await expect(
    page.getByText(/Good (morning|afternoon|evening)/),
  ).toBeVisible();

  // Sample seed figures are present (not empty zeros).
  const revenueWon = page.getByTestId("figure-revenue-won");
  const dealsWon = page.getByTestId("figure-deals-won");
  const openPipeline = page.getByTestId("figure-open-pipeline");
  const expectedRevenue = page.getByTestId("figure-expected-revenue");
  await expect(revenueWon).toBeVisible();
  await expect(dealsWon).toBeVisible();
  await expect(openPipeline).toBeVisible();
  await expect(expectedRevenue).toBeVisible();

  const revenueText = await revenueWon.locator(".dashboard__figure-value").innerText();
  const dealsText = await dealsWon.locator(".dashboard__figure-value").innerText();
  const openText = await openPipeline.locator(".dashboard__figure-value").innerText();
  const expectedText = await expectedRevenue
    .locator(".dashboard__figure-value")
    .innerText();
  expect(revenueText).not.toBe("$0");
  expect(Number(dealsText)).toBeGreaterThan(0);
  expect(openText).not.toBe("$0");
  expect(expectedText).not.toBe("$0");

  assertNoErrors();
});
