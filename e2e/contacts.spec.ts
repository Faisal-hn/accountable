import { expect, test } from "@playwright/test";
import { attachErrorCollectors } from "./support";

test("test_filter_and_save_without_an_organization", async ({ page }) => {
  const { assertNoErrors } = attachErrorCollectors(page);

  await page.goto("/contacts");
  await expect(page.getByRole("heading", { name: "Contacts" })).toBeVisible();

  const leadChip = page.getByRole("button", { name: /^Lead \d+$/ });
  await expect(leadChip).toBeVisible();
  await leadChip.click();
  await expect(leadChip).toHaveAttribute("aria-pressed", "true");

  const uniqueName = `Zzz E2E Contact ${Date.now()}`;

  await page.getByRole("button", { name: "New contact" }).click();
  const createDialog = page.getByRole("dialog", { name: "New contact" });
  await expect(createDialog).toBeVisible();
  await createDialog.getByLabel(/^Name/).fill(uniqueName);
  // Leave organization as None (default).
  await createDialog.getByRole("button", { name: "Save" }).click();
  await expect(createDialog).toBeHidden();

  await page.getByRole("searchbox", { name: "Search" }).fill(uniqueName);
  const row = page.getByRole("row", { name: new RegExp(uniqueName) });
  await expect(row).toBeVisible();
  await expect(row).toContainText("None");
  await row.click();

  await expect(page.getByRole("heading", { name: uniqueName })).toBeVisible();
  await expect(page.getByText("No organization")).toBeVisible();

  assertNoErrors();
});
