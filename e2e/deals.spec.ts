import { expect, test } from "@playwright/test";
import { attachErrorCollectors } from "./support";

test("test_create_edit_and_late_deal", async ({ page, request }) => {
  const { assertNoErrors } = attachErrorCollectors(page);

  const orgs = await request.get("/api/organizations");
  expect(orgs.ok()).toBeTruthy();
  const orgList = (await orgs.json()) as Array<{ id: number; name: string }>;
  expect(orgList.length).toBeGreaterThan(0);
  const org = orgList[0];

  await page.goto("/deals");
  await expect(page.getByRole("heading", { name: "Deals" })).toBeVisible();

  const uniqueName = `Zzz E2E Deal ${Date.now()}`;

  await page.getByRole("button", { name: "New deal" }).click();
  const createDialog = page.getByRole("dialog", { name: "New deal" });
  await expect(createDialog).toBeVisible();
  await createDialog.getByLabel(/^Name/).fill(uniqueName);
  await createDialog.getByLabel(/^Organization/).selectOption({ label: org.name });
  // Leave main contact as None.
  await createDialog.getByLabel(/^Value/).fill("12500");
  await createDialog.getByLabel(/^Probability/).fill("45");
  await createDialog.getByLabel(/^Close date/).fill("2026-06-01");
  await createDialog.getByRole("button", { name: "Save" }).click();
  await expect(createDialog).toBeHidden();

  await page.getByRole("searchbox", { name: "Search" }).fill(uniqueName);
  const row = page.getByRole("row", { name: new RegExp(uniqueName) });
  await expect(row).toBeVisible();
  await expect(row).toContainText("Set by hand");
  await expect(row).toContainText("Late");
  await expect(row).toContainText("None"); // main contact

  await row.click();
  await expect(page.getByRole("heading", { name: uniqueName })).toBeVisible();
  await expect(page.getByText("Set by hand")).toBeVisible();
  await expect(page.getByText(/Late,/)).toBeVisible();

  await page.getByRole("button", { name: `Edit ${uniqueName}` }).click();
  const editDialog = page.getByRole("dialog", { name: "Edit deal" });
  await expect(editDialog).toBeVisible();
  await editDialog.getByLabel(/^Value/).fill("15000");
  await editDialog.getByRole("button", { name: "Save" }).click();
  await expect(editDialog).toBeHidden();
  await expect(page.getByText("$15,000").first()).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: uniqueName })).toBeVisible();
  await expect(page.getByText("$15,000").first()).toBeVisible();
  await expect(page.getByText("Set by hand")).toBeVisible();

  assertNoErrors();
});
