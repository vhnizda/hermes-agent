import { describe, expect, it } from "vitest";

import {
  clearPinnedDeepLinkSession,
  clearedSessionDeepLinkState,
  profileScopedSessionKey,
  shouldInvalidatePinnedDeepLink,
  shouldLeaveDeletedSessionRoute,
  shouldReloadPinnedDeepLink,
  sessionDeepLink,
  sessionDeepLinkLocation,
} from "./session-deep-link";

describe("sessionDeepLink", () => {
  it("builds a route-safe transcript URL", () => {
    expect(sessionDeepLink("session/with spaces")).toBe(
      "/sessions/session%2Fwith%20spaces",
    );
  });

  it("preserves non-default profile scope in a router-native location", () => {
    expect(sessionDeepLinkLocation("session/with spaces", "sierra")).toEqual({
      pathname: "/sessions/session%2Fwith%20spaces",
      search: "?profile=sierra",
    });
    expect(sessionDeepLinkLocation("session", "default")).toEqual({
      pathname: "/sessions/session",
      search: "",
    });
  });

  it("namespaces workspace and row identity by profile", () => {
    expect(profileScopedSessionKey("richard")).not.toBe(
      profileScopedSessionKey("sierra"),
    );
    expect(profileScopedSessionKey("richard", "same-id")).toBe(
      "richard:same-id",
    );
  });

  it("removes the previous pinned row when the route changes or is removed", () => {
    const sessions = [{ id: "pinned" }, { id: "current-page" }];

    expect(clearPinnedDeepLinkSession(sessions, "pinned")).toEqual([
      { id: "current-page" },
    ]);
    expect(clearPinnedDeepLinkSession(sessions, null)).toBe(sessions);
  });

  it("clears expansion and exposes lookup failures", () => {
    expect(clearedSessionDeepLinkState()).toEqual({
      expandedId: null,
      error: null,
    });
    expect(clearedSessionDeepLinkState("not found")).toEqual({
      expandedId: null,
      error: "not found",
    });
  });

  it("invalidates a cached pin for a matching single delete", () => {
    expect(shouldInvalidatePinnedDeepLink("pinned", ["pinned"])).toBe(true);
    expect(shouldInvalidatePinnedDeepLink("pinned", ["other"])).toBe(false);
  });

  it("invalidates a cached pin included in a bulk delete", () => {
    expect(
      shouldInvalidatePinnedDeepLink("pinned", new Set(["first", "pinned"])),
    ).toBe(true);
  });

  it("conservatively invalidates a cached pin when deleted IDs are unknown", () => {
    expect(shouldInvalidatePinnedDeepLink("pinned", null)).toBe(true);
    expect(shouldInvalidatePinnedDeepLink(null, null)).toBe(false);
  });

  it("rechecks an unchanged route target after an unknown destructive set", () => {
    expect(shouldReloadPinnedDeepLink("pinned", null)).toBe(true);
    expect(shouldReloadPinnedDeepLink(null, null)).toBe(false);
    expect(shouldReloadPinnedDeepLink("pinned", ["pinned"])).toBe(false);
  });

  it("leaves the stale detail route only for a known matching deletion", () => {
    expect(shouldLeaveDeletedSessionRoute("pinned", ["pinned"])).toBe(true);
    expect(shouldLeaveDeletedSessionRoute("pinned", ["other"])).toBe(false);
    expect(shouldLeaveDeletedSessionRoute("pinned", null)).toBe(false);
  });
});
