import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import type { ActivityType } from "../api/types";
import { fromDateTimeLocalValue, toDateTimeLocalValue } from "../lib/dates";

const TYPES: ActivityType[] = ["Note", "Call", "Email"];

const schema = z.object({
  type: z.enum(["Note", "Call", "Email"]),
  description: z.string().trim().min(1, "Description is required"),
  occurred_at: z.string().min(1, "When is required"),
  follow_up_date: z.string().optional(),
});

type FormValues = z.infer<typeof schema>;

export type ActivityFormValues = {
  type: ActivityType;
  description: string;
  occurred_at: string;
  follow_up_date: string | null;
};

type ActivityFormProps = {
  initial?: Partial<ActivityFormValues> | null;
  submitLabel: string;
  onSubmit: (values: ActivityFormValues) => Promise<void>;
  onCancel: () => void;
  serverErrors?: Record<string, string>;
};

export function ActivityForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  serverErrors = {},
}: ActivityFormProps) {
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isValid, isSubmitting },
    setError,
    reset,
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: "onChange",
    defaultValues: {
      type: initial?.type ?? "Note",
      description: initial?.description ?? "",
      occurred_at: toDateTimeLocalValue(initial?.occurred_at ?? new Date()),
      follow_up_date: initial?.follow_up_date ?? "",
    },
  });

  useEffect(() => {
    reset({
      type: initial?.type ?? "Note",
      description: initial?.description ?? "",
      occurred_at: toDateTimeLocalValue(initial?.occurred_at ?? new Date()),
      follow_up_date: initial?.follow_up_date ?? "",
    });
  }, [initial, reset]);

  useEffect(() => {
    for (const [field, message] of Object.entries(serverErrors)) {
      if (
        field === "type" ||
        field === "description" ||
        field === "occurred_at" ||
        field === "follow_up_date"
      ) {
        setError(field, { message });
      }
    }
  }, [serverErrors, setError]);

  return (
    <form
      className="activity-form"
      onSubmit={handleSubmit(async (values) => {
        await onSubmit({
          type: values.type,
          description: values.description.trim(),
          occurred_at: fromDateTimeLocalValue(values.occurred_at),
          follow_up_date: values.follow_up_date?.trim()
            ? values.follow_up_date.trim()
            : null,
        });
      })}
    >
      <div className="activity-form__field">
        <span className="activity-form__label">
          Type <span className="activity-form__req">*</span>
        </span>
        <Controller
          name="type"
          control={control}
          render={({ field }) => (
            <div className="activity-form__types" role="group" aria-label="Type">
              {TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  className={
                    field.value === type
                      ? "activity-form__type activity-form__type--selected"
                      : "activity-form__type"
                  }
                  aria-pressed={field.value === type}
                  onClick={() => field.onChange(type)}
                >
                  {type}
                </button>
              ))}
            </div>
          )}
        />
        {(errors.type || serverErrors.type) && (
          <span className="activity-form__error">
            {errors.type?.message ?? serverErrors.type}
          </span>
        )}
      </div>

      <label className="activity-form__field">
        <span className="activity-form__label">
          Description <span className="activity-form__req">*</span>
        </span>
        <textarea
          className="activity-form__input activity-form__textarea"
          rows={3}
          {...register("description")}
          autoFocus
        />
        {(errors.description || serverErrors.description) && (
          <span className="activity-form__error">
            {errors.description?.message ?? serverErrors.description}
          </span>
        )}
      </label>

      <label className="activity-form__field">
        <span className="activity-form__label">
          When <span className="activity-form__req">*</span>
        </span>
        <input
          className="activity-form__input"
          type="datetime-local"
          {...register("occurred_at")}
        />
        {(errors.occurred_at || serverErrors.occurred_at) && (
          <span className="activity-form__error">
            {errors.occurred_at?.message ?? serverErrors.occurred_at}
          </span>
        )}
      </label>

      <label className="activity-form__field">
        <span className="activity-form__label">Follow-up date</span>
        <input
          className="activity-form__input"
          type="date"
          {...register("follow_up_date")}
        />
        {(errors.follow_up_date || serverErrors.follow_up_date) && (
          <span className="activity-form__error">
            {errors.follow_up_date?.message ?? serverErrors.follow_up_date}
          </span>
        )}
      </label>

      <div className="activity-form__actions">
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
        .activity-form {
          display: flex;
          flex-direction: column;
          gap: var(--space-3);
        }
        .activity-form__field {
          display: flex;
          flex-direction: column;
          gap: var(--space-1);
        }
        .activity-form__label {
          font-size: var(--text-label);
          color: var(--color-muted);
        }
        .activity-form__req {
          color: var(--color-raspberry-text);
        }
        .activity-form__types {
          display: flex;
          gap: var(--space-2);
          flex-wrap: wrap;
        }
        .activity-form__type {
          border: none;
          border-radius: var(--radius-control);
          padding: var(--space-2) var(--space-3);
          background: var(--color-well);
          color: var(--color-ink);
          cursor: pointer;
          font-size: var(--text-body);
        }
        .activity-form__type--selected {
          background: var(--color-sea);
          font-weight: 500;
        }
        .activity-form__input {
          border: none;
          border-radius: var(--radius-control);
          background: var(--color-page);
          padding: var(--space-2) var(--space-3);
          color: var(--color-ink);
        }
        .activity-form__input:focus {
          outline: 2px solid var(--color-sea);
          outline-offset: 0;
        }
        .activity-form__textarea {
          resize: vertical;
          min-height: 72px;
        }
        .activity-form__error {
          font-size: var(--text-label);
          color: var(--color-raspberry-text);
        }
        .activity-form__actions {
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
