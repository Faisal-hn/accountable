/** Delete confirmation copy for a contact. */

export function contactDeleteMessage(
  name: string,
  dealCount: number,
  activityCount: number,
): string {
  const deals = dealCount === 1 ? "1 deal" : `${dealCount} deals`;
  const activities =
    activityCount === 1 ? "1 activity" : `${activityCount} activities`;
  return `Delete ${name}? Their ${deals} will be kept, with no main contact. Their ${activities} will be deleted. This can't be undone.`;
}
