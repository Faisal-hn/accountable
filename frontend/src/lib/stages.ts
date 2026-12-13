/** Stage probabilities and optimistic pipeline column totals. */

import { expectedRevenue } from "./money";

export const STAGES = [
  "New",
  "Qualified",
  "Proposal",
  "Negotiation",
  "Won",
  "Lost",
] as const;

export type Stage = (typeof STAGES)[number];

export const OPEN_STAGES: Stage[] = [
  "New",
  "Qualified",
  "Proposal",
  "Negotiation",
];

export const USUAL_PROBABILITY: Record<Stage, number> = {
  New: 10,
  Qualified: 30,
  Proposal: 50,
  Negotiation: 70,
  Won: 100,
  Lost: 0,
};

export function usualProbability(stage: Stage): number {
  return USUAL_PROBABILITY[stage];
}

export function isOpenStage(stage: string): stage is Stage {
  return (OPEN_STAGES as string[]).includes(stage);
}

export type DealLike = {
  id: number;
  stage: string;
  value: number;
  probability: number;
  close_date?: string | null;
};

export type ColumnTotals = {
  value: number;
  expected_revenue: number;
};

export type PipelineTotals = {
  open_pipeline_value: number;
  open_pipeline_expected: number;
  columns: Record<string, ColumnTotals>;
};

/** Recompute open and per-column totals after an optimistic board update. */
export function optimisticTotals(deals: DealLike[]): PipelineTotals {
  const columns: Record<string, ColumnTotals> = {};
  for (const stage of STAGES) {
    columns[stage] = { value: 0, expected_revenue: 0 };
  }
  let openValue = 0;
  let openExpected = 0;
  for (const deal of deals) {
    const stage = deal.stage;
    const exp = expectedRevenue(deal.value, deal.probability);
    if (!columns[stage]) {
      columns[stage] = { value: 0, expected_revenue: 0 };
    }
    columns[stage].value += deal.value;
    columns[stage].expected_revenue += exp;
    if (isOpenStage(stage)) {
      openValue += deal.value;
      openExpected += exp;
    }
  }
  return {
    open_pipeline_value: openValue,
    open_pipeline_expected: openExpected,
    columns,
  };
}

/**
 * Apply a stage change locally: replace hand-set probability with the usual
 * value for the destination stage (board/deal-page moves pass no override).
 * Won/Lost also set ``close_date`` to ``asOf`` (app today from ``/api/meta``).
 */
export function applyOptimisticStageChange<T extends DealLike>(
  deals: T[],
  dealId: number,
  newStage: Stage,
  asOf?: string,
): T[] {
  return deals.map((deal) => {
    if (deal.id !== dealId) return deal;
    const next: T = {
      ...deal,
      stage: newStage,
      probability: usualProbability(newStage),
    };
    if ((newStage === "Won" || newStage === "Lost") && asOf) {
      return { ...next, close_date: asOf };
    }
    return next;
  });
}
