import { describe, expect, it } from "vitest";
import {
  USUAL_PROBABILITY,
  applyOptimisticStageChange,
  optimisticTotals,
} from "./stages";

describe("stages", () => {
  it("test_usual_probabilities", () => {
    expect(USUAL_PROBABILITY).toEqual({
      New: 10,
      Qualified: 30,
      Proposal: 50,
      Negotiation: 70,
      Won: 100,
      Lost: 0,
    });
  });

  it("test_optimistic_totals_after_a_stage_change", () => {
    const deals = [
      { id: 1, stage: "Proposal", value: 10000, probability: 70 },
      { id: 2, stage: "Negotiation", value: 5000, probability: 70 },
    ];
    const after = applyOptimisticStageChange(deals, 1, "Negotiation");
    expect(after.find((d) => d.id === 1)?.probability).toBe(70);
    const totals = optimisticTotals(after);
    // Hand-set 70 on Proposal is replaced with Negotiation usual 70;
    // expected for 10000@70 is 7000; Negotiation column: 10000+5000 value, 7000+3500 expected.
    expect(totals.columns.Negotiation.value).toBe(15000);
    expect(totals.columns.Negotiation.expected_revenue).toBe(10500);
    expect(totals.columns.Proposal.value).toBe(0);
  });

  it("test_optimistic_won_sets_close_date", () => {
    const deals = [
      {
        id: 1,
        stage: "Negotiation",
        value: 10000,
        probability: 70,
        close_date: "2026-07-01",
      },
    ];
    const after = applyOptimisticStageChange(deals, 1, "Won", "2026-06-15");
    expect(after[0]?.stage).toBe("Won");
    expect(after[0]?.probability).toBe(100);
    expect(after[0]?.close_date).toBe("2026-06-15");
  });

  it("test_reorder_does_not_change_totals", () => {
    const deals = [
      { id: 1, stage: "New", value: 1000, probability: 10 },
      { id: 2, stage: "New", value: 2000, probability: 10 },
      { id: 3, stage: "Qualified", value: 3000, probability: 30 },
    ];
    const before = optimisticTotals(deals);
    // Reorder is position-only; same deals array yields same totals.
    const after = optimisticTotals([...deals].reverse());
    expect(after).toEqual(before);
  });
});
