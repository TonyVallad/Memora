/** Adds a day group to the selection, or removes it when every id is already selected. */
export function toggleGroupSelection(current: string[], ids: string[]): string[] {
  if (ids.length === 0) return current;
  const selected = new Set(current);
  const allSelected = ids.every((id) => selected.has(id));
  if (allSelected) {
    for (const id of ids) selected.delete(id);
  } else {
    for (const id of ids) selected.add(id);
  }
  return [...selected];
}
