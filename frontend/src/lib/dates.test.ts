import { describe, expect, it } from "vitest";
import {
  followUpGroup,
  followUpLabel,
  formatDate,
  formatDateTime,
  formatDateValue,
  greeting,
} from "./dates";

describe("greeting", () => {
  it("test_greeting_boundaries", () => {
    expect(greeting(new Date(2026, 5, 15, 11, 59))).toBe("Good morning");
    expect(greeting(new Date(2026, 5, 15, 12, 0))).toBe("Good afternoon");
    expect(greeting(new Date(2026, 5, 15, 17, 59))).toBe("Good afternoon");
    expect(greeting(new Date(2026, 5, 15, 18, 0))).toBe("Good evening");
  });
});

describe("formats", () => {
  it("test_formats_dates_and_times", () => {
    expect(formatDate(new Date(2026, 11, 12))).toBe("2026-12-12");
    expect(formatDateValue("2026-12-12")).toBe("2026-12-12");
    expect(formatDateTime(new Date(2026, 11, 12, 16, 40))).toBe(
      "2026-12-12 16:40",
    );
  });
});

describe("follow-ups", () => {
  it("test_follow_up_groups", () => {
    const today = new Date(2026, 5, 15);
    expect(followUpGroup("2026-06-14", today)).toBe("overdue");
    expect(followUpGroup("2026-06-15", today)).toBe("upcoming");
    expect(followUpLabel("2026-06-15", today)).toBe("Today");
    expect(followUpGroup("2026-06-29", today)).toBe("upcoming"); // day 14
    expect(followUpGroup("2026-06-30", today)).toBe("later"); // day 15
  });
});
