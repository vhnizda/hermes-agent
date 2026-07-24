import { describe, expect, it } from "vitest";

import * as guard from "./session-list-guard";

describe("session list deletion guard", () => {
  it("rejects a pre-delete list response after a single delete", () => {
    const first = guard.beginSessionListRequest(
      guard.initialSessionListGuardState(),
    );
    const afterDelete = guard.invalidateSessionListRequests(first.state, [
      "deleted",
    ]);

    expect(
      guard.applySessionListResponse(afterDelete, first.requestGeneration, [
        { id: "deleted" },
        { id: "kept" },
      ]),
    ).toBeNull();
  });

  it("rejects a pre-delete list response after a bulk delete", () => {
    const first = guard.beginSessionListRequest(
      guard.initialSessionListGuardState(),
    );
    const afterDelete = guard.invalidateSessionListRequests(first.state, [
      "deleted-a",
      "deleted-b",
    ]);

    expect(
      guard.applySessionListResponse(afterDelete, first.requestGeneration, [
        { id: "deleted-a" },
        { id: "deleted-b" },
        { id: "kept" },
      ]),
    ).toBeNull();
  });

  it.each(["delete empty", "prune"])(
    "removes a pinned row synchronously when %s has an unknown deletion set",
    () => {
      const rows = [{ id: "pinned" }, { id: "kept" }];

      expect(
        guard.removeInvalidatedPinnedRows(
          rows,
          "pinned",
          "pinned",
          null,
        ),
      ).toEqual([{ id: "kept" }]);
    },
  );

  it("retains a tombstone while a newer response still contains the deleted row", () => {
    const deleted = guard.invalidateSessionListRequests(
      guard.initialSessionListGuardState(),
      ["deleted"],
    );
    const staleBackendRequest = guard.beginSessionListRequest(deleted);
    const stillPresent = guard.applySessionListResponse(
      staleBackendRequest.state,
      staleBackendRequest.requestGeneration,
      [{ id: "deleted" }, { id: "kept" }],
    );

    expect(stillPresent?.rows).toEqual([{ id: "kept" }]);
    expect([...(stillPresent?.state.tombstones ?? [])]).toEqual(["deleted"]);
  });

  it("retains tombstones across responses from unrelated pages", () => {
    const deleted = guard.invalidateSessionListRequests(
      guard.initialSessionListGuardState(),
      ["deleted"],
    );
    const unrelatedPageRequest = guard.beginSessionListRequest(deleted);
    const unrelatedPage = guard.applySessionListResponse(
      unrelatedPageRequest.state,
      unrelatedPageRequest.requestGeneration,
      [{ id: "kept" }],
    );

    expect(unrelatedPage).not.toBeNull();
    expect([...unrelatedPage!.state.tombstones]).toEqual(["deleted"]);
    const laterRequest = guard.beginSessionListRequest(unrelatedPage!.state);
    const later = guard.applySessionListResponse(
      laterRequest.state,
      laterRequest.requestGeneration,
      [{ id: "deleted" }, { id: "kept" }],
    );
    expect(later?.rows).toEqual([{ id: "kept" }]);
  });

  it("clears overview rows when a destructive operation cannot report IDs", () => {
    expect(
      guard.reconcileOverviewAfterDeletion(
        [{ id: "possibly-deleted" }, { id: "possibly-kept" }],
        null,
      ),
    ).toEqual([]);
    expect(
      guard.reconcileOverviewAfterDeletion(
        [{ id: "deleted" }, { id: "kept" }],
        ["deleted"],
      ),
    ).toEqual([{ id: "kept" }]);
  });

  it("explicitly resets tombstones when an import may restore IDs", () => {
    const deleted = guard.invalidateSessionListRequests(
      guard.initialSessionListGuardState(),
      ["deleted"],
    );

    const reset = guard.resetSessionListGuard(deleted);

    expect(reset.generation).toBe(deleted.generation + 1);
    expect([...reset.tombstones]).toEqual([]);
  });
});
