import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createColumnHelper } from "@tanstack/react-table";
import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, contactsApi, organizationsApi } from "../api/client";
import type { ContactListItem, ContactStatus } from "../api/types";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { ContactForm } from "../components/ContactForm";
import { DataTable } from "../components/DataTable";
import { Dialog } from "../components/Dialog";
import { useNotice } from "../components/Notice";
import { contactDeleteMessage } from "../lib/contactCopy";
import { contactStatusFill } from "../lib/statusPill";

const columnHelper = createColumnHelper<ContactListItem>();

type StatusChip = "All" | ContactStatus;

const CHIPS: StatusChip[] = ["All", "Lead", "Qualified", "Customer"];

export function Contacts() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const [search, setSearch] = useState("");
  const [statusChip, setStatusChip] = useState<StatusChip>("All");
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<ContactListItem | null>(null);
  const [deleting, setDeleting] = useState<ContactListItem | null>(null);
  const [preview, setPreview] = useState<{
    deal_count: number;
    activity_count: number;
  } | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});

  const listQuery = useQuery({
    queryKey: ["contacts"],
    queryFn: contactsApi.list,
  });

  const orgsQuery = useQuery({
    queryKey: ["organizations"],
    queryFn: organizationsApi.list,
  });

  const invalidate = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["contacts"] });
    await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  }, [queryClient]);

  const createMutation = useMutation({
    mutationFn: contactsApi.create,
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
      body: Parameters<typeof contactsApi.update>[1];
    }) => contactsApi.update(id, body),
    onSuccess: async (_data, variables) => {
      setEditing(null);
      setServerErrors({});
      await invalidate();
      await queryClient.invalidateQueries({
        queryKey: ["contacts", variables.id],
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
    mutationFn: (id: number) => contactsApi.remove(id),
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

  const statusCounts = useMemo(() => {
    const counts: Record<ContactStatus, number> = {
      Lead: 0,
      Qualified: 0,
      Customer: 0,
    };
    for (const row of rows) {
      counts[row.status] += 1;
    }
    return counts;
  }, [rows]);

  const filterRow = useCallback(
    (row: ContactListItem) =>
      statusChip === "All" ? true : row.status === statusChip,
    [statusChip],
  );

  const columns = useMemo(
    () => [
      columnHelper.accessor("name", {
        header: "Name",
        cell: (info) => info.getValue(),
      }),
      columnHelper.accessor("status", {
        header: "Status",
        cell: (info) => {
          const status = info.getValue();
          return (
            <span
              className="status-pill"
              style={{ background: contactStatusFill(status) }}
            >
              {status}
            </span>
          );
        },
      }),
      columnHelper.accessor("organization_name", {
        header: "Organization",
        cell: (info) => {
          const value = info.getValue();
          return value ? value : <span className="muted">None</span>;
        },
      }),
      columnHelper.accessor("job_title", {
        header: "Job title",
        cell: (info) =>
          info.getValue() ? info.getValue() : <span className="muted">—</span>,
      }),
      columnHelper.accessor("email", {
        header: "Email",
        cell: (info) =>
          info.getValue() ? info.getValue() : <span className="muted">—</span>,
      }),
      columnHelper.accessor("phone", {
        header: "Phone",
        cell: (info) =>
          info.getValue() ? info.getValue() : <span className="muted">—</span>,
      }),
    ],
    [],
  );

  const getSearchValues = useCallback(
    (row: ContactListItem) => [
      row.name,
      row.status,
      row.organization_name ?? "None",
      row.job_title,
      row.email,
      row.phone,
    ],
    [],
  );

  async function openDelete(row: ContactListItem) {
    try {
      const counts = await contactsApi.deletePreview(row.id);
      setPreview(counts);
      setDeleting(row);
    } catch (error) {
      if (error instanceof ApiError) notify(error.message);
    }
  }

  function chipLabel(chip: StatusChip): string {
    if (chip === "All") return `All ${rows.length}`;
    return `${chip} ${statusCounts[chip]}`;
  }

  return (
    <div className="contacts-page">
      <div className="contacts-page__header">
        <h1 className="page-title">Contacts</h1>
      </div>

      <DataTable
        data={rows}
        columns={columns}
        getSearchValues={getSearchValues}
        getRowLabel={(row) => row.name}
        noun={{ singular: "contact", plural: "contacts" }}
        search={search}
        onSearchChange={setSearch}
        filterRow={filterRow}
        filterActive={statusChip !== "All"}
        onRowClick={(row) => navigate(`/contacts/${row.id}`)}
        onEdit={(row) => {
          setServerErrors({});
          setEditing(row);
        }}
        onDelete={openDelete}
        initialSorting={[{ id: "name", desc: false }]}
        toolbar={
          <>
            <div className="status-chips" role="group" aria-label="Status filter">
              {CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className={
                    statusChip === chip
                      ? "status-chip status-chip--active"
                      : "status-chip"
                  }
                  aria-pressed={statusChip === chip}
                  onClick={() => setStatusChip(chip)}
                >
                  {chipLabel(chip)}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => {
                setServerErrors({});
                setCreateOpen(true);
              }}
            >
              New contact
            </button>
          </>
        }
      />

      <Dialog title="New contact" open={createOpen} onClose={() => setCreateOpen(false)}>
        <ContactForm
          organizations={orgOptions}
          submitLabel="Save"
          serverErrors={serverErrors}
          onCancel={() => setCreateOpen(false)}
          onSubmit={async (values) => {
            await createMutation.mutateAsync(values);
          }}
        />
      </Dialog>

      <Dialog
        title="Edit contact"
        open={editing !== null}
        onClose={() => setEditing(null)}
      >
        {editing ? (
          <ContactForm
            key={editing.id}
            initial={editing}
            organizations={orgOptions}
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
            ? contactDeleteMessage(
                deleting.name,
                preview.deal_count,
                preview.activity_count,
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
        .contacts-page {
          display: flex;
          flex-direction: column;
          gap: var(--space-4);
        }
        .contacts-page__header {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .status-chips {
          display: flex;
          flex-wrap: wrap;
          gap: var(--space-2);
        }
        .status-chip {
          border: none;
          border-radius: var(--radius-control);
          background: var(--color-well);
          color: var(--color-ink);
          padding: var(--space-2) var(--space-3);
          font-size: var(--text-label);
          cursor: pointer;
        }
        .status-chip--active {
          background: var(--color-sea);
          font-weight: 500;
        }
        .status-pill {
          display: inline-block;
          border-radius: 999px;
          padding: 2px 10px;
          font-size: var(--text-label);
          font-weight: 500;
          color: var(--color-ink);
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
      `}</style>
    </div>
  );
}
