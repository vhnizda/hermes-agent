export interface SessionListGuardState {
  generation: number;
  tombstones: ReadonlySet<string>;
}

export function initialSessionListGuardState(): SessionListGuardState {
  return { generation: 0, tombstones: new Set() };
}

export function beginSessionListRequest(state: SessionListGuardState): {
  state: SessionListGuardState;
  requestGeneration: number;
} {
  const generation = state.generation + 1;
  return {
    state: { ...state, generation },
    requestGeneration: generation,
  };
}

export function invalidateSessionListRequests(
  state: SessionListGuardState,
  deletedIds: Iterable<string> | null,
): SessionListGuardState {
  const tombstones = new Set(state.tombstones);
  if (deletedIds !== null) {
    for (const id of deletedIds) tombstones.add(id);
  }
  return { generation: state.generation + 1, tombstones };
}

export function resetSessionListGuard(
  state: SessionListGuardState,
): SessionListGuardState {
  return { generation: state.generation + 1, tombstones: new Set() };
}

export function isCurrentSessionListRequest(
  state: SessionListGuardState,
  requestGeneration: number,
): boolean {
  return state.generation === requestGeneration;
}

export function applySessionListResponse<T extends { id: string }>(
  state: SessionListGuardState,
  requestGeneration: number,
  rows: T[],
): {
  state: SessionListGuardState;
  rows: T[];
  filteredCount: number;
} | null {
  if (!isCurrentSessionListRequest(state, requestGeneration)) return null;

  const visibleRows = rows.filter((row) => !state.tombstones.has(row.id));

  return {
    state,
    rows: visibleRows,
    filteredCount: rows.length - visibleRows.length,
  };
}

export function reconcileOverviewAfterDeletion<T extends { id: string }>(
  rows: T[],
  deletedIds: Iterable<string> | null,
): T[] {
  if (deletedIds === null) return [];
  const deleted = new Set(deletedIds);
  return rows.filter((row) => !deleted.has(row.id));
}

export function removeInvalidatedPinnedRows<T extends { id: string }>(
  rows: T[],
  pinnedId: string | null,
  routeId: string | null,
  deletedIds: Iterable<string> | null,
): T[] {
  const candidateIds = new Set(
    [pinnedId, routeId].filter((id): id is string => id !== null),
  );
  if (candidateIds.size === 0) return rows;

  if (deletedIds !== null) {
    const deleted = new Set(deletedIds);
    for (const id of [...candidateIds]) {
      if (!deleted.has(id)) candidateIds.delete(id);
    }
  }
  if (candidateIds.size === 0) return rows;

  return rows.filter((row) => !candidateIds.has(row.id));
}
