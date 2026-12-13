import { expect, test } from "@playwright/test";
import { attachErrorCollectors } from "./support";

test("test_log_activity_on_a_contact_and_a_deal", async ({ page, request }) => {
  const { assertNoErrors } = attachErrorCollectors(page);

  const contactsRes = await request.get("/api/contacts");
  expect(contactsRes.ok()).toBeTruthy();
  const contacts = (await contactsRes.json()) as Array<{
    id: number;
    name: string;
  }>;
  expect(contacts.length).toBeGreaterThan(0);

  const dealsRes = await request.get("/api/deals");
  expect(dealsRes.ok()).toBeTruthy();
  const deals = (await dealsRes.json()) as Array<{
    id: number;
    name: string;
    main_contact_id: number | null;
    stage: string;
  }>;
  const dealWithContact = deals.find((d) => d.main_contact_id != null);
  expect(dealWithContact).toBeTruthy();
  const deal = dealWithContact!;
  const contactId = deal.main_contact_id!;

  const stamp = Date.now();
  const contactNote = `E2E contact note ${stamp}`;
  const dealNote = `E2E deal note ${stamp}`;

  await page.goto(`/contacts/${contactId}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Log activity" }).click();
  const contactDialog = page.getByRole("dialog", { name: "Log activity" });
  await expect(contactDialog).toBeVisible();
  await contactDialog.getByLabel(/^Description/).fill(contactNote);
  await contactDialog.getByRole("button", { name: "Save" }).click();
  await expect(contactDialog).toBeHidden();
  await expect(page.getByText(contactNote).first()).toBeVisible();

  await page.goto(`/deals/${deal.id}`);
  await expect(page.getByRole("heading", { name: deal.name })).toBeVisible();
  await page.getByRole("button", { name: "Log activity" }).click();
  const dealDialog = page.getByRole("dialog", { name: "Log activity" });
  await expect(dealDialog).toBeVisible();
  await dealDialog.getByLabel(/^Description/).fill(dealNote);
  await dealDialog.getByRole("button", { name: "Save" }).click();
  await expect(dealDialog).toBeHidden();
  const dealTimeline = page.locator(".deal-page__timeline");
  await expect(dealTimeline.getByText(dealNote).first()).toBeVisible();

  await page.goto(`/contacts/${contactId}`);
  await expect(page.getByText(dealNote).first()).toBeVisible();
  await expect(page.getByText(deal.name).first()).toBeVisible();
  // Newest first: deal note should appear before the earlier contact note in the list
  const timelineText = await page.locator(".contact-page__timeline").innerText();
  expect(timelineText.indexOf(dealNote)).toBeLessThan(
    timelineText.indexOf(contactNote),
  );

  assertNoErrors();
});

test("test_stage_change_appears_on_the_timeline_and_the_dashboard", async ({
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
  }>;
  const proposal = deals.find((d) => d.stage === "Proposal");
  expect(proposal).toBeTruthy();
  const deal = proposal!;

  await page.goto(`/deals/${deal.id}`);
  await expect(page.getByRole("heading", { name: deal.name })).toBeVisible();
  await page.getByRole("button", { name: "Negotiation", exact: true }).click();
  await expect(
    page.getByText("Moved from Proposal to Negotiation"),
  ).toBeVisible();

  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Recent activity" }),
  ).toBeVisible();
  await expect(
    page.getByText("Moved from Proposal to Negotiation").first(),
  ).toBeVisible();

  assertNoErrors();
});

test("test_follow_up_can_be_marked_done", async ({ page, request }) => {
  const { assertNoErrors } = attachErrorCollectors(page);

  const dashRes = await request.get("/api/dashboard");
  expect(dashRes.ok()).toBeTruthy();
  const dash = (await dashRes.json()) as {
    follow_ups: Array<{ id: number; description: string }>;
  };
  expect(dash.follow_ups.length).toBeGreaterThan(0);
  const target = dash.follow_ups[0];

  await page.goto("/");
  const followUps = page.locator("section").filter({
    has: page.getByRole("heading", { name: "Follow-ups" }),
  });
  await expect(followUps.getByRole("heading", { name: "Follow-ups" })).toBeVisible();
  await expect(followUps.getByText(target.description).first()).toBeVisible();

  await followUps
    .getByRole("checkbox", {
      name: `Mark follow-up done: ${target.description}`,
    })
    .click();

  await expect(followUps.getByText(target.description)).toHaveCount(0);

  await page.reload();
  const followUpsAgain = page.locator("section").filter({
    has: page.getByRole("heading", { name: "Follow-ups" }),
  });
  await expect(
    followUpsAgain.getByRole("heading", { name: "Follow-ups" }),
  ).toBeVisible();
  await expect(followUpsAgain.getByText(target.description)).toHaveCount(0);

  assertNoErrors();
});

test("test_edit_and_delete_an_activity", async ({ page, request }) => {
  const { assertNoErrors } = attachErrorCollectors(page);

  const contactsRes = await request.get("/api/contacts");
  expect(contactsRes.ok()).toBeTruthy();
  const contacts = (await contactsRes.json()) as Array<{ id: number }>;
  const contactId = contacts[0].id;
  const stamp = Date.now();
  const original = `E2E edit me ${stamp}`;
  const edited = `E2E edited ${stamp}`;

  await page.goto(`/contacts/${contactId}`);
  await page.getByRole("button", { name: "Log activity" }).click();
  const logDialog = page.getByRole("dialog", { name: "Log activity" });
  await logDialog.getByLabel(/^Description/).fill(original);
  await logDialog.getByRole("button", { name: "Save" }).click();
  await expect(logDialog).toBeHidden();
  await expect(page.getByText(original).first()).toBeVisible();

  await page.getByRole("button", { name: `Edit ${original}` }).click();
  const editDialog = page.getByRole("dialog", { name: "Edit activity" });
  await expect(editDialog).toBeVisible();
  await editDialog.getByLabel(/^Description/).fill(edited);
  await editDialog.getByRole("button", { name: "Save" }).click();
  await expect(editDialog).toBeHidden();
  await expect(page.getByText(edited).first()).toBeVisible();

  await page.getByRole("button", { name: `Delete ${edited}` }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText(
    "Delete this activity? This can't be undone.",
  );
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText(edited)).toHaveCount(0);

  await page.reload();
  await expect(page.getByText(edited)).toHaveCount(0);

  assertNoErrors();
});
