import type { ChatOllama } from "@langchain/ollama";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LlmService } from "../src/services/llm.service.js";

afterEach(() => vi.restoreAllMocks());

function fakeChat(invoke: (...args: unknown[]) => unknown) {
  return { invoke: vi.fn(invoke) } as unknown as ChatOllama & { invoke: ReturnType<typeof vi.fn> };
}

describe("LlmService", () => {
  it("sends the system and user text and returns the reply text", async () => {
    const chat = fakeChat(async () => ({ content: "hello" }));

    const reply = await new LlmService(chat).complete({ system: "rules", user: "task" });

    expect(reply).toBe("hello");
    const [messages, options] = chat.invoke.mock.calls[0] as [Array<{ content: string }>, Record<string, unknown>];
    expect(messages.map((m) => m.content)).toEqual(["rules", "task"]);
    expect(options.format).toBeUndefined();
    expect(options.signal).toBeInstanceOf(AbortSignal); // a request can never hang forever
  });

  it("asks Ollama for JSON when requested", async () => {
    const chat = fakeChat(async () => ({ content: "{}" }));

    await new LlmService(chat).complete({ system: "s", user: "u", json: true });

    expect((chat.invoke.mock.calls[0] as unknown[])[1]).toMatchObject({ format: "json" });
  });

  it("returns an empty string for non-text replies", async () => {
    const chat = fakeChat(async () => ({ content: [{ type: "image" }] }));

    expect(await new LlmService(chat).complete({ system: "s", user: "u" })).toBe("");
  });

  it("turns any failure into a clean 503 and logs no prompt text", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const chat = fakeChat(async () => {
      throw new Error("connect ECONNREFUSED 127.0.0.1:11434");
    });

    await expect(
      new LlmService(chat).complete({ system: "SECRET-RULES", user: "SECRET-QUESTION-TEXT" }),
    ).rejects.toMatchObject({ status: 503, message: "Language model is unavailable" });

    const logged = JSON.stringify(errorLog.mock.calls);
    expect(logged).not.toContain("SECRET");
  });
});
