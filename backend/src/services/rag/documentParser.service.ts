import { extractText, getDocumentProxy } from "unpdf";
import { HttpError } from "../../utils/errors.js";

// STEP 1 of ingestion: turn an uploaded file (bytes) into clean plain text.
// Supports PDF, TXT and Markdown (body only; YAML frontmatter is stripped).

export type SupportedFormat = "pdf" | "txt";

export interface ParsedDocument {
  text: string;
  format: SupportedFormat;
  pageCount?: number; // PDFs only
}

export const SUPPORTED_EXTENSIONS = [".pdf", ".txt", ".md"] as const;

/** Removes an optional `---` YAML header so markdown sample docs ingest as body text only. */
export function stripYamlFrontmatter(raw: string): string {
  if (!raw.startsWith("---\n")) return raw;
  const end = raw.indexOf("\n---\n", 4);
  return end === -1 ? raw : raw.slice(end + 5).trimStart();
}

const PDF_MAGIC = "%PDF-";

// Makes text from any source look the same: Unix line endings, no hidden characters,
// no trailing spaces and never more than one blank line in a row.
export function normalizeText(raw: string): string {
  return raw
    .replace(/^\uFEFF/, "") // byte-order mark
    .replace(/\r\n?/g, "\n")
    .replace(/\f/g, "\n\n") // PDF page breaks
    .replace(/\u0000/g, "")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export class DocumentParser {
  async parse(file: Buffer, fileName: string): Promise<ParsedDocument> {
    const extension = fileName.toLowerCase().slice(fileName.lastIndexOf("."));

    if (extension === ".pdf") return this.parsePdf(file);
    if (extension === ".txt") return this.parseText(file);
    if (extension === ".md") return this.parseText(file, { stripFrontmatter: true });

    throw new HttpError(400, "Unsupported file type. Only PDF, TXT and Markdown files are allowed.");
  }

  private parseText(file: Buffer, options?: { stripFrontmatter?: boolean }): ParsedDocument {
    let decoded: string;
    try {
      // `fatal: true` makes invalid UTF-8 (e.g. a renamed binary file) throw instead of producing garbage.
      decoded = new TextDecoder("utf-8", { fatal: true }).decode(file);
    } catch {
      throw new HttpError(400, "The TXT file is not valid UTF-8 text.");
    }

    if (decoded.includes("\u0000")) {
      throw new HttpError(400, "The TXT file contains binary data.");
    }

    const normalized = normalizeText(options?.stripFrontmatter ? stripYamlFrontmatter(decoded) : decoded);
    return { text: this.requireText(normalized), format: "txt" };
  }

  private async parsePdf(file: Buffer): Promise<ParsedDocument> {
    // Check the file really is a PDF, not just named .pdf.
    if (file.subarray(0, 1024).toString("latin1").indexOf(PDF_MAGIC) === -1) {
      throw new HttpError(400, "The file is not a valid PDF.");
    }

    try {
      // pdf.js needs its own copy of the bytes (it takes ownership of the buffer).
      const pdf = await getDocumentProxy(new Uint8Array(file));
      const { totalPages, text } = await extractText(pdf, { mergePages: false });
      const joined = normalizeText(text.join("\n\n"));

      return { text: this.requireText(joined), format: "pdf", pageCount: totalPages };
    } catch (error) {
      if (error instanceof HttpError) throw error;
      // Do not echo parser internals back to the client.
      throw new HttpError(400, "The PDF could not be read. It may be corrupted or password-protected.");
    }
  }

  private requireText(text: string): string {
    if (text === "") {
      throw new HttpError(422, "No text could be extracted. Scanned (image-only) documents are not supported.");
    }
    return text;
  }
}
