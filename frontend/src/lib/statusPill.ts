import type { ContactStatus, DealStage } from "../api/types";

/** Contact status pill fill; text is always Midnight. */
export function contactStatusFill(status: ContactStatus): string {
  switch (status) {
    case "Lead":
      return "var(--color-mist)";
    case "Qualified":
      return "var(--color-marigold)";
    case "Customer":
      return "var(--color-sea)";
  }
}

/** Stage pill fill from spec 2.1. */
export function stageFill(stage: DealStage | string): string {
  switch (stage) {
    case "New":
      return "var(--color-sea)";
    case "Qualified":
      return "var(--color-marigold)";
    case "Proposal":
      return "var(--color-coral)";
    case "Negotiation":
      return "var(--color-cerulean-text)";
    case "Won":
      return "var(--color-ink)";
    case "Lost":
      return "var(--color-mist)";
    default:
      return "var(--color-mist)";
  }
}

/** Text color on the stage pill fill. */
export function stageTextColor(stage: DealStage | string): string {
  if (stage === "Negotiation" || stage === "Won") return "#ffffff";
  return "var(--color-ink)";
}
