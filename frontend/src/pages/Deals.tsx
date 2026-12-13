import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createColumnHelper } from "@tanstack/react-table";
import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ApiError,
  contactsApi,
  dealsApi,
  organizationsApi,
} from "../api/client";
import type { DealListItem, DealStage } from "../api/types";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { DealForm } from "../components/DealForm";
import { DataTable } from "../components/DataTable";
import { Dialog } from "../components/Dialog";
import { useNotice } from "../components/Notice";
import { dealDeleteMessage } from "../lib/dealCopy";
import { formatDateValue } from "../lib/dates";
import { formatMoney } from "../lib/money";
import { stageFill, stageTextColor } from "../lib/statusPill";

const columnHelper = createColumnHelper<DealListItem>();

export function Deals() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<DealListItem | null>(null);
  const [deleting, setDeleting] = useState<DealListItem | null>(null);
  const [preview, setPreview] = useState<{
    activity_count: number;
    stage_change_count: number;
  } | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});

  const listQuery = useQuery({
    queryKey: ["deals"],
    queryFn: dealsApi.list,
  });

  const orgsQuery = useQuery({
    queryKey: ["organizations"],
    queryFn: organizationsApi.list,
  });

  const contactsQuery = useQuery({
    queryKey: ["contacts"],
    queryFn: contactsApi.list,
  });

  const invalidate = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["deals"] });
    await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  }, [queryClient]);

  const createMutation = useMutation({
    mutationFn: dealsApi.create,
    onSuccess: async () => {
      setCreateOpen(false);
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

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: number;
      body: Parameters<typeof dealsApi.update>[1];
    }) => dealsApi.update(id, body),
    onSuccess: async (_data, variables) => {
      setEditing(null);
      setServerErrors({});
      await invalidate();
      await queryClient.invalidateQueries({
        queryKey: ["deals", variables.id],
      });
    },
    onError: (error: unknown) => {
      if (error instanceof ApiError && Object.keys(error.fields).length) {
        setServerErrors(error.fields);
      } else if (error instanceof ApiError) {
        notify(error.message);
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => dealsApi.remove(id),
    onSuccess: async () => {
      setDeleting(null);
      setPreview(null);
      await invalidate();
    },
    onError: (error: unknown) => {
      if (error instanceof ApiError) notify(error.message);
    },
  });

  const rows = listQuery.data ?? [];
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

  const columns = useMemo(
    () => [
      columnHelper.accessor("name", {
        header: "Name",
        cell: (info) => info.getValue(),
      }),
      columnHelper.accessor("organization_name", {
        header: "Organization",
        cell: (info) => {
          const value = info.getValue();
          return value ? value : <span className="muted">None</span>;
        },
      }),
      columnHelper.accessor("main_contact_name", {
        header: "Main contact",
        cell: (info) => {
          const value = info.getValue();
          return value ? value : <span className="muted">None</span>;
        },
      }),
      columnHelper.accessor("stage", {
        header: "Stage",
        cell: (info) => {
          const stage = info.getValue() as DealStage;
          return (
            <span
              className="stage-pill"
              style={{
                background: stageFill(stage),
                color: stageTextColor(stage),
              }}
            >
              {stage}
            </span>
          );
        },
      }),
      columnHelper.accessor("value", {
        header: "Value",
        meta: { align: "right" },
        cell: (info) => (
          <span className="mono">{formatMoney(info.getValue())}</span>
        ),
      }),
      columnHelper.accessor("probability", {
        header: "Probability",
        meta: { align: "right" },
        cell: (info) => {
          const row = info.row.original;
          return (
            <span className="mono">
              {info.getValue()}%
              {row.probability_set_by_hand ? (
                <span className="hand-set"> Set by hand</span>
              ) : null}
            </span>
          );
        },
      }),
      columnHelper.accessor("expected_revenue", {
        header: "Expected revenue",
        meta: { align: "right" },
        cell: (info) => (
          <span className="mono">{formatMoney(info.getValue())}</span>
        ),
      }),
      columnHelper.accessor(
        (row) => row.close_date ?? undefined,
        {
          id: "close_date",
          header: "Close date",
          meta: { align: "right" },
          sortUndefined: "last",
          cell: (info) => {
            const row = info.row.original;
            if (!row.close_date) {
              return <span className="muted mono">—</span>;
            }
            return (
              <span className="mono">
                {formatDateValue(row.close_date)}
                {row.days_late != null ? (
                  <span className="late">
                    {" "}
                    Late, {row.days_late}{" "}
                    {row.days_late === 1 ? "day" : "days"}
                  </span>
                ) : null}
              </span>
            );
          },
        },
      ),
    ],
    [],
  );

  const getSearchValues = useCallback(
    (row: DealListItem) => [
      row.name,
      row.organization_name ?? "None",
      row.main_contact_name ?? "None",
      row.stage,
      formatMoney(row.value),
      `${row.probability}%`,
      row.probability_set_by_hand ? "Set by hand" : "",
      formatMoney(row.expected_revenue),
      row.close_date ?? "",
      row.days_late != null ? `Late ${row.days_late}` : "",
    ],
    [],
  );

  async function openDelete(row: DealListItem) {
    try {
      const counts = await dealsApi.deletePreview(row.id);
      setPreview(counts);
      setDeleting(row);
    } catch (error) {
      if (error instanceof ApiError) notify(error.message);
    }
  }

  return (
    <div className="deals-page">
      <div className="deals-page__header">
        <h1 className="page-title">Deals</h1>
      </div>

      <DataTable
        data={rows}
        columns={columns}
        getSearchValues={getSearchValues}
        getRowLabel={(row) => row.name}
        noun={{ singular: "deal", plural: "deals" }}
        search={search}
        onSearchChange={setSearch}
        onRowClick={(row) => navigate(`/deals/${row.id}`)}
        onEdit={(row) => {
          setServerErrors({});
          setEditing(row);
        }}
        onDelete={openDelete}
        initialSorting={[{ id: "close_date", desc: false }]}
        toolbar={
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              setServerErrors({});
              setCreateOpen(true);
            }}
          >
            New deal
          </button>
        }
      />

      <Dialog title="New deal" open={createOpen} onClose={() => setCreateOpen(false)}>
        <DealForm
          organizations={orgOptions}
          contacts={contactOptions}
          submitLabel="Save"
          serverErrors={serverErrors}
          onCancel={() => setCreateOpen(false)}
          onSubmit={async (values) => {
            await createMutation.mutateAsync(values);
          }}
        />
      </Dialog>

      <Dialog
        title="Edit deal"
        open={editing !== null}
        onClose={() => setEditing(null)}
      >
        {editing ? (
          <DealForm
            key={editing.id}
            initial={editing}
            organizations={orgOptions}
            contacts={contactOptions}
            allowEmptyOrganization={editing.organization_id == null}
            submitLabel="Save"
            serverErrors={serverErrors}
            onCancel={() => setEditing(null)}
            onSubmit={async (values) => {
              await updateMutation.mutateAsync({ id: editing.id, body: values });
            }}
          />
        ) : null}
      </Dialog>

      <ConfirmDelete
        open={deleting !== null && preview !== null}
        message={
          deleting && preview
            ? dealDeleteMessage(
                deleting.name,
                preview.activity_count,
                preview.stage_change_count,
              )
            : ""
        }
        onCancel={() => {
          setDeleting(null);
          setPreview(null);
        }}
        onConfirm={() => {
          if (deleting) deleteMutation.mutate(deleting.id);
        }}
        busy={deleteMutation.isPending}
      />

      <style>{`
        .deals-page {
          display: flex;
          flex-direction: column;
          gap: var(--space-4);
        }
        .deals-page__header {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .stage-pill {
          display: inline-block;
          border-radius: 999px;
          padding: 2px 10px;
          font-size: var(--text-label);
          font-weight: 500;
        }
        .hand-set {
          color: var(--color-marigold-text);
          font-family: var(--font-sans);
          font-size: var(--text-label);
        }
        .late {
          color: var(--color-raspberry-text);
          font-family: var(--font-sans);
          font-size: var(--text-label);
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
          font-weight: 500;
        }
        .muted {
          color: var(--color-muted);
        }
        .mono {
          font-family: var(--font-mono);
        }
      `}</style>
    </div>
  );
}
