import { expect, test, type Locator, type Page } from "@playwright/test";
import { attachErrorCollectors } from "./support";

async function gotoPipeline(page: Page) {
  await page.goto("/pipeline");
  await expect(page.getByRole("heading", { name: "Pipeline" })).toBeVisible();
  await expect(page.getByTestId("pipeline-board")).toBeVisible();
}

function column(page: Page, stage: string) {
  return page.locator(`[data-stage="${stage}"]`);
}

function cardsIn(stageColumn: Locator) {
  return stageColumn.locator("[data-deal-id]");
}

/** Pointer drag with enough steps to clear the 8px activation distance. */
async function dragLocatorTo(
  page: Page,
  source: Locator,
  target: Locator,
  options?: { targetOffset?: { x: number; y: number } },
) {
  const from = await source.boundingBox();
  const to = await target.boundingBox();
  expect(from).toBeTruthy();
  expect(to).toBeTruthy();
  if (!from || !to) return;

  const startX = from.x + from.width / 2;
  const startY = from.y + from.height / 2;
  const endX = to.x + (options?.targetOffset?.x ?? to.width / 2);
  const endY = to.y + (options?.targetOffset?.y ?? to.height / 2);

  await source.hover();
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  // Pass the activation distance, then travel in steps to the target.
  await page.mouse.move(startX + 16, startY + 8, { steps: 6 });
  await page.mouse.move(endX, endY, { steps: 30 });
  await page.waitForTimeout(50);
  await page.mouse.up();
}

function cardByName(root: Locator | Page, name: string) {
  return root.locator(`[data-deal-name="${name}"]`);
}

test("test_drag_across_columns_changes_stage_and_probability", async ({
  page,
  request,
}) => {
  const { assertNoErrors } = attachErrorCollectors(page);

  const orgs = (await (await request.get("/api/organizations")).json()) as Array<{
    id: number;
    name: string;
  }>;
  expect(orgs.length).toBeGreaterThan(0);
  const dealName = `Zzz Pipeline Drag ${Date.now()}`;
  const created = await request.post("/api/deals", {
    data: {
      name: dealName,
      organization_id: orgs[0].id,
      value: 10000,
      stage: "New",
      probability: 10,
    },
  });
  expect(created.ok()).toBeTruthy();
  const createdDeal = (await created.json()) as { id: number };

  await gotoPipeline(page);

  const expectedBefore = await page.getByTestId("expected-revenue").innerText();
  const newValueBefore = await column(page, "New")
    .locator(".pipeline-column__value")
    .innerText();
  const qualifiedValueBefore = await column(page, "Qualified")
    .locator(".pipeline-column__value")
    .innerText();

  const newCol = column(page, "New");
  const card = cardByName(newCol, dealName);
  await expect(card).toBeVisible();

  const qualifiedCol = column(page, "Qualified");
  const qualifiedTarget = cardsIn(qualifiedCol).first();
  await expect(qualifiedTarget).toBeVisible();

  const moveResponsePromise = page.waitForResponse(
    (res) =>
      res.url().includes(`/api/deals/${createdDeal.id}/move`) &&
      res.request().method() === "POST",
  );
  await dragLocatorTo(page, card, qualifiedTarget);
  const moveResponse = await moveResponsePromise;
  expect(moveResponse.ok()).toBeTruthy();
  const moveBody = (await moveResponse.json()) as {
    deal: { stage: string; probability: number };
    open_pipeline_expected: number;
  };
  expect(moveBody.deal.stage).toBe("Qualified");
  expect(moveBody.deal.probability).toBe(30);

  await expect(cardByName(qualifiedCol, dealName)).toBeVisible({
    timeout: 10000,
  });

  // Still open, so open-pipeline value can stay put; expected revenue and
  // column totals must move with the 10% → 30% probability change.
  await expect
    .poll(async () => page.getByTestId("expected-revenue").innerText())
    .not.toBe(expectedBefore);
  await expect
    .poll(async () =>
      column(page, "New").locator(".pipeline-column__value").innerText(),
    )
    .not.toBe(newValueBefore);
  await expect
    .poll(async () =>
      column(page, "Qualified").locator(".pipeline-column__value").innerText(),
    )
    .not.toBe(qualifiedValueBefore);

  await page.goto("/deals");
  await page.getByRole("searchbox", { name: "Search" }).fill(dealName);
  const row = page.getByRole("row", { name: new RegExp(dealName) });
  await expect(row).toBeVisible();
  await expect(row).toContainText("Qualified");
  await expect(row).toContainText("30%");

  assertNoErrors();
});

test("test_reorder_inside_a_column_survives_a_reload", async ({
  page,
  request,
}) => {
  const { assertNoErrors } = attachErrorCollectors(page);

  const orgs = (await (await request.get("/api/organizations")).json()) as Array<{
    id: number;
    name: string;
  }>;
  const stamp = Date.now();
  const topName = `Zzz Reorder Top ${stamp}`;
  const bottomName = `Zzz Reorder Bottom ${stamp}`;
  for (const name of [bottomName, topName]) {
    // Created last lands at position 0; create bottom first so top ends above it.
    const res = await request.post("/api/deals", {
      data: {
        name,
        organization_id: orgs[0].id,
        value: 1000,
        stage: "New",
        probability: 10,
      },
    });
    expect(res.ok()).toBeTruthy();
  }

  await gotoPipeline(page);

  const newCol = column(page, "New");
  await expect(cardByName(newCol, topName)).toBeVisible();
  await expect(cardByName(newCol, bottomName)).toBeVisible();
  await expect(cardsIn(newCol).nth(0)).toHaveAttribute(
    "data-deal-name",
    topName,
  );
  await expect(cardsIn(newCol).nth(1)).toHaveAttribute(
    "data-deal-name",
    bottomName,
  );

  // Drop the second card above the first (index 0).
  await dragLocatorTo(
    page,
    cardByName(newCol, bottomName),
    cardByName(newCol, topName),
    { targetOffset: { x: 20, y: 4 } },
  );

  await expect
    .poll(async () => cardsIn(newCol).nth(0).getAttribute("data-deal-name"))
    .toBe(bottomName);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Pipeline" })).toBeVisible();
  await expect(cardsIn(column(page, "New")).nth(0)).toHaveAttribute(
    "data-deal-name",
    bottomName,
  );
  await expect(cardsIn(column(page, "New")).nth(1)).toHaveAttribute(
    "data-deal-name",
    topName,
  );

  assertNoErrors();
});

test("test_keyboard_move", async ({ page, request }) => {
  const { assertNoErrors } = attachErrorCollectors(page);

  const orgs = (await (await request.get("/api/organizations")).json()) as Array<{
    id: number;
    name: string;
  }>;
  const dealName = `Zzz Pipeline Key ${Date.now()}`;
  const created = await request.post("/api/deals", {
    data: {
      name: dealName,
      organization_id: orgs[0].id,
      value: 2000,
      stage: "New",
      probability: 10,
    },
  });
  expect(created.ok()).toBeTruthy();
  const createdDeal = (await created.json()) as { id: number };
  const dealId = createdDeal.id;

  await gotoPipeline(page);

  const newCol = column(page, "New");
  const card = cardByName(newCol, dealName);
  await expect(card).toBeVisible();

  await card.focus();
  await expect(card).toBeFocused();

  const moveResponsePromise = page.waitForResponse(
    (res) =>
      res.url().includes(`/api/deals/${dealId}/move`) &&
      res.request().method() === "POST",
    { timeout: 15000 },
  );

  // dnd-kit: Space/Enter picks up, arrows move, Space/Enter drops.
  await page.keyboard.press("Space");
  await page.waitForTimeout(150);
  for (let i = 0; i < 10; i += 1) {
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(50);
  }
  await page.keyboard.press("Space");

  const moveResponse = await moveResponsePromise;
  expect(moveResponse.ok()).toBeTruthy();
  const body = (await moveResponse.json()) as {
    deal: { stage: string; id: number };
  };
  expect(body.deal.id).toBe(dealId);
  expect(body.deal.stage).not.toBe("New");

  await expect(page.getByRole("heading", { name: "Pipeline" })).toBeVisible();
  await expect(
    cardByName(column(page, body.deal.stage), dealName),
  ).toBeVisible({ timeout: 10000 });

  const deals = (await (await request.get("/api/deals")).json()) as Array<{
    id: number;
    stage: string;
  }>;
  expect(deals.find((d) => d.id === dealId)?.stage).toBe(body.deal.stage);

  assertNoErrors();
});

test("test_add_from_a_column", async ({ page, request }) => {
  const { assertNoErrors } = attachErrorCollectors(page);
  await gotoPipeline(page);

  const orgs = (await (await request.get("/api/organizations")).json()) as Array<{
    id: number;
    name: string;
  }>;
  expect(orgs.length).toBeGreaterThan(0);
  const org = orgs[0];
  const uniqueName = `Zzz Pipeline Add ${Date.now()}`;

  await page
    .getByRole("button", { name: "New deal in Proposal" })
    .click();
  const dialog = page.getByRole("dialog", { name: "New deal" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('select[name="stage"]')).toHaveValue("Proposal");
  await dialog.getByLabel(/^Name/).fill(uniqueName);
  await dialog.getByLabel(/^Organization/).selectOption({ label: org.name });
  await dialog.getByLabel(/^Value/).fill("9000");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  const proposalCards = cardsIn(column(page, "Proposal"));
  await expect(proposalCards.first()).toHaveAttribute(
    "data-deal-name",
    uniqueName,
  );

  assertNoErrors();
});

test("test_search_does_not_change_totals", async ({ page }) => {
  const { assertNoErrors } = attachErrorCollectors(page);
  await gotoPipeline(page);

  // Wait for seeded open deals so we don't snapshot the empty loading totals.
  await expect(cardsIn(column(page, "New")).first()).toBeVisible();
  await expect(page.getByTestId("open-pipeline-value")).not.toHaveText("$0");

  const openValue = await page.getByTestId("open-pipeline-value").innerText();
  const expected = await page.getByTestId("expected-revenue").innerText();
  const late = await page.getByTestId("late-count").innerText();

  const firstCard = cardsIn(column(page, "New")).first();
  const dealName = (await firstCard.getAttribute("data-deal-name")) ?? "";
  expect(dealName.length).toBeGreaterThan(0);

  await page.getByRole("searchbox", { name: "Search" }).fill(dealName);

  await expect(
    page.getByText(/Showing \d+ of \d+ deals\. Totals include every deal\./),
  ).toBeVisible();

  await expect(page.getByTestId("open-pipeline-value")).toHaveText(openValue);
  await expect(page.getByTestId("expected-revenue")).toHaveText(expected);
  await expect(page.getByTestId("late-count")).toHaveText(late);

  // Only matching cards remain visible.
  const visible = page.locator("[data-deal-id]");
  await expect(visible).toHaveCount(1);
  await expect(visible.first()).toHaveAttribute("data-deal-name", dealName);

  assertNoErrors();
});
