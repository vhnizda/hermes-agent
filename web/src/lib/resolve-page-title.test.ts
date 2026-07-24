import { describe, expect, it } from "vitest";

import type { Translations } from "@/i18n/types";
import { resolvePageTitle } from "./resolve-page-title";

const translations = {
  app: {
    nav: {
      sessions: "Sessions",
    },
    webUi: "Hermes",
  },
} as unknown as Translations;

describe("resolvePageTitle", () => {
  it("keeps transcript deep links oriented as Sessions", () => {
    expect(resolvePageTitle("/sessions/session-id", translations, [])).toBe(
      "Sessions",
    );
    expect(
      resolvePageTitle("/sessions/session%2Fwith%20spaces", translations, []),
    ).toBe("Sessions");
  });

  it("uses the routed navigation label for Memory Wiki", () => {
    expect(resolvePageTitle("/memory-wiki", translations, [])).toBe(
      "Memory Wiki",
    );
  });
});
