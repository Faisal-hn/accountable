/** Delete confirmation copy for an organization. */

export function organizationDeleteMessage(
  name: string,
  contactCount: number,
  dealCount: number,
): string {
  const contacts =
    contactCount === 1 ? "1 contact" : `${contactCount} contacts`;
  const deals = dealCount === 1 ? "1 deal" : `${dealCount} deals`;
  return `Delete ${name}? Its ${contacts} and ${deals} will be kept, with no organization. This can't be undone.`;
}
