import { describe, expect, it } from "vitest";
import { mapAskResponse } from "../src/services/chatService";

describe("mapAskResponse", () => {
  it("returns an answer with citations on success", () => {
    const answer = mapAskResponse(200, {
      success: true,
      answer: "You get 24 days of leave [1].",
      citations: [{ documentName: "Leave Policy", section: "Annual Leave", version: "2.0" }],
    });

    expect(answer.outcome).toBe("answered");
    expect(answer.citations).toHaveLength(1);
    expect(answer.citations[0].documentName).toBe("Leave Policy");
  });

  it("returns unknown with no citations on 404", () => {
    const answer = mapAskResponse(404, {
      success: false,
      answer: "I don't know based on the available knowledge sources.",
      citations: [],
    });

    expect(answer.outcome).toBe("unknown");
    expect(answer.citations).toEqual([]);
  });
});