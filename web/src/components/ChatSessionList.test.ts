import { describe, expect, it } from "vitest";

import { chatSessionListScopeKey } from "@/lib/chat-session-list-scope";

describe("ChatSessionList profile scope", () => {
  it("uses distinct component identities for distinct profiles", () => {
    expect(chatSessionListScopeKey("richard")).toBe("profile:richard");
    expect(chatSessionListScopeKey("sierra")).toBe("profile:sierra");
    expect(chatSessionListScopeKey(undefined)).toBe("profile:");
    expect(chatSessionListScopeKey("richard")).not.toBe(
      chatSessionListScopeKey("sierra"),
    );
  });
});
