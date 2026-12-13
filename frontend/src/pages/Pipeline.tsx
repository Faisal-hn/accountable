import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useNavigate } from "react-router-dom";
import {
  ApiError,
  contactsApi,
  dealsApi,
  metaApi,
  organizationsApi,
} from "../api/client";
import type { DealListItem, DealStage } from "../api/types";
import { DealForm } from "../components/DealForm";
import { Dialog } from "../components/Dialog";
import { useNotice } from "../components/Notice";
import { dealMarkedNotice } from "../lib/dealCopy";
import { formatDateValue } from "../lib/dates";
import { expectedRevenue, formatMoney } from "../lib/money";
import { matchesSearch } from "../lib/search";
import {
  OPEN_STAGES,
  STAGES,
  applyOptimisticStageChange,
  isOpenStage,
  optimisticTotals,
  usualProbability,
  type Stage,
} from "../lib/stages";
import { stageFill, stageTextColor } from "../lib/statusPill";

const COLUMN_WIDTHS = "1.2fr 1.2fr 1.2fr 1.2fr 0.82fr 0.7fr";
const MIX_COLORS: Record<string, string> = {
  New: "var(--color-sea)",
  Qualified: "var(--color-marigold)",
  Proposal: "var(--color-coral)",
  Negotiation: "var(--color-cerulean)",
};

type ColumnMap = Record<Stage, number[]>;

type PipelineSnapshot = {
  open_pipeline_value: number;
  open_pipeline_expected: number;
  open_count: number;
  late_count: number;
  columns: Record<string, { value: number; expected_revenue: number }>;
};

function emptyColumns(): ColumnMap {
  return {
    New: [],
    Qualified: [],
    Proposal: [],
    Negotiation: [],
    Won: [],
    Lost: [],
  };
}

function groupByStage(deals: DealListItem[]): ColumnMap {
  const columns = emptyColumns();
  const sorted = [...deals].sort(
    (a, b) => a.position - b.position || a.id - b.id,
  );
  for (const deal of sorted) {
    if ((STAGES as readonly string[]).includes(deal.stage)) {
      columns[deal.stage as Stage].push(deal.id);
    }
  }
  return columns;
}

function findContainer(
  columns: ColumnMap,
  id: UniqueIdentifier | undefined | null,
): Stage | undefined {
  if (id == null) return undefined;
  if ((STAGES as readonly string[]).includes(String(id))) {
    return id as Stage;
  }
  const numeric = typeof id === "number" ? id : Number(id);
  return STAGES.find((stage) => columns[stage].includes(numeric));
}

function snapshotFromDeals(deals: DealListItem[]): PipelineSnapshot {
  const totals = optimisticTotals(deals);
  const open = deals.filter((d) => isOpenStage(d.stage));
  return {
    ...totals,
    open_count: open.length,
    late_count: open.filter((d) => d.days_late != null).length,
  };
}

/** Apply stage/probability rules and rewrite positions for an optimistic drop. */
function applyOptimisticMove(
  deals: DealListItem[],
  dealId: number,
  newStage: Stage,
  index: number,
  asOf?: string,
): DealListItem[] {
  const current = deals.find((d) => d.id === dealId);
  if (!current) return deals;

  let nextDeals = deals;
  if (current.stage !== newStage) {
    nextDeals = applyOptimisticStageChange(deals, dealId, newStage, asOf).map(
      (deal) => {
        if (deal.id !== dealId) return deal;
        const probability = usualProbability(newStage);
        const closed = newStage === "Won" || newStage === "Lost";
        return {
          ...deal,
          probability,
          expected_revenue: expectedRevenue(deal.value, probability),
          probability_set_by_hand: false,
          days_late: closed ? null : deal.days_late,
          close_date: closed && asOf ? asOf : deal.close_date,
        };
      },
    );
  }

  const byStage = emptyColumns();
  for (const stage of STAGES) {
    byStage[stage] = nextDeals
      .filter((d) => d.stage === stage && d.id !== dealId)
      .sort((a, b) => a.position - b.position || a.id - b.id)
      .map((d) => d.id);
  }
  const insertAt = Math.min(Math.max(index, 0), byStage[newStage].length);
  byStage[newStage].splice(insertAt, 0, dealId);

  const positionById = new Map<number, { stage: Stage; position: number }>();
  for (const stage of STAGES) {
    byStage[stage].forEach((id, position) => {
      positionById.set(id, { stage, position });
    });
  }

  return nextDeals.map((deal) => {
    const placed = positionById.get(deal.id);
    if (!placed) return deal;
    return { ...deal, stage: placed.stage, position: placed.position };
  });
}

function sharePercents(
  columns: PipelineSnapshot["columns"],
  openValue: number,
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const stage of OPEN_STAGES) {
    if (openValue <= 0) {
      result[stage] = 0;
    } else {
      result[stage] = Math.round(
        ((columns[stage]?.value ?? 0) / openValue) * 100,
      );
    }
  }
  return result;
}

export function Pipeline() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const boardRef = useRef<HTMLDivElement>(null);
  const ignoreClickRef = useRef(false);
  const columnsRef = useRef<ColumnMap>(emptyColumns);
  const dragOriginRef = useRef<ColumnMap | null>(null);
  const localDealsRef = useRef<DealListItem[]>([]);

  const [search, setSearch] = useState("");
  const [createStage, setCreateStage] = useState<DealStage | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [columns, setColumns] = useState<ColumnMap>(emptyColumns);
  const [localDeals, setLocalDeals] = useState<DealListItem[]>([]);
  const [snapshot, setSnapshot] = useState<PipelineSnapshot | null>(null);
  const [activeId, setActiveId] = useState<UniqueIdentifier | null>(null);

  const listQuery = useQuery({
    queryKey: ["deals"],
    queryFn: dealsApi.list,
  });

  const metaQuery = useQuery({
    queryKey: ["meta"],
    queryFn: metaApi.get,
  });

  const orgsQuery = useQuery({
    queryKey: ["organizations"],
    queryFn: organizationsApi.list,
  });

  const contactsQuery = useQuery({
    queryKey: ["contacts"],
    queryFn: contactsApi.list,
  });

  const searchActive = search.trim().length > 0;
  const dragEnabled = !searchActive;

  useEffect(() => {
    columnsRef.current = columns;
  }, [columns]);

  useEffect(() => {
    localDealsRef.current = localDeals;
  }, [localDeals]);

  useEffect(() => {
    if (!listQuery.data) return;
    if (activeId != null) return;
    setLocalDeals(listQuery.data);
    setColumns(groupByStage(listQuery.data));
    setSnapshot(snapshotFromDeals(listQuery.data));
  }, [listQuery.data, activeId]);

  const dealsById = useMemo(() => {
    const map = new Map<number, DealListItem>();
    for (const deal of localDeals) map.set(deal.id, deal);
    return map;
  }, [localDeals]);

  const filteredIds = useMemo(() => {
    if (!searchActive) {
      return new Set(localDeals.map((d) => d.id));
    }
    const matched = localDeals.filter((deal) =>
      matchesSearch(search, [
        deal.name,
        deal.organization_name,
        deal.main_contact_name,
      ]),
    );
    return new Set(matched.map((d) => d.id));
  }, [localDeals, search, searchActive]);

  const visibleColumns = useMemo(() => {
    const next = emptyColumns();
    for (const stage of STAGES) {
      next[stage] = columns[stage].filter((id) => filteredIds.has(id));
    }
    return next;
  }, [columns, filteredIds]);

  const figures = snapshot ?? {
    open_pipeline_value: 0,
    open_pipeline_expected: 0,
    open_count: 0,
    late_count: 0,
    columns: Object.fromEntries(
      STAGES.map((s) => [s, { value: 0, expected_revenue: 0 }]),
    ),
  };
  const percents = sharePercents(
    figures.columns,
    figures.open_pipeline_value,
  );

  const orgOptions = useMemo(
    () =>
      (orgsQuery.data ?? [])
        .map((org) => ({ id: org.id, name: org.name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [orgsQuery.data],
  );
  const contactOptions = useMemo(
    () =>
      (contactsQuery.data ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        organization_id: c.organization_id,
      })),
    [contactsQuery.data],
  );

  const invalidate = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["deals"] });
    await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  }, [queryClient]);

  const createMutation = useMutation({
    mutationFn: dealsApi.create,
    onSuccess: async () => {
      setCreateStage(null);
      setServerErrors({});
      await invalidate();
    },
    onError: (error: unknown) => {
      if (error instanceof ApiError && Object.keys(error.fields).length) {
        setServerErrors(error.fields);
      } else if (error instanceof ApiError) {
        notify(error.message);
      }
    },
  });

  const moveMutation = useMutation({
    mutationFn: ({
      id,
      stage,
      index,
    }: {
      id: number;
      stage: Stage;
      index: number;
    }) => dealsApi.move(id, { stage, index }),
    onSuccess: async (result) => {
      setSnapshot({
        open_pipeline_value: result.open_pipeline_value,
        open_pipeline_expected: result.open_pipeline_expected,
        open_count: result.open_count,
        late_count: result.late_count,
        columns: result.columns,
      });
      setLocalDeals((prev) => {
        const others = prev.filter((d) => d.id !== result.deal.id);
        return [...others, result.deal];
      });
      await invalidate();
      if (result.marked === "won" || result.marked === "lost") {
        notify(
          dealMarkedNotice({
            name: result.deal.name,
            marked: result.marked,
            closeDate: formatDateValue(
              result.close_date ?? result.deal.close_date ?? "",
            ),
            contactBecameCustomer: result.contact_became_customer,
            contactName: result.contact_name,
          }),
        );
      }
    },
    onError: (error: unknown, variables) => {
      if (listQuery.data) {
        setLocalDeals(listQuery.data);
        setColumns(groupByStage(listQuery.data));
        setSnapshot(snapshotFromDeals(listQuery.data));
      }
      const message =
        error instanceof ApiError
          ? error.message
          : "Could not move that deal.";
      notify(message);
      void variables;
    },
  });

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  function handleDragStart(event: DragStartEvent) {
    if (!dragEnabled) return;
    ignoreClickRef.current = true;
    setActiveId(event.active.id);
    dragOriginRef.current = columnsRef.current;
  }

  function handleDragOver(event: DragOverEvent) {
    const { active, over } = event;
    if (!over || !dragEnabled) return;

    const activeIdNum = Number(active.id);
    setColumns((prev) => {
      const activeContainer = findContainer(prev, active.id);
      const overContainer = findContainer(prev, over.id);
      if (!activeContainer || !overContainer) return prev;
      if (activeContainer === overContainer) return prev;

      const activeItems = [...prev[activeContainer]];
      const overItems = [...prev[overContainer]];
      const activeIndex = activeItems.indexOf(activeIdNum);
      if (activeIndex < 0) return prev;

      let newIndex: number;
      if ((STAGES as readonly string[]).includes(String(over.id))) {
        newIndex = overItems.length + 1;
      } else {
        const overIndex = overItems.indexOf(Number(over.id));
        const isBelowOverItem =
          Boolean(active.rect.current.translated) &&
          (active.rect.current.translated?.top ?? 0) >
            over.rect.top + over.rect.height;
        const modifier = isBelowOverItem ? 1 : 0;
        newIndex = overIndex >= 0 ? overIndex + modifier : overItems.length + 1;
      }

      return {
        ...prev,
        [activeContainer]: activeItems.filter((id) => id !== activeIdNum),
        [overContainer]: [
          ...overItems.slice(0, newIndex),
          activeIdNum,
          ...overItems.slice(newIndex),
        ],
      };
    });
  }

  function finishMove(dealId: number, stage: Stage, index: number) {
    const before = localDealsRef.current;
    const asOf = metaQuery.data?.today;
    const optimistic = applyOptimisticMove(before, dealId, stage, index, asOf);
    setLocalDeals(optimistic);
    setColumns(groupByStage(optimistic));
    setSnapshot(snapshotFromDeals(optimistic));
    moveMutation.mutate({ id: dealId, stage, index });
  }

  function resolveDrop(
    origin: ColumnMap,
    current: ColumnMap,
    active: UniqueIdentifier,
    over: UniqueIdentifier,
  ): { stage: Stage; index: number } | null {
    const dealId = Number(active);
    const fromStage = findContainer(origin, active);
    if (!fromStage) return null;

    const toStage =
      findContainer(current, over) ??
      findContainer(origin, over) ??
      ((STAGES as readonly string[]).includes(String(over))
        ? (over as Stage)
        : undefined);
    if (!toStage) return null;

    if (fromStage === toStage) {
      const items = [...origin[fromStage]];
      const oldIndex = items.indexOf(dealId);
      const overIndex = (STAGES as readonly string[]).includes(String(over))
        ? items.length - 1
        : items.indexOf(Number(over));
      if (oldIndex < 0 || overIndex < 0) return null;
      if (oldIndex === overIndex) return null;
      const reordered = arrayMove(items, oldIndex, overIndex);
      return { stage: toStage, index: reordered.indexOf(dealId) };
    }

    // Prefer the live board order after onDragOver, else insert at the over card.
    if (current[toStage].includes(dealId)) {
      return { stage: toStage, index: current[toStage].indexOf(dealId) };
    }
    const dest = origin[toStage].filter((id) => id !== dealId);
    if ((STAGES as readonly string[]).includes(String(over))) {
      return { stage: toStage, index: dest.length };
    }
    const overIndex = dest.indexOf(Number(over));
    return {
      stage: toStage,
      index: overIndex >= 0 ? overIndex : dest.length,
    };
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    const origin = dragOriginRef.current;
    const current = columnsRef.current;
    setActiveId(null);
    dragOriginRef.current = null;
    window.setTimeout(() => {
      ignoreClickRef.current = false;
    }, 0);

    if (!dragEnabled || !over || !origin) {
      if (origin) setColumns(origin);
      return;
    }

    const drop = resolveDrop(origin, current, active.id, over.id);
    if (!drop) {
      setColumns(origin);
      return;
    }

    const originIndex = origin[drop.stage]?.indexOf(Number(active.id)) ?? -1;
    const originStage = findContainer(origin, active.id);
    if (originStage === drop.stage && originIndex === drop.index) {
      setColumns(origin);
      return;
    }

    finishMove(Number(active.id), drop.stage, drop.index);
  }

  function handleDragCancel() {
    const origin = dragOriginRef.current;
    if (origin) setColumns(origin);
    dragOriginRef.current = null;
    setActiveId(null);
    window.setTimeout(() => {
      ignoreClickRef.current = false;
    }, 0);
  }

  const activeDeal =
    activeId != null ? dealsById.get(Number(activeId)) ?? null : null;

  const matchedCount = filteredIds.size;
  const totalCount = localDeals.length;

  return (
    <div className="pipeline">
      <div className="pipeline__header">
        <div className="pipeline__title-row">
          <h1 className="page-title">Pipeline</h1>
          <span className="pipeline__open-chip">
            {figures.open_count} open
          </span>
        </div>
        <div className="pipeline__actions">
          <input
            type="search"
            className="pipeline__search"
            placeholder="Search deals"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Search"
          />
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              setServerErrors({});
              setCreateStage("New");
            }}
          >
            New deal
          </button>
        </div>
      </div>

      <section className="pipeline__summary" aria-label="Pipeline summary">
        <div>
          <div className="pipeline__summary-label">Open pipeline</div>
          <div className="pipeline__summary-value" data-testid="open-pipeline-value">
            {formatMoney(figures.open_pipeline_value)}
          </div>
        </div>
        <div>
          <div className="pipeline__summary-label">Expected revenue</div>
          <div
            className="pipeline__summary-value"
            data-testid="expected-revenue"
          >
            {formatMoney(figures.open_pipeline_expected)}
          </div>
        </div>
        <div>
          <div className="pipeline__summary-label">Running late</div>
          <div
            className="pipeline__summary-value pipeline__summary-value--late"
            data-testid="late-count"
          >
            {figures.late_count}
          </div>
        </div>
        <div className="pipeline__mix-wrap">
          <div className="pipeline__mix" aria-hidden="true">
            {OPEN_STAGES.map((stage) => {
              const value = figures.columns[stage]?.value ?? 0;
              const width =
                figures.open_pipeline_value > 0
                  ? `${(value / figures.open_pipeline_value) * 100}%`
                  : "0%";
              return (
                <span
                  key={stage}
                  style={{ width, background: MIX_COLORS[stage] }}
                />
              );
            })}
          </div>
          <div className="pipeline__mix-key">
            {OPEN_STAGES.map((stage) => (
              <span key={stage}>
                <i
                  className="pipeline__swatch"
                  style={{ background: MIX_COLORS[stage] }}
                />
                {stage} {percents[stage]}%
              </span>
            ))}
          </div>
        </div>
      </section>

      {searchActive ? (
        <p className="pipeline__showing">
          Showing {matchedCount} of {totalCount} deals. Totals include every
          deal.
        </p>
      ) : null}

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
        autoScroll={{
          threshold: { x: 0.15, y: 0.15 },
          acceleration: 15,
        }}
      >
        <div className="pipeline__board" ref={boardRef} data-testid="pipeline-board">
          {STAGES.map((stage) => (
            <PipelineColumn
              key={stage}
              stage={stage}
              dealIds={visibleColumns[stage]}
              dealsById={dealsById}
              columnTotals={
                figures.columns[stage] ?? { value: 0, expected_revenue: 0 }
              }
              count={columns[stage].length}
              dragEnabled={dragEnabled}
              onAdd={() => {
                setServerErrors({});
                setCreateStage(stage);
              }}
              onOpen={(deal) => {
                if (ignoreClickRef.current) return;
                navigate(`/deals/${deal.id}`);
              }}
            />
          ))}
        </div>
        <DragOverlay dropAnimation={null}>
          {activeDeal ? (
            <div className="deal-card deal-card--overlay deal-card--dragging">
              <DealCardContent deal={activeDeal} />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      <Dialog
        title="New deal"
        open={createStage !== null}
        onClose={() => setCreateStage(null)}
      >
        {createStage ? (
          <DealForm
            key={createStage}
            defaultStage={createStage}
            organizations={orgOptions}
            contacts={contactOptions}
            submitLabel="Save"
            serverErrors={serverErrors}
            onCancel={() => setCreateStage(null)}
            onSubmit={async (values) => {
              await createMutation.mutateAsync(values);
            }}
          />
        ) : null}
      </Dialog>

      <style>{`
        .pipeline {
          display: flex;
          flex-direction: column;
          gap: var(--space-4);
          height: calc(100vh - (var(--space-6) * 2));
          min-height: 0;
        }
        .pipeline__header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: var(--space-4);
          flex-wrap: wrap;
        }
        .pipeline__title-row {
          display: flex;
          align-items: center;
          gap: var(--space-3);
        }
        .pipeline__open-chip {
          background: var(--color-panel);
          border-radius: 999px;
          padding: 4px 12px;
          font-size: var(--text-card);
          font-weight: 500;
          color: var(--color-ink);
        }
        .pipeline__actions {
          display: flex;
          align-items: center;
          gap: var(--space-3);
        }
        .pipeline__search {
          border: none;
          border-radius: var(--radius-control);
          background: var(--color-panel);
          padding: var(--space-2) var(--space-3);
          min-width: 200px;
          color: var(--color-ink);
        }
        .pipeline__search:focus {
          outline: 2px solid var(--color-sea);
          outline-offset: 0;
        }
        .pipeline__summary {
          display: flex;
          flex-wrap: wrap;
          gap: var(--space-6);
          padding: var(--space-4) var(--space-5);
          background: var(--color-panel);
          border-radius: var(--radius-panel);
        }
        .pipeline__summary-label {
          font-size: var(--text-label);
          color: var(--color-muted);
        }
        .pipeline__summary-value {
          font-family: var(--font-mono);
          font-size: 20px;
          margin-top: var(--space-1);
        }
        .pipeline__summary-value--late {
          color: var(--color-raspberry-text);
        }
        .pipeline__mix-wrap {
          flex-basis: 100%;
        }
        .pipeline__mix {
          display: flex;
          height: 8px;
          border-radius: 999px;
          overflow: hidden;
          background: var(--color-well);
        }
        .pipeline__mix-key {
          display: flex;
          flex-wrap: wrap;
          gap: var(--space-2) var(--space-4);
          margin-top: var(--space-2);
          font-size: var(--text-label);
          color: var(--color-muted);
        }
        .pipeline__swatch {
          width: 8px;
          height: 8px;
          border-radius: 99px;
          display: inline-block;
          margin-right: 6px;
        }
        .pipeline__showing {
          margin: 0;
          font-size: var(--text-label);
          color: var(--color-muted);
        }
        .pipeline__board {
          flex: 1;
          min-height: 0;
          display: grid;
          grid-template-columns: ${COLUMN_WIDTHS};
          gap: var(--space-3);
          overflow-x: auto;
          overflow-y: hidden;
          align-items: stretch;
          padding-bottom: var(--space-2);
        }
        @media (max-width: 1279px) {
          .pipeline__board {
            grid-template-columns: repeat(6, minmax(180px, 1fr));
          }
        }
        .pipeline-column {
          background: var(--color-well);
          border-radius: var(--radius-panel);
          padding: var(--space-3);
          display: flex;
          flex-direction: column;
          min-width: 0;
          min-height: 0;
          height: 100%;
        }
        .pipeline-column__top {
          display: flex;
          align-items: center;
          gap: var(--space-2);
        }
        .pipeline-column__pill {
          display: inline-flex;
          align-items: center;
          border-radius: 999px;
          padding: 4px 8px;
          font-size: var(--text-label);
          font-weight: 600;
          line-height: 1.2;
        }
        .pipeline-column__count {
          font-size: var(--text-label);
          color: var(--color-muted);
          font-weight: 600;
          font-family: var(--font-mono);
        }
        .pipeline-column__add {
          margin-left: auto;
          width: 24px;
          height: 24px;
          border: none;
          border-radius: var(--radius-control);
          background: var(--color-panel);
          color: var(--color-ink);
          display: grid;
          place-items: center;
          cursor: pointer;
          padding: 0;
        }
        .pipeline-column__add:hover {
          background: #ffffff;
        }
        .pipeline-column__money {
          margin: var(--space-2) 0 var(--space-3);
        }
        .pipeline-column__value {
          font-family: var(--font-mono);
          font-size: var(--text-body);
        }
        .pipeline-column__expected {
          font-size: var(--text-label);
          color: var(--color-muted);
          margin-top: 2px;
        }
        .pipeline-column__cards {
          display: flex;
          flex-direction: column;
          gap: var(--space-2);
          overflow-y: auto;
          flex: 1;
          min-height: 0;
          padding-bottom: var(--space-1);
        }
        .deal-card {
          background: var(--color-panel);
          border-radius: var(--radius-card);
          padding: 10px 12px;
          cursor: pointer;
          touch-action: none;
          list-style: none;
        }
        .deal-card:focus-visible {
          outline: 2px solid var(--color-sea);
          outline-offset: 2px;
        }
        .deal-card--dragging {
          box-shadow: 0 8px 24px rgba(7, 59, 76, 0.18);
          cursor: grabbing;
        }
        .deal-card--overlay {
          box-shadow: 0 8px 24px rgba(7, 59, 76, 0.18);
          width: 220px;
        }
        .deal-card--placeholder {
          opacity: 0.35;
        }
        .deal-card__name {
          font-size: var(--text-card);
          font-weight: 600;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .deal-card__org {
          font-size: var(--text-label);
          color: var(--color-muted);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          margin-top: 2px;
        }
        .deal-card__meta {
          display: flex;
          flex-wrap: wrap;
          gap: 6px 8px;
          margin-top: 6px;
          font-size: var(--text-label);
          font-family: var(--font-mono);
        }
        .deal-card__meta .dim {
          color: var(--color-muted);
        }
        .deal-card__hand {
          color: var(--color-marigold-text);
          font-family: var(--font-sans);
        }
        .deal-card__late {
          color: var(--color-raspberry-text);
          font-family: var(--font-sans);
        }
        .btn {
          border: none;
          border-radius: var(--radius-control);
          padding: var(--space-2) var(--space-4);
          font-size: var(--text-body);
          cursor: pointer;
        }
        .btn--primary {
          background: var(--color-sea);
          color: var(--color-ink);
          font-weight: 600;
          padding: var(--space-2) 14px;
        }
      `}</style>
    </div>
  );
}

function PipelineColumn({
  stage,
  dealIds,
  dealsById,
  columnTotals,
  count,
  dragEnabled,
  onAdd,
  onOpen,
}: {
  stage: Stage;
  dealIds: number[];
  dealsById: Map<number, DealListItem>;
  columnTotals: { value: number; expected_revenue: number };
  count: number;
  dragEnabled: boolean;
  onAdd: () => void;
  onOpen: (deal: DealListItem) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: stage,
    data: { type: "column", stage },
  });

  return (
    <section
      className="pipeline-column"
      data-stage={stage}
      aria-label={`${stage} column`}
      ref={setNodeRef}
      style={isOver ? { outline: "2px solid var(--color-sea)" } : undefined}
    >
      <div className="pipeline-column__top">
        <span
          className="pipeline-column__pill"
          style={{
            background: stageFill(stage),
            color: stageTextColor(stage),
          }}
        >
          {stage}
        </span>
        <span className="pipeline-column__count">{count}</span>
        <button
          type="button"
          className="pipeline-column__add"
          aria-label={`New deal in ${stage}`}
          onClick={onAdd}
        >
          <Plus size={14} aria-hidden />
        </button>
      </div>
      <div className="pipeline-column__money">
        <div className="pipeline-column__value">
          {formatMoney(columnTotals.value)}
        </div>
        <div className="pipeline-column__expected">
          exp. {formatMoney(columnTotals.expected_revenue)}
        </div>
      </div>
      <SortableContext
        id={stage}
        items={dealIds}
        strategy={verticalListSortingStrategy}
      >
        <div className="pipeline-column__cards" data-stage-cards={stage}>
          {dealIds.map((id) => {
            const deal = dealsById.get(id);
            if (!deal) return null;
            return (
              <SortableDealCard
                key={id}
                deal={deal}
                dragEnabled={dragEnabled}
                onOpen={() => onOpen(deal)}
              />
            );
          })}
        </div>
      </SortableContext>
    </section>
  );
}

function SortableDealCard({
  deal,
  dragEnabled,
  onOpen,
}: {
  deal: DealListItem;
  dragEnabled: boolean;
  onOpen: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: deal.id,
    disabled: !dragEnabled,
    data: { type: "deal", deal },
  });

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={
        isDragging ? "deal-card deal-card--placeholder" : "deal-card"
      }
      data-deal-id={deal.id}
      data-deal-name={deal.name}
      {...attributes}
      {...listeners}
      onClick={(event) => {
        // Keyboard Space/Enter synthesizes a click (detail 0); that is for
        // dnd-kit pickup/drop, not navigation. Real pointer clicks have detail >= 1.
        if (event.detail === 0) return;
        onOpen();
      }}
      tabIndex={0}
      aria-label={deal.name}
    >
      <DealCardContent deal={deal} />
    </article>
  );
}

function DealCardContent({ deal }: { deal: DealListItem }) {
  const closed = deal.stage === "Won" || deal.stage === "Lost";
  return (
    <>
      <div className="deal-card__name">{deal.name}</div>
      {!closed ? (
        <div className="deal-card__org">
          {deal.organization_name ?? "None"}
        </div>
      ) : null}
      <div className="deal-card__meta">
        <span>{formatMoney(deal.value)}</span>
        {!closed ? <span>{deal.probability}%</span> : null}
        {deal.probability_set_by_hand && !closed ? (
          <span className="deal-card__hand">Set by hand</span>
        ) : null}
        {deal.close_date ? (
          <span className="dim">{formatDateValue(deal.close_date)}</span>
        ) : null}
        {deal.days_late != null && !closed ? (
          <span className="deal-card__late">
            Late, {deal.days_late} {deal.days_late === 1 ? "day" : "days"}
          </span>
        ) : null}
      </div>
    </>
  );
}
