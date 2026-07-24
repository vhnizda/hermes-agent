export function profileScopedSessionKey(
  profile: string,
  sessionId = "workspace",
): string {
  return `${profile}:${sessionId}`;
}

export function sessionDeepLink(sessionId: string): string {
  return `/sessions/${encodeURIComponent(sessionId)}`;
}

export function sessionDeepLinkLocation(
  sessionId: string,
  profile: string,
): { pathname: string; search: string } {
  const normalizedProfile = profile.trim();
  return {
    pathname: sessionDeepLink(sessionId),
    search:
      normalizedProfile && normalizedProfile !== "default"
        ? `?profile=${encodeURIComponent(normalizedProfile)}`
        : "",
  };
}

export function clearPinnedDeepLinkSession<T extends { id: string }>(
  sessions: T[],
  pinnedSessionId: string | null,
): T[] {
  return pinnedSessionId
    ? sessions.filter((session) => session.id !== pinnedSessionId)
    : sessions;
}

export function clearedSessionDeepLinkState(error: string | null = null) {
  return { expandedId: null, error };
}

export function shouldInvalidatePinnedDeepLink(
  pinnedSessionId: string | null,
  deletedSessionIds: Iterable<string> | null,
): boolean {
  if (!pinnedSessionId) return false;
  if (deletedSessionIds === null) return true;
  return new Set(deletedSessionIds).has(pinnedSessionId);
}

export function shouldReloadPinnedDeepLink(
  routedSessionId: string | null,
  deletedSessionIds: Iterable<string> | null,
): boolean {
  return routedSessionId !== null && deletedSessionIds === null;
}

export function shouldLeaveDeletedSessionRoute(
  routedSessionId: string | null,
  deletedSessionIds: Iterable<string> | null,
): boolean {
  return (
    deletedSessionIds !== null &&
    shouldInvalidatePinnedDeepLink(routedSessionId, deletedSessionIds)
  );
}
