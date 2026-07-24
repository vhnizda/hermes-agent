export function chatSessionListScopeKey(profile: string | undefined): string {
  return `profile:${profile ?? ""}`;
}
