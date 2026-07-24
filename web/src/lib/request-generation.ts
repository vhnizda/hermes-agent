export interface RequestGenerationState {
  generation: number;
  loading: boolean;
}

export function beginRequest(state: RequestGenerationState): {
  state: RequestGenerationState;
  requestGeneration: number;
} {
  const generation = state.generation + 1;
  return {
    state: { generation, loading: true },
    requestGeneration: generation,
  };
}

export function settleRequest(
  state: RequestGenerationState,
  requestGeneration: number,
): RequestGenerationState {
  return requestGeneration === state.generation
    ? { ...state, loading: false }
    : state;
}

export function invalidateRequests(
  state: RequestGenerationState,
): RequestGenerationState {
  return { generation: state.generation + 1, loading: false };
}

export function isCurrentRequest(
  state: RequestGenerationState,
  requestGeneration: number,
): boolean {
  return state.generation === requestGeneration;
}
