import { expect, type Page } from "@playwright/test";

/** Attach console and page-error collectors. Call `assertNoErrors` before the test ends. */
export function attachErrorCollectors(page: Page): {
  assertNoErrors: () => void;
} {
  const errors: string[] = [];

  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(`console.error: ${message.text()}`);
    }
  });

  page.on("pageerror", (error) => {
    errors.push(`pageerror: ${error.message}`);
  });

  return {
    assertNoErrors: () => {
      expect(errors, errors.join("\n")).toEqual([]);
    },
  };
}
