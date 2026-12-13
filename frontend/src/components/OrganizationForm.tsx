import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import type { OrganizationInput } from "../api/types";

const schema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  website: z.string().optional(),
  industry: z.string().optional(),
  notes: z.string().optional(),
});

type FormValues = z.infer<typeof schema>;

type OrganizationFormProps = {
  initial?: Partial<OrganizationInput> | null;
  submitLabel: string;
  onSubmit: (values: OrganizationInput) => Promise<void>;
  onCancel: () => void;
  serverErrors?: Record<string, string>;
};

export function OrganizationForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  serverErrors = {},
}: OrganizationFormProps) {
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
      website: initial?.website ?? "",
      industry: initial?.industry ?? "",
      notes: initial?.notes ?? "",
    },
  });

  useEffect(() => {
    reset({
      name: initial?.name ?? "",
      website: initial?.website ?? "",
      industry: initial?.industry ?? "",
      notes: initial?.notes ?? "",
    });
  }, [initial, reset]);

  useEffect(() => {
    for (const [field, message] of Object.entries(serverErrors)) {
      if (field === "name" || field === "website" || field === "industry" || field === "notes") {
        setError(field, { message });
      }
    }
  }, [serverErrors, setError]);

  return (
    <form
      className="org-form"
      onSubmit={handleSubmit(async (values) => {
        await onSubmit({
          name: values.name.trim(),
          website: values.website?.trim() || null,
          industry: values.industry?.trim() || null,
          notes: values.notes?.trim() || null,
        });
      })}
    >
      <label className="org-form__field">
        <span className="org-form__label">
          Name <span className="org-form__req">*</span>
        </span>
        <input className="org-form__input" {...register("name")} autoFocus />
        {(errors.name || serverErrors.name) && (
          <span className="org-form__error">
            {errors.name?.message ?? serverErrors.name}
          </span>
        )}
      </label>
      <label className="org-form__field">
        <span className="org-form__label">Website</span>
        <input className="org-form__input" {...register("website")} />
        {(errors.website || serverErrors.website) && (
          <span className="org-form__error">
            {errors.website?.message ?? serverErrors.website}
          </span>
        )}
      </label>
      <label className="org-form__field">
        <span className="org-form__label">Industry</span>
        <input className="org-form__input" {...register("industry")} />
      </label>
      <label className="org-form__field">
        <span className="org-form__label">Notes</span>
        <textarea className="org-form__textarea" rows={4} {...register("notes")} />
      </label>
      <div className="org-form__actions">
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
        .org-form {
          display: flex;
          flex-direction: column;
          gap: var(--space-3);
        }
        .org-form__field {
          display: flex;
          flex-direction: column;
          gap: var(--space-1);
        }
        .org-form__label {
          font-size: var(--text-label);
          color: var(--color-muted);
        }
        .org-form__req {
          color: var(--color-raspberry-text);
        }
        .org-form__input,
        .org-form__textarea {
          border: none;
          border-radius: var(--radius-control);
          background: var(--color-page);
          padding: var(--space-2) var(--space-3);
          color: var(--color-ink);
          resize: vertical;
        }
        .org-form__input:focus,
        .org-form__textarea:focus {
          outline: 2px solid var(--color-sea);
          outline-offset: 0;
        }
        .org-form__error {
          font-size: var(--text-label);
          color: var(--color-raspberry-text);
        }
        .org-form__actions {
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
