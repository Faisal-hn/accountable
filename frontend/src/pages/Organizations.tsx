import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createColumnHelper } from "@tanstack/react-table";
import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, organizationsApi } from "../api/client";
import type { OrganizationListItem } from "../api/types";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { DataTable } from "../components/DataTable";
import { Dialog } from "../components/Dialog";
import { OrganizationForm } from "../components/OrganizationForm";
import { useNotice } from "../components/Notice";
import { formatMoney } from "../lib/money";
import { organizationDeleteMessage } from "../lib/organizationCopy";

const columnHelper = createColumnHelper<OrganizationListItem>();

export function Organizations() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<OrganizationListItem | null>(null);
  const [deleting, setDeleting] = useState<OrganizationListItem | null>(null);
  const [preview, setPreview] = useState<{
    contact_count: number;
    deal_count: number;
  } | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});

  const listQuery = useQuery({
    queryKey: ["organizations"],
    queryFn: organizationsApi.list,
  });

  const invalidate = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["organizations"] });
    await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  }, [queryClient]);

  const createMutation = useMutation({
    mutationFn: organizationsApi.create,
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
      body: Parameters<typeof organizationsApi.update>[1];
    }) => organizationsApi.update(id, body),
    onSuccess: async (_data, variables) => {
      setEditing(null);
      setServerErrors({});
      await invalidate();
      await queryClient.invalidateQueries({
        queryKey: ["organizations", variables.id],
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
    mutationFn: (id: number) => organizationsApi.remove(id),
    onSuccess: async () => {
      setDeleting(null);
      setPreview(null);
      await invalidate();
    },
    onError: (error: unknown) => {
      if (error instanceof ApiError) notify(error.message);
    },
  });

  const columns = useMemo(
    () => [
      columnHelper.accessor("name", {
        header: "Name",
        cell: (info) => info.getValue(),
      }),
      columnHelper.accessor("industry", {
        header: "Industry",
        cell: (info) =>
          info.getValue() ? (
            info.getValue()
          ) : (
            <span className="muted">—</span>
          ),
      }),
      columnHelper.accessor("website", {
        header: "Website",
        enableSorting: true,
        cell: (info) => {
          const value = info.getValue();
          if (!value) return <span className="muted">—</span>;
          const label = value.replace(/^https?:\/\//i, "");
          return (
            <a
              className="link"
              href={value}
              target="_blank"
              rel="noreferrer"
              onClick={(event) => event.stopPropagation()}
            >
              {label}
            </a>
          );
        },
      }),
      columnHelper.accessor("contact_count", {
        header: "Contacts",
        meta: { align: "right" },
        cell: (info) => <span className="mono">{info.getValue()}</span>,
      }),
      columnHelper.accessor("open_deal_count", {
        header: "Open deals",
        meta: { align: "right" },
        cell: (info) => <span className="mono">{info.getValue()}</span>,
      }),
      columnHelper.accessor("open_value", {
        header: "Open value",
        meta: { align: "right" },
        cell: (info) => (
          <span className="mono">{formatMoney(info.getValue())}</span>
        ),
      }),
    ],
    [],
  );

  const getSearchValues = useCallback(
    (row: OrganizationListItem) => [
      row.name,
      row.industry,
      row.website ? row.website.replace(/^https?:\/\//i, "") : "",
      row.contact_count,
      row.open_deal_count,
      formatMoney(row.open_value),
    ],
    [],
  );

  async function openDelete(row: OrganizationListItem) {
    try {
      const counts = await organizationsApi.deletePreview(row.id);
      setPreview(counts);
      setDeleting(row);
    } catch (error) {
      if (error instanceof ApiError) notify(error.message);
    }
  }

  const rows = listQuery.data ?? [];

  return (
    <div className="orgs-page">
      <div className="orgs-page__header">
        <h1 className="page-title">Organizations</h1>
      </div>

      <DataTable
        data={rows}
        columns={columns}
        getSearchValues={getSearchValues}
        getRowLabel={(row) => row.name}
        noun={{ singular: "organization", plural: "organizations" }}
        search={search}
        onSearchChange={setSearch}
        onRowClick={(row) => navigate(`/organizations/${row.id}`)}
        onEdit={(row) => {
          setServerErrors({});
          setEditing(row);
        }}
        onDelete={openDelete}
        initialSorting={[{ id: "name", desc: false }]}
        toolbar={
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              setServerErrors({});
              setCreateOpen(true);
            }}
          >
            New organization
          </button>
        }
      />

      <Dialog
        title="New organization"
        open={createOpen}
        onClose={() => setCreateOpen(false)}
      >
        <OrganizationForm
          submitLabel="Save"
          serverErrors={serverErrors}
          onCancel={() => setCreateOpen(false)}
          onSubmit={async (values) => {
            await createMutation.mutateAsync(values);
          }}
        />
      </Dialog>

      <Dialog
        title="Edit organization"
        open={editing !== null}
        onClose={() => setEditing(null)}
      >
        {editing ? (
          <OrganizationForm
            key={editing.id}
            initial={editing}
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
            ? organizationDeleteMessage(
                deleting.name,
                preview.contact_count,
                preview.deal_count,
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
        .orgs-page {
          display: flex;
          flex-direction: column;
          gap: var(--space-4);
        }
        .orgs-page__header {
          display: flex;
          align-items: center;
          justify-content: space-between;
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
      `}</style>
    </div>
  );
}
