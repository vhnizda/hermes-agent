import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  SessionDeepLinkAlert,
  SessionDeepLinkLoadingStatus,
  SessionExpansionButton,
} from "./SessionsPage";

describe("SessionsPage deep-link accessibility", () => {
  it("announces a session lookup in progress", () => {
    const html = renderToStaticMarkup(
      <SessionDeepLinkLoadingStatus sessionId="session-1" />,
    );

    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("Loading session session-1");
  });

  it("announces a failed session lookup", () => {
    const html = renderToStaticMarkup(
      <SessionDeepLinkAlert sessionId="missing" detail="not found" />,
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain('aria-live="assertive"');
    expect(html).toContain("Unable to load session missing");
    expect(html).toContain("not found");
  });

  it("exposes session expansion as a native button", () => {
    const html = renderToStaticMarkup(
      <SessionExpansionButton
        expanded
        controlsId="session-details-1"
        label="Collapse session"
        onToggle={() => {}}
      />,
    );

    expect(html).toContain("<button");
    expect(html).toContain('aria-label="Collapse session"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-controls="session-details-1"');
  });
});
