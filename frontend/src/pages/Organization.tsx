import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ApiError, organizationsApi } from "../api/client";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { Dialog } from "../components/Dialog";
import { OrganizationForm } from "../components/OrganizationForm";
import { useNotice } from "../components/Notice";
import { formatMoney } from "../lib/money";
import { organizationDeleteMessage } from "../lib/organizationCopy";

export function Organization() {
  const { id } = useParams();
  const orgId = Number(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [preview, setPreview] = useState<{
    contact_count: number;
    deal_count: number;
  } | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});

  const detailQuery = useQuery({
    queryKey: ["organizations", orgId],
    queryFn: () => organizationsApi.get(orgId),
    enabled: Number.isFinite(orgId),
  });

  const invalidate = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["organizations"] });
    await queryClient.invalidateQueries({ queryKey: ["organizations", orgId] });
    await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  }, [queryClient, orgId]);

  const updateMutation = useMutation({
    mutationFn: (body: Parameters<typeof organizationsApi.update>[1]) =>
      organizationsApi.update(orgId, body),
    onSuccess: async () => {
      setEditOpen(false);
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

  const deleteMutation = useMutation({
    mutationFn: () => organizationsApi.remove(orgId),
    onSuccess: async () => {
      await invalidate();
      navigate("/organizations");
    },
    onError: (error: unknown) => {
      if (error instanceof ApiError) notify(error.message);
    },
  });

  async function openDelete() {
    try {
      const counts = await organizationsApi.deletePreview(orgId);
      setPreview(counts);
      setDeleteOpen(true);
    } catch (error) {
      if (error instanceof ApiError) notify(error.message);
    }
  }

  if (detailQuery.isLoading) {
    return <p className="muted">Loading…</p>;
  }

  if (detailQuery.isError || !detailQuery.data) {
    return <p className="muted">Organization not found.</p>;
  }

  const org = detailQuery.data;
  const websiteLabel = org.website
    ? org.website.replace(/^https?:\/\//i, "")
    : null;

  return (
    <div className="org-page">
      <div className="org-page__header">
        <div>
          <h1 className="page-title">{org.name}</h1>
          <div className="org-page__meta">
            {org.industry ? <span>{org.industry}</span> : null}
            {org.website ? (
              <a
                className="link"
                href={org.website}
                target="_blank"
                rel="noreferrer"
              >
                {websiteLabel}
              </a>
            ) : null}
          </div>
          {org.notes ? <p className="org-page__notes">{org.notes}</p> : null}
        </div>
        <div className="org-page__actions">
          <button
            type="button"
            className="btn btn--ghost"
            aria-label={`Edit ${org.name}`}
            onClick={() => {
              setServerErrors({});
              setEditOpen(true);
            }}
          >
            Edit
          </button>
          <button
            type="button"
            className="btn btn--danger-text"
            aria-label={`Delete ${org.name}`}
            onClick={openDelete}
          >
            Delete
          </button>
        </div>
      </div>

      <div className="org-page__figures">
        <div className="org-page__figure">
          <span className="org-page__figure-label">Open pipeline value</span>
          <span className="org-page__figure-value mono">
            {formatMoney(org.open_pipeline_value)}
          </span>
        </div>
        <div className="org-page__figure">
          <span className="org-page__figure-label">Value won to date</span>
          <span className="org-page__figure-value mono">
            {formatMoney(org.value_won)}
          </span>
        </div>
      </div>

      <section className="org-page__section">
        <h2 className="org-page__section-title">Contacts</h2>
        {org.contacts.length === 0 ? (
          <p className="empty">No contacts yet.</p>
        ) : (
          <ul className="org-page__list">
            {org.contacts.map((contact) => (
              <li key={contact.id}>
                <Link to={`/contacts/${contact.id}`}>{contact.name}</Link>
                {contact.job_title ? (
                  <span className="muted"> · {contact.job_title}</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="org-page__section">
        <h2 className="org-page__section-title">Deals</h2>
        {org.deals.length === 0 ? (
          <p className="empty">No deals yet.</p>
        ) : (
          <ul className="org-page__list">
            {org.deals.map((deal) => (
              <li key={deal.id}>
                <Link to={`/deals/${deal.id}`}>{deal.name}</Link>
                <span className="muted">
                  {" "}
                  · {deal.stage} ·{" "}
                  <span className="mono">{formatMoney(deal.value)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog
        title="Edit organization"
        open={editOpen}
        onClose={() => setEditOpen(false)}
      >
        <OrganizationForm
          initial={org}
          submitLabel="Save"
          serverErrors={serverErrors}
          onCancel={() => setEditOpen(false)}
          onSubmit={async (values) => {
            await updateMutation.mutateAsync(values);
          }}
        />
      </Dialog>

      <ConfirmDelete
        open={deleteOpen && preview !== null}
        message={
          preview
            ? organizationDeleteMessage(
                org.name,
                preview.contact_count,
                preview.deal_count,
              )
            : ""
        }
        onCancel={() => {
          setDeleteOpen(false);
          setPreview(null);
        }}
        onConfirm={() => deleteMutation.mutate()}
        busy={deleteMutation.isPending}
      />

      <style>{`
        .org-page {
          display: flex;
          flex-direction: column;
          gap: var(--space-5);
          max-width: 880px;
        }
        .org-page__header {
          display: flex;
          justify-content: space-between;
          gap: var(--space-4);
          align-items: flex-start;
        }
        .org-page__meta {
          display: flex;
          flex-wrap: wrap;
          gap: var(--space-3);
          margin-top: var(--space-2);
          color: var(--color-muted);
          font-size: var(--text-body);
        }
        .org-page__notes {
          margin: var(--space-3) 0 0;
          color: var(--color-ink);
          white-space: pre-wrap;
        }
        .org-page__actions {
          display: flex;
          gap: var(--space-2);
          flex-shrink: 0;
        }
        .org-page__figures {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: var(--space-3);
        }
        .org-page__figure {
          background: var(--color-panel);
          border-radius: var(--radius-panel);
          padding: var(--space-4);
          display: flex;
          flex-direction: column;
          gap: var(--space-2);
        }
        .org-page__figure-label {
          font-size: var(--text-label);
          color: var(--color-muted);
        }
        .org-page__figure-value {
          font-size: var(--text-figure);
          font-weight: 500;
        }
        .org-page__section {
          background: var(--color-panel);
          border-radius: var(--radius-panel);
          padding: var(--space-4);
        }
        .org-page__section-title {
          margin: 0 0 var(--space-3);
          font-size: var(--text-panel-title);
          font-weight: 600;
        }
        .org-page__list {
          list-style: none;
          margin: 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: var(--space-2);
        }
        .org-page__list a {
          color: var(--color-sea-text);
          text-decoration: none;
        }
        .org-page__list a:hover {
          text-decoration: underline;
        }
        .empty {
          margin: 0;
          font-family: var(--font-serif);
          color: var(--color-muted);
        }
        .muted {
          color: var(--color-muted);
        }
        .mono {
          font-family: var(--font-mono);
        }
        .link {
          color: var(--color-sea-text);
          text-decoration: none;
        }
        .link:hover {
          text-decoration: underline;
        }
        .btn {
          border: none;
          border-radius: var(--radius-control);
          padding: var(--space-2) var(--space-4);
          font-size: var(--text-body);
          cursor: pointer;
          background: transparent;
        }
        .btn--ghost {
          background: var(--color-well);
          color: var(--color-ink);
        }
        .btn--danger-text {
          color: var(--color-raspberry-text);
        }
      `}</style>
    </div>
  );
}
