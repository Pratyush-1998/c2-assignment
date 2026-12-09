import { Embeddings } from "@langchain/core/embeddings";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EmbeddingService } from "../src/services/rag/embedding.service.js";
import { HttpError } from "../src/utils/errors.js";
import { FakeEmbeddings } from "./helpers/fakes.js";

class BrokenEmbeddings extends Embeddings {
  constructor() {
    super({});
  }
  async embedDocuments(): Promise<number[][]> {
    throw new Error("connect ECONNREFUSED 127.0.0.1:11434");
  }
  async embedQuery(): Promise<number[]> {
    throw new Error("connect ECONNREFUSED 127.0.0.1:11434");
  }
}

class WrongCountEmbeddings extends FakeEmbeddings {
  override async embedDocuments(): Promise<number[][]> {
    return [[1, 2, 3]]; // always one vector, whatever we ask for
  }
}

describe("EmbeddingService", () => {
  afterEach(() => vi.restoreAllMocks());

  it("returns one vector per text", async () => {
    const vectors = await new EmbeddingService(new FakeEmbeddings()).embedDocuments(["a b", "c d", "e f"]);

    expect(vectors).toHaveLength(3);
    expect(vectors.every((v) => v.length === vectors[0]?.length)).toBe(true);
  });

  it("returns an empty list for no input without calling the model", async () => {
    expect(await new EmbeddingService(new BrokenEmbeddings()).embedDocuments([])).toEqual([]);
  });

  it("turns model failures into a generic 503 and never logs the embedded text", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const service = new EmbeddingService(new BrokenEmbeddings());
    const secretText = "HR-CONFIDENTIAL salary text";

    const error = await service.embedDocuments([secretText]).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).status).toBe(503);
    expect((error as HttpError).message).toBe("Embedding service is unavailable");
    expect(JSON.stringify(logged.mock.calls)).not.toContain(secretText);
  });

  it("fails on a query when the model is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(new EmbeddingService(new BrokenEmbeddings()).embedQuery("hi")).rejects.toMatchObject({ status: 503 });
  });

  it("rejects a response with the wrong number of vectors", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(new EmbeddingService(new WrongCountEmbeddings()).embedDocuments(["a", "b"])).rejects.toMatchObject({
      status: 503,
    });
  });
});
