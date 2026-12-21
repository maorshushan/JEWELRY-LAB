import type { Stone } from "../types";

/** The ids of the stones that act with `id`: its whole group, or just itself. */
export function groupMembers(stones: Stone[], id: string | null): string[] {
  if (!id) return [];
  const s = stones.find((x) => x.id === id);
  if (!s) return [];
  if (!s.group) return [s.id];
  return stones.filter((x) => x.group === s.group).map((x) => x.id);
}

/** The group the selected stone belongs to, or null. */
export function selectedGroup(stones: Stone[], id: string | null): string | null {
  return (id && stones.find((x) => x.id === id)?.group) || null;
}
