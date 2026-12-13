import { describe, expect, it } from "vitest";
import { expectedRevenue, formatAxisMoney, formatMoney } from "./money";

describe("formatMoney", () => {
  it("test_formats_whole_dollars", () => {
    expect(formatMoney(12500)).toBe("$12,500");
  });
});

describe("formatAxisMoney", () => {
  it("test_shortens_axis_money", () => {
    expect(formatAxisMoney(150000)).toBe("$150k");
  });
});

describe("expectedRevenue", () => {
  it("test_expected_revenue_matches_the_backend_halves", () => {
    expect(expectedRevenue(1, 50)).toBe(1);
    expect(expectedRevenue(3, 50)).toBe(2);
  });

  it("test_totals_add_rounded_deals", () => {
    const total = expectedRevenue(1, 50) + expectedRevenue(1, 50);
    expect(total).toBe(2);
    expect(expectedRevenue(2, 50)).toBe(1);
  });
});
