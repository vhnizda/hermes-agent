import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import MemoryWikiPage, {
  MemoryWikiError,
  MemoryWikiLoadingStatus,
  MemoryWikiTruncationWarning,
} from "./MemoryWikiPage";
import {
  mergeMemoryWikiDayDetailPages,
  reconcileSelectedMemoryWikiDate,
} from "@/features/memory-wiki/model";


describe("MemoryWikiPage", () => {
  it("renders the read-only daily-log workspace with accessible loading status", () => {
    const html = renderToStaticMarkup(<MemoryWikiPage />);

    expect(html).toContain("Memory Wiki");
    expect(html).toContain("Daily Logs");
    expect(html).toContain("Read-only session history");
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("Loading daily logs");
  });

  it("announces errors", () => {
    const html = renderToStaticMarkup(<MemoryWikiError message="Load failed" />);

    expect(html).toContain('role="alert"');
    expect(html).toContain('aria-live="assertive"');
    expect(html).toContain("Load failed");
  });

  it("announces refreshes while existing daily logs remain rendered", () => {
    const html = renderToStaticMarkup(<MemoryWikiLoadingStatus refreshing />);

    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("Refreshing daily logs");
  });

  it("refreshes detail when the selected day survives an index refresh", () => {
    expect(
      reconcileSelectedMemoryWikiDate("2026-07-22", [
        { date: "2026-07-22" },
        { date: "2026-07-21" },
      ]),
    ).toEqual({ date: "2026-07-22", reloadDetail: true });
    expect(
      reconcileSelectedMemoryWikiDate("2026-07-20", [
        { date: "2026-07-22" },
      ]),
    ).toEqual({ date: "2026-07-22", reloadDetail: false });
  });

  it("warns when a bounded day scan may be incomplete", () => {
    const html = renderToStaticMarkup(<MemoryWikiTruncationWarning scanLimit={10_000} />);

    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("10,000");
    expect(html).toContain("not a complete-day total");
  });

  it("merges paginated day sessions without duplicates", () => {
    const session = (id: string) => ({
      id,
      title: id,
      source: "cli",
      model: null,
      started_at: 1,
      last_active: 1,
      message_count: 1,
      preview: id,
    });
    const base = {
      date: "2026-07-22",
      summary: { session_count: 3, message_count: 3, sources: ["cli"] },
      pagination: {
        limit: 2,
        offset: 0,
        returned: 2,
        total: 3,
        has_more: true,
        scan_limit: 10_000,
        truncated: false,
      },
      sessions: [session("a"), session("b")],
    };
    const next = {
      ...base,
      pagination: {
        limit: 2,
        offset: 2,
        returned: 2,
        total: 3,
        has_more: false,
        scan_limit: 10_000,
        truncated: false,
      },
      sessions: [session("b"), session("c")],
    };

    expect(mergeMemoryWikiDayDetailPages(base, next).sessions.map(({ id }) => id)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });
});
