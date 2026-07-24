import { afterEach, describe, expect, it, vi } from "vitest";

import { setManagementProfile } from "@/lib/api";
import { getMemoryWikiDay, getMemoryWikiDays } from "./api";

afterEach(() => {
  setManagementProfile("");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Memory Wiki API", () => {
  it("loads a bounded day index for the selected management profile", async () => {
    vi.stubGlobal("window", {});
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ days: [] }), {
          headers: { "Content-Type": "application/json" },
          status: 200,
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    setManagementProfile("richard");

    await expect(getMemoryWikiDays(30)).resolves.toEqual({ days: [] });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/memory-wiki/days?limit=30&profile=richard",
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("loads one selected UTC day for the selected management profile", async () => {
    vi.stubGlobal("window", {});
    const body = {
      date: "2026-07-22",
      summary: { session_count: 0, message_count: 0, sources: [] },
      sessions: [],
    };
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify(body), {
          headers: { "Content-Type": "application/json" },
          status: 200,
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    setManagementProfile("sierra");

    await expect(getMemoryWikiDay("2026-07-22", 200, 400)).resolves.toEqual(body);

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/memory-wiki/days/2026-07-22?limit=200&offset=400&profile=sierra",
      expect.objectContaining({ credentials: "include" }),
    );
  });
});
