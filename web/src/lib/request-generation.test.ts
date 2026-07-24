import { describe, expect, it } from "vitest";

import {
  beginRequest,
  invalidateRequests,
  isCurrentRequest,
  settleRequest,
} from "./request-generation";

describe("request generation state", () => {
  it("does not let an older overlapping request clear loading", () => {
    const first = beginRequest({ generation: 0, loading: false });
    const second = beginRequest(first.state);

    expect(settleRequest(second.state, first.requestGeneration)).toEqual(
      second.state,
    );
    expect(settleRequest(second.state, second.requestGeneration)).toEqual({
      generation: 2,
      loading: false,
    });
  });

  it("rejects an older search response after a newer query starts", () => {
    const olderSearch = beginRequest({ generation: 0, loading: false });
    const newerSearch = beginRequest(olderSearch.state);

    expect(
      isCurrentRequest(newerSearch.state, olderSearch.requestGeneration),
    ).toBe(false);
    expect(
      isCurrentRequest(newerSearch.state, newerSearch.requestGeneration),
    ).toBe(true);
  });

  it("invalidates pending work on reset or unmount", () => {
    const pending = beginRequest({ generation: 3, loading: false });

    expect(invalidateRequests(pending.state)).toEqual({
      generation: 5,
      loading: false,
    });
  });
});
