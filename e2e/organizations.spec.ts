import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { E2E_DB_PATH } from "./dbPath";
import { attachErrorCollectors } from "./support";

const repoRoot = path.resolve(__dirname, "..");

function assertUnlinked(contactIds: number[], dealIds: number[]) {
  const script = `
import sqlite3
conn = sqlite3.connect(${JSON.stringify(E2E_DB_PATH)})
cur = conn.cursor()
for cid in ${JSON.stringify(contactIds)}:
    row = cur.execute("SELECT organization_id FROM contacts WHERE id=?", (cid,)).fetchone()
    assert row is not None, f"contact {cid} missing"
    assert row[0] is None, f"contact {cid} still linked"
for did in ${JSON.stringify(dealIds)}:
    row = cur.execute("SELECT organization_id FROM deals WHERE id=?", (did,)).fetchone()
    assert row is not None, f"deal {did} missing"
    assert row[0] is None, f"deal {did} still linked"
print("ok")
`;
  const out = execFileSync("uv", ["run", "python", "-c", script], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  expect(out.trim()).toBe("ok");
}

test("test_search_sort_create_edit_and_delete", async ({ page, request }) => {
  const { assertNoErrors } = attachErrorCollectors(page);

  await page.goto("/organizations");
  await expect(page.getByRole("heading", { name: "Organizations" })).toBeVisible();

  const uniqueName = `Zzz E2E Org ${Date.now()}`;

  await page.getByRole("button", { name: "New organization" }).click();
  const createDialog = page.getByRole("dialog", { name: "New organization" });
  await expect(createDialog).toBeVisible();
  await createDialog.getByLabel(/^Name/).fill(uniqueName);
  await createDialog.getByLabel(/^Industry/).fill("Testing");
  await createDialog.getByLabel(/^Website/).fill("zzz-e2e.example");
  await createDialog.getByRole("button", { name: "Save" }).click();
  await expect(createDialog).toBeHidden();

  const search = page.getByRole("searchbox", { name: "Search" });
  await search.fill("Zzz E2E");
  await expect(page.getByText(/of \d+ organizations/)).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(uniqueName) })).toBeVisible();

  // Reverse name sort (default is A–Z; one click → Z–A).
  await page.getByRole("button", { name: /^Name/ }).click();
  const firstDataRow = page.locator(".data-table__row").first();
  await expect(firstDataRow).toContainText(uniqueName);

  await page.getByRole("button", { name: `Edit ${uniqueName}` }).click();
  const editDialog = page.getByRole("dialog", { name: "Edit organization" });
  await expect(editDialog).toBeVisible();
  await editDialog.getByLabel(/^Industry/).fill("Edited Industry");
  await editDialog.getByRole("button", { name: "Save" }).click();
  await expect(editDialog).toBeHidden();

  await page.reload();
  await search.fill("Zzz E2E");
  await expect(page.getByRole("row", { name: new RegExp(uniqueName) })).toContainText(
    "Edited Industry",
  );

  // Delete a seeded org that has contacts and deals; verify unlink.
  const orgs = await request.get("/api/organizations").then((r) => r.json());
  const target = orgs.find(
    (o: { name: string; contact_count: number; open_deal_count: number }) =>
      o.name !== uniqueName && o.contact_count > 0,
  );
  expect(target).toBeTruthy();

  const detail = await request
    .get(`/api/organizations/${target.id}`)
    .then((r) => r.json());
  expect(detail.deals.length).toBeGreaterThan(0);
  const preview = await request
    .get(`/api/organizations/${target.id}/delete-preview`)
    .then((r) => r.json());
  expect(preview.contact_count).toBe(detail.contacts.length);
  expect(preview.deal_count).toBe(detail.deals.length);

  const contactIds = detail.contacts.map((c: { id: number }) => c.id);
  const dealIds = detail.deals.map((d: { id: number }) => d.id);

  await search.fill("");
  await page.getByRole("button", { name: `Delete ${target.name}` }).click();

  const contactsLabel =
    preview.contact_count === 1
      ? "1 contact"
      : `${preview.contact_count} contacts`;
  const dealsLabel =
    preview.deal_count === 1 ? "1 deal" : `${preview.deal_count} deals`;
  const message = `Delete ${target.name}? Its ${contactsLabel} and ${dealsLabel} will be kept, with no organization. This can't be undone.`;

  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText(message);
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(confirm).toBeHidden();

  await expect(page.getByRole("button", { name: `Delete ${target.name}` })).toHaveCount(
    0,
  );

  const gone = await request.get(`/api/organizations/${target.id}`);
  expect(gone.status()).toBe(404);

  assertUnlinked(contactIds, dealIds);

  // Clean up the org we created.
  await search.fill("Zzz E2E");
  await page.getByRole("button", { name: `Delete ${uniqueName}` }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();

  assertNoErrors();
});
