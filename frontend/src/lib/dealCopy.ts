/** Delete confirmation and win/loss notice copy for deals. */

export function dealDeleteMessage(
  name: string,
  activityCount: number,
  stageChangeCount: number,
): string {
  const activities =
    activityCount === 1 ? "1 activity" : `${activityCount} activities`;
  const changes =
    stageChangeCount === 1
      ? "1 stage change"
      : `${stageChangeCount} stage changes`;
  return `Delete ${name}? Its ${activities} and ${changes} will be deleted. This can't be undone.`;
}

export function dealMarkedNotice(options: {
  name: string;
  marked: "won" | "lost";
  closeDate: string;
  contactBecameCustomer: boolean;
  contactName: string | null;
}): string {
  const verb = options.marked === "won" ? "won" : "lost";
  let message = `${options.name} marked ${verb}. Close date set to ${options.closeDate}.`;
  if (options.contactBecameCustomer && options.contactName) {
    message += ` ${options.contactName} is now a customer.`;
  }
  return message;
}
