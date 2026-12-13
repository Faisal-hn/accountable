import { describe, expect, it } from "vitest";
import { formatMoney } from "./money";
import { matchesSearch } from "./search";

describe("matchesSearch", () => {
  it("test_search_is_case_insensitive_and_uses_the_visible_cells", () => {
    expect(matchesSearch("PARK", ["Jane Park", "Lead", "None"])).toBe(true);
    expect(matchesSearch("park", ["Jane Park", "Lead", "None"])).toBe(true);
    expect(matchesSearch("zzz", ["Jane Park", "Lead", "None"])).toBe(false);

    const money = formatMoney(12500);
    expect(matchesSearch("12,500", ["Pilot", money])).toBe(true);
    expect(matchesSearch("$12,500", ["Pilot", money])).toBe(true);
  });
});
