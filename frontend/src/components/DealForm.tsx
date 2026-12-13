import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import type { DealInput, DealStage } from "../api/types";
import { STAGES, USUAL_PROBABILITY, isOpenStage } from "../lib/stages";

const schema = z
  .object({
    name: z.string().trim().min(1, "Name is required"),
    organization_id: z.string(),
    main_contact_id: z.string(),
    stage: z.enum([
      "New",
      "Qualified",
      "Proposal",
      "Negotiation",
      "Won",
      "Lost",
    ]),
    value: z.string().trim().min(1, "Value is required"),
    probability: z.string().trim().min(1, "Probability is required"),
    close_date: z.string(),
  })
  .superRefine((values, ctx) => {
    if (!values.organization_id) {
      ctx.addIssue({
        code: "custom",
        path: ["organization_id"],
        message: "Organization is required",
      });
    }
    const valueNum = Number(values.value);
    if (
      !Number.isInteger(valueNum) ||
      String(valueNum) !== values.value.trim() ||
      valueNum < 0
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["value"],
        message: "Value must be a whole number of dollars",
      });
    }
    const probNum = Number(values.probability);
    if (
      !Number.isInteger(probNum) ||
      String(probNum) !== values.probability.trim() ||
      probNum < 0 ||
      probNum > 100
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["probability"],
        message: "Probability must be a whole percent from 0 to 100",
      });
    }
  });

type FormValues = z.infer<typeof schema>;

type OrgOption = { id: number; name: string };
type ContactOption = {
  id: number;
  name: string;
  organization_id: number | null;
};

type DealFormProps = {
  initial?: Partial<DealInput> | null;
  organizations: OrgOption[];
  contacts: ContactOption[];
  /** When true, organization may start empty (orphan) but is still required to save. */
  allowEmptyOrganization?: boolean;
  defaultStage?: DealStage;
  submitLabel: string;
  onSubmit: (values: DealInput) => Promise<void>;
  onCancel: () => void;
  serverErrors?: Record<string, string>;
};

export function DealForm({
  initial,
  organizations,
  contacts,
  allowEmptyOrganization = false,
  defaultStage = "New",
  submitLabel,
  onSubmit,
  onCancel,
  serverErrors = {},
}: DealFormProps) {
  const initialStage = (initial?.stage ?? defaultStage) as DealStage;
  const initialProb =
    initial?.probability ?? USUAL_PROBABILITY[initialStage];

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isValid, isSubmitting },
    setError,
    reset,
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: "onChange",
    defaultValues: {
      name: initial?.name ?? "",
      organization_id:
        initial?.organization_id != null ? String(initial.organization_id) : "",
      main_contact_id:
        initial?.main_contact_id != null ? String(initial.main_contact_id) : "",
      stage: initialStage,
      value: initial?.value != null ? String(initial.value) : "",
      probability: String(initialProb),
      close_date: initial?.close_date ?? "",
    },
  });

  const stage = watch("stage");
  const organizationId = watch("organization_id");
  const probabilityLocked = stage === "Won" || stage === "Lost";

  useEffect(() => {
    reset({
      name: initial?.name ?? "",
      organization_id:
        initial?.organization_id != null ? String(initial.organization_id) : "",
      main_contact_id:
        initial?.main_contact_id != null ? String(initial.main_contact_id) : "",
      stage: (initial?.stage ?? defaultStage) as DealStage,
      value: initial?.value != null ? String(initial.value) : "",
      probability: String(
        initial?.probability ??
          USUAL_PROBABILITY[(initial?.stage ?? defaultStage) as DealStage],
      ),
      close_date: initial?.close_date ?? "",
    });
  }, [initial, defaultStage, reset]);

  useEffect(() => {
    for (const [field, message] of Object.entries(serverErrors)) {
      if (
        field === "name" ||
        field === "organization_id" ||
        field === "main_contact_id" ||
        field === "stage" ||
        field === "value" ||
        field === "probability" ||
        field === "close_date"
      ) {
        setError(field, { message });
      }
    }
  }, [serverErrors, setError]);

  const orgContacts = contacts.filter(
    (c) =>
      organizationId &&
      c.organization_id != null &&
      String(c.organization_id) === organizationId,
  );
  const otherContacts = contacts.filter(
    (c) =>
      !organizationId ||
      c.organization_id == null ||
      String(c.organization_id) !== organizationId,
  );

  return (
    <form
      className="deal-form"
      onSubmit={handleSubmit(async (values) => {
        await onSubmit({
          name: values.name.trim(),
          organization_id: values.organization_id
            ? Number(values.organization_id)
            : null,
          main_contact_id: values.main_contact_id
            ? Number(values.main_contact_id)
            : null,
          stage: values.stage,
          value: Number(values.value),
          probability: Number(values.probability),
          close_date: values.close_date.trim() || null,
        });
      })}
    >
      <label className="deal-form__field">
        <span className="deal-form__label">
          Name <span className="deal-form__req">*</span>
        </span>
        <input className="deal-form__input" {...register("name")} autoFocus />
        {(errors.name || serverErrors.name) && (
          <span className="deal-form__error">
            {errors.name?.message ?? serverErrors.name}
          </span>
        )}
      </label>

      <label className="deal-form__field">
        <span className="deal-form__label">
          Organization <span className="deal-form__req">*</span>
        </span>
        <select className="deal-form__input" {...register("organization_id")}>
          <option value="">
            {allowEmptyOrganization ? "Select organization" : "Select…"}
          </option>
          {organizations.map((org) => (
            <option key={org.id} value={org.id}>
              {org.name}
            </option>
          ))}
        </select>
        {(errors.organization_id || serverErrors.organization_id) && (
          <span className="deal-form__error">
            {errors.organization_id?.message ?? serverErrors.organization_id}
          </span>
        )}
      </label>

      <label className="deal-form__field">
        <span className="deal-form__label">Main contact</span>
        <select className="deal-form__input" {...register("main_contact_id")}>
          <option value="">None</option>
          {orgContacts.length > 0 ? (
            <optgroup label="This organization">
              {orgContacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          ) : null}
          {otherContacts.length > 0 ? (
            <optgroup label="Other contacts">
              {otherContacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          ) : null}
        </select>
        {(errors.main_contact_id || serverErrors.main_contact_id) && (
          <span className="deal-form__error">
            {errors.main_contact_id?.message ?? serverErrors.main_contact_id}
          </span>
        )}
      </label>

      <label className="deal-form__field">
        <span className="deal-form__label">
          Stage <span className="deal-form__req">*</span>
        </span>
        <select
          className="deal-form__input"
          {...register("stage", {
            onChange: (event) => {
              const next = event.target.value as DealStage;
              setValue("probability", String(USUAL_PROBABILITY[next]), {
                shouldValidate: true,
              });
            },
          })}
        >
          {STAGES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>

      <label className="deal-form__field">
        <span className="deal-form__label">
          Value <span className="deal-form__req">*</span>
        </span>
        <input
          className="deal-form__input"
          inputMode="numeric"
          {...register("value")}
        />
        {(errors.value || serverErrors.value) && (
          <span className="deal-form__error">
            {errors.value?.message ?? serverErrors.value}
          </span>
        )}
      </label>

      <label className="deal-form__field">
        <span className="deal-form__label">
          Probability <span className="deal-form__req">*</span>
        </span>
        <input
          className="deal-form__input"
          inputMode="numeric"
          readOnly={probabilityLocked}
          {...register("probability")}
        />
        {probabilityLocked ? (
          <span className="deal-form__hint">
            {stage === "Won" ? "Won is always 100%" : "Lost is always 0%"}
          </span>
        ) : isOpenStage(stage) ? (
          <span className="deal-form__hint">
            Usual for {stage} is {USUAL_PROBABILITY[stage]}%
          </span>
        ) : null}
        {(errors.probability || serverErrors.probability) && (
          <span className="deal-form__error">
            {errors.probability?.message ?? serverErrors.probability}
          </span>
        )}
      </label>

      <label className="deal-form__field">
        <span className="deal-form__label">Close date</span>
        <input
          className="deal-form__input"
          type="date"
          {...register("close_date")}
        />
        {(errors.close_date || serverErrors.close_date) && (
          <span className="deal-form__error">
            {errors.close_date?.message ?? serverErrors.close_date}
          </span>
        )}
      </label>

      <div className="deal-form__actions">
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
        .deal-form {
          display: flex;
          flex-direction: column;
          gap: var(--space-3);
        }
        .deal-form__field {
          display: flex;
          flex-direction: column;
          gap: var(--space-1);
        }
        .deal-form__label {
          font-size: var(--text-label);
          color: var(--color-muted);
        }
        .deal-form__req {
          color: var(--color-raspberry-text);
        }
        .deal-form__input {
          border: none;
          border-radius: var(--radius-control);
          background: var(--color-page);
          padding: var(--space-2) var(--space-3);
          color: var(--color-ink);
        }
        .deal-form__input:focus {
          outline: 2px solid var(--color-sea);
          outline-offset: 0;
        }
        .deal-form__input[readonly] {
          opacity: 0.85;
        }
        .deal-form__hint {
          font-size: var(--text-label);
          color: var(--color-muted);
        }
        .deal-form__error {
          font-size: var(--text-label);
          color: var(--color-raspberry-text);
        }
        .deal-form__actions {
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
