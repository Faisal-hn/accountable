/** Case-insensitive match against the text of the cells on screen. */

export function matchesSearch(
  query: string,
  cellTexts: Array<string | number | null | undefined>,
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return cellTexts.some((cell) => {
    if (cell === null || cell === undefined) return false;
    return String(cell).toLowerCase().includes(needle);
  });
}
