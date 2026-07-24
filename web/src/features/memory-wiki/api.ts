import { fetchJSON } from "@/lib/api";

import type { MemoryWikiDayDetail, MemoryWikiDaysResponse } from "./model";

export function getMemoryWikiDays(limit = 90): Promise<MemoryWikiDaysResponse> {
  return fetchJSON<MemoryWikiDaysResponse>(`/api/memory-wiki/days?limit=${limit}`);
}

const MEMORY_WIKI_DAY_LIMIT = 10_000;

export function getMemoryWikiDay(
  date: string,
  limit = MEMORY_WIKI_DAY_LIMIT,
  offset = 0,
): Promise<MemoryWikiDayDetail> {
  return fetchJSON<MemoryWikiDayDetail>(
    `/api/memory-wiki/days/${encodeURIComponent(date)}?limit=${limit}&offset=${offset}`,
  );
}
