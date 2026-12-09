import { describe, expect, it } from "vitest";
import { DocumentParser, normalizeText } from "../src/services/rag/documentParser.service.js";
import { HttpError } from "../src/utils/errors.js";
import { makePdf } from "./helpers/makePdf.js";

const parser = new DocumentParser();

async function statusOf(promise: Promise<unknown>): Promise<number | undefined> {
  try {
    await promise;
  } catch (error) {
    return error instanceof HttpError ? error.status : undefined;
  }
  return undefined;
}

describe("DocumentParser - TXT", () => {
  it("extracts and normalizes text (BOM, Windows line endings, extra blank lines)", async () => {
    const raw = "\uFEFFTitle  \r\n\r\n\r\n\r\nSecond line\r\n";
    const parsed = await parser.parse(Buffer.from(raw, "utf8"), "notes.txt");

    expect(parsed.format).toBe("txt");
    expect(parsed.text).toBe("Title\n\nSecond line");
  });

  it("accepts upper-case extensions", async () => {
    const parsed = await parser.parse(Buffer.from("hello"), "NOTES.TXT");
    expect(parsed.text).toBe("hello");
  });

  it("rejects binary data and invalid UTF-8", async () => {
    expect(await statusOf(parser.parse(Buffer.from([0xff, 0xfe, 0x00, 0x80, 0x81]), "a.txt"))).toBe(400);
    expect(await statusOf(parser.parse(Buffer.from("abc\u0000def"), "a.txt"))).toBe(400);
  });

  it("rejects empty files with 422", async () => {
    expect(await statusOf(parser.parse(Buffer.from("  \n \n"), "a.txt"))).toBe(422);
  });

  it("strips YAML frontmatter from markdown files", async () => {
    const md = `---
title: Demo
doc_id: demo
---
# Heading

Body text.
`;
    const parsed = await parser.parse(Buffer.from(md, "utf8"), "policy.md");
    expect(parsed.text).toBe("# Heading\n\nBody text.");
  });

  it("rejects unsupported file types", async () => {
    expect(await statusOf(parser.parse(Buffer.from("x"), "report.docx"))).toBe(400);
    expect(await statusOf(parser.parse(Buffer.from("x"), "noextension"))).toBe(400);
  });
});

describe("DocumentParser - PDF", () => {
  it("extracts text from every page and keeps lines", async () => {
    const lines = Array.from({ length: 70 }, (_, i) => `Line number ${i + 1}`); // forces 2 pages
    const parsed = await parser.parse(makePdf(["1. Heading", ...lines]), "doc.pdf");

    expect(parsed.format).toBe("pdf");
    expect(parsed.pageCount).toBe(2);
    expect(parsed.text.split("\n")[0]).toBe("1. Heading");
    expect(parsed.text).toContain("Line number 70");
  });

  it("rejects a file that is named .pdf but is not a PDF", async () => {
    expect(await statusOf(parser.parse(Buffer.from("just text"), "fake.pdf"))).toBe(400);
  });

  it("rejects a corrupted PDF with a generic message", async () => {
    const error = await parser.parse(Buffer.from("%PDF-1.4\nthis is garbage"), "broken.pdf").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).status).toBe(400);
    expect((error as HttpError).message).not.toContain("garbage");
  });

  it("rejects a PDF without text with 422 (scanned documents)", async () => {
    expect(await statusOf(parser.parse(makePdf([]), "empty.pdf"))).toBe(422);
  });
});

describe("normalizeText", () => {
  it("removes NUL characters and trailing spaces", () => {
    expect(normalizeText("a \u0000b  \nc")).toBe("a b\nc");
  });
});
