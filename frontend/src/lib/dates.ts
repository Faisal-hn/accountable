/** Date/time formatting, greeting, late days, and follow-up groups. */

import { differenceInCalendarDays, parseISO } from "date-fns";

/** Greeting from local clock: morning before 12, afternoon before 18, evening from 18. */
export function greeting(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

/** Format a Date as YYYY-MM-DD in local time. */
export function formatDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Format an ISO date string or Date as YYYY-MM-DD. */
export function formatDateValue(value: string | Date): string {
  if (typeof value === "string") {
    // Date-only strings are shown as stored (YYYY-MM-DD).
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    return formatDate(parseISO(value));
  }
  return formatDate(value);
}

/** Format like "2026-12-12 16:40" in local time (24-hour). */
export function formatDateTime(value: string | Date): string {
  const date = typeof value === "string" ? parseISO(value) : value;
  const day = formatDate(date);
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${day} ${hh}:${mm}`;
}

/** Format like "Saturday 2026-12-12" for the dashboard date line. */
export function formatDashboardDate(date: Date = new Date()): string {
  const weekday = date.toLocaleDateString(undefined, { weekday: "long" });
  return `${weekday} ${formatDate(date)}`;
}

/** Days late for an open deal; null when not late. */
export function lateDays(
  closeDate: string | null | undefined,
  asOf: Date,
): number | null {
  if (!closeDate) return null;
  const close = parseISO(closeDate);
  const days = differenceInCalendarDays(
    new Date(asOf.getFullYear(), asOf.getMonth(), asOf.getDate()),
    new Date(close.getFullYear(), close.getMonth(), close.getDate()),
  );
  return days > 0 ? days : null;
}

export type FollowUpGroup = "overdue" | "upcoming" | "later";

/**
 * Classify a follow-up date relative to today.
 * Today is upcoming (label "Today"). Day 14 is included; day 15 is later.
 */
export function followUpGroup(
  followUpDate: string,
  asOf: Date = new Date(),
): FollowUpGroup {
  const due = parseISO(followUpDate);
  const today = new Date(asOf.getFullYear(), asOf.getMonth(), asOf.getDate());
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  const days = differenceInCalendarDays(dueDay, today);
  if (days < 0) return "overdue";
  if (days <= 14) return "upcoming";
  return "later";
}

/** Label for an upcoming follow-up: "Today" when due today, else the date. */
export function followUpLabel(
  followUpDate: string,
  asOf: Date = new Date(),
): string {
  const due = parseISO(followUpDate);
  const today = new Date(asOf.getFullYear(), asOf.getMonth(), asOf.getDate());
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  if (differenceInCalendarDays(dueDay, today) === 0) return "Today";
  return formatDateValue(followUpDate);
}

/** Local `datetime-local` value (YYYY-MM-DDTHH:mm) from a Date or ISO string. */
export function toDateTimeLocalValue(value: string | Date = new Date()): string {
  const date = typeof value === "string" ? parseISO(value) : value;
  const day = formatDate(date);
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${day}T${hh}:${mm}`;
}

/** Convert a local `datetime-local` value to a UTC ISO string. */
export function fromDateTimeLocalValue(value: string): string {
  const date = new Date(value);
  return date.toISOString();
}
