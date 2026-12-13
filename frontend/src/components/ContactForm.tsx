import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import type { ContactInput, ContactStatus } from "../api/types";

const STATUSES: ContactStatus[] = ["Lead", "Qualified", "Customer"];

const schema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  email: z.string().optional(),
  phone: z.string().optional(),
  job_title: z.string().optional(),
  organization_id: z.string(),
  status: z.enum(["Lead", "Qualified", "Customer"]),
});

type FormValues = z.infer<typeof schema>;

type OrgOption = { id: number; name: string };

type ContactFormProps = {
  initial?: Partial<ContactInput> | null;
  organizations: OrgOption[];
  submitLabel: string;
  onSubmit: (values: ContactInput) => Promise<void>;
  onCancel: () => void;
  serverErrors?: Record<string, string>;
};

export function ContactForm({
  initial,
  organizations,
  submitLabel,
  onSubmit,
  onCancel,
  serverErrors = {},
}: ContactFormProps) {
  const {
    register,
    handleSubmit,
    formState: { errors, isValid, isSubmitting },
    setError,
    reset,
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: "onChange",
    defaultValues: {
      name: initial?.name ?? "",
      email: initial?.email ?? "",
      phone: initial?.phone ?? "",
      job_title: initial?.job_title ?? "",
      organization_id:
        initial?.organization_id != null ? String(initial.organization_id) : "",
      status: initial?.status ?? "Lead",
    },
  });

  useEffect(() => {
    reset({
      name: initial?.name ?? "",
      email: initial?.email ?? "",
      phone: initial?.phone ?? "",
      job_title: initial?.job_title ?? "",
      organization_id:
        initial?.organization_id != null ? String(initial.organization_id) : "",
      status: initial?.status ?? "Lead",
    });
  }, [initial, reset]);

  useEffect(() => {
    for (const [field, message] of Object.entries(serverErrors)) {
      if (
        field === "name" ||
        field === "email" ||
        field === "phone" ||
        field === "job_title" ||
        field === "organization_id" ||
        field === "status"
      ) {
        setError(field, { message });
      }
    }
  }, [serverErrors, setError]);

  return (
    <form
      className="contact-form"
      onSubmit={handleSubmit(async (values) => {
        await onSubmit({
          name: values.name.trim(),
          email: values.email?.trim() || null,
          phone: values.phone?.trim() || null,
          job_title: values.job_title?.trim() || null,
          organization_id: values.organization_id
            ? Number(values.organization_id)
            : null,
          status: values.status,
        });
      })}
    >
      <label className="contact-form__field">
        <span className="contact-form__label">
          Name <span className="contact-form__req">*</span>
        </span>
        <input className="contact-form__input" {...register("name")} autoFocus />
        {(errors.name || serverErrors.name) && (
          <span className="contact-form__error">
            {errors.name?.message ?? serverErrors.name}
          </span>
        )}
      </label>
      <label className="contact-form__field">
        <span className="contact-form__label">Email</span>
        <input className="contact-form__input" type="email" {...register("email")} />
        {(errors.email || serverErrors.email) && (
          <span className="contact-form__error">
            {errors.email?.message ?? serverErrors.email}
          </span>
        )}
      </label>
      <label className="contact-form__field">
        <span className="contact-form__label">Phone</span>
        <input className="contact-form__input" {...register("phone")} />
      </label>
      <label className="contact-form__field">
        <span className="contact-form__label">Job title</span>
        <input className="contact-form__input" {...register("job_title")} />
      </label>
      <label className="contact-form__field">
        <span className="contact-form__label">Organization</span>
        <select className="contact-form__input" {...register("organization_id")}>
          <option value="">None</option>
          {organizations.map((org) => (
            <option key={org.id} value={org.id}>
              {org.name}
            </option>
          ))}
        </select>
        {(errors.organization_id || serverErrors.organization_id) && (
          <span className="contact-form__error">
            {errors.organization_id?.message ?? serverErrors.organization_id}
          </span>
        )}
      </label>
      <label className="contact-form__field">
        <span className="contact-form__label">
          Status <span className="contact-form__req">*</span>
        </span>
        <select className="contact-form__input" {...register("status")}>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>
        {(errors.status || serverErrors.status) && (
          <span className="contact-form__error">
            {errors.status?.message ?? serverErrors.status}
          </span>
        )}
      </label>
      <div className="contact-form__actions">
        <button type="button" className="btn btn--ghost" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="submit"
          className="btn btn--primary"
          disabled={!isValid || isSubmitting}
        >
          {submitLabel}
        </button>
      </div>
      <style>{`
        .contact-form {
          display: flex;
          flex-direction: column;
          gap: var(--space-3);
        }
        .contact-form__field {
          display: flex;
          flex-direction: column;
          gap: var(--space-1);
        }
        .contact-form__label {
          font-size: var(--text-label);
          color: var(--color-muted);
        }
        .contact-form__req {
          color: var(--color-raspberry-text);
        }
        .contact-form__input {
          border: none;
          border-radius: var(--radius-control);
          background: var(--color-page);
          padding: var(--space-2) var(--space-3);
          color: var(--color-ink);
        }
        .contact-form__input:focus {
          outline: 2px solid var(--color-sea);
          outline-offset: 0;
        }
        .contact-form__error {
          font-size: var(--text-label);
          color: var(--color-raspberry-text);
        }
        .contact-form__actions {
          display: flex;
          justify-content: flex-end;
          gap: var(--space-2);
          margin-top: var(--space-2);
        }
        .btn {
          border: none;
          border-radius: var(--radius-control);
          padding: var(--space-2) var(--space-4);
          font-size: var(--text-body);
          cursor: pointer;
        }
        .btn:disabled {
          opacity: 0.55;
          cursor: default;
        }
        .btn--ghost {
          background: transparent;
          color: var(--color-ink);
        }
        .btn--ghost:hover {
          background: var(--color-well);
        }
        .btn--primary {
          background: var(--color-sea);
          color: var(--color-ink);
          font-weight: 500;
        }
      `}</style>
    </form>
  );
}
