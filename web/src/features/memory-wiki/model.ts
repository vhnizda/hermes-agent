export interface MemoryWikiDay {
  date: string;
  session_count: number;
  message_count: number;
  sources: string[];
  last_active: number;
}

export interface MemoryWikiDaysResponse {
  days: MemoryWikiDay[];
}

export interface MemoryWikiSession {
  id: string;
  title: string;
  source: string;
  model: string | null;
  started_at: number;
  last_active: number;
  message_count: number;
  preview: string;
}

export interface MemoryWikiDayDetail {
  date: string;
  summary: {
    session_count: number;
    message_count: number;
    sources: string[];
  };
  pagination: {
    limit: number;
    offset: number;
    returned: number;
    total: number;
    has_more: boolean;
    scan_limit: number;
    truncated: boolean;
  };
  sessions: MemoryWikiSession[];
}

export function reconcileSelectedMemoryWikiDate(
  current: string | null,
  days: Array<Pick<MemoryWikiDay, "date">>,
): { date: string | null; reloadDetail: boolean } {
  if (current && days.some((day) => day.date === current)) {
    return { date: current, reloadDetail: true };
  }
  return { date: days[0]?.date ?? null, reloadDetail: false };
}

export function mergeMemoryWikiDayDetailPages(
  current: MemoryWikiDayDetail,
  next: MemoryWikiDayDetail,
): MemoryWikiDayDetail {
  if (current.date !== next.date) return next;
  const seen = new Set(current.sessions.map((session) => session.id));
  return {
    ...next,
    sessions: [
      ...current.sessions,
      ...next.sessions.filter((session) => !seen.has(session.id)),
    ],
  };
}
