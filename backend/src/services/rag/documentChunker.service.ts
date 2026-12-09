import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import type { DocumentChunk, DocumentInfo } from "./ragTypes.js";

// STEP 2 of ingestion: cut the text into chunks.
//
// Strategy (best first):
//   1. Split the text into SECTIONS using its headings, so a chunk never mixes two topics.
//   2. A section that fits in one chunk stays whole.
//   3. A section that is too long is packed sentence by sentence into chunks of at most
//      `chunkSize` characters. Each new chunk STARTS with the last sentence(s) of the previous one
//      (up to `chunkOverlap` characters), so an idea cut at a boundary appears in both chunks.
//      (LangChain's splitter only overlaps units smaller than the overlap, so it cannot guarantee
//      this for paragraph-sized text. We use it only for a single sentence that is itself too long.)
//   4. If the document has no recognisable headings, the whole text is one "Overview" section
//      and step 3 does the work.
//   5. Tiny sections (e.g. a title line) are merged into a neighbour instead of becoming chunks.

export interface ChunkerOptions {
  chunkSize?: number; // max characters per chunk
  chunkOverlap?: number; // characters repeated between neighbouring chunks of the same section
}

export interface Section {
  heading: string;
  body: string;
}

const DEFAULT_CHUNK_SIZE = 1000;
const DEFAULT_CHUNK_OVERLAP = 150; // 15%
const DEFAULT_SECTION = "Overview"; // text before the first heading
const MAX_HEADING_LENGTH = 80;
const MIN_SECTION_CHARS = 100; // shorter sections are merged into a neighbour

// "# Title", "## Title"
const MARKDOWN_HEADING = /^#{1,6}\s+(.+?)\s*#*$/;
// "Section 2.1 - Annual Leave", "Chapter 3: Security", "Appendix A"
const KEYWORD_HEADING = /^(section|article|chapter|part|appendix)\s+[0-9IVXLivxl]+[A-Za-z]?(\.[0-9]+)*\b/i;
// "2. Annual Leave", "2.1 Annual Leave", "3) Security"
const NUMBERED_HEADING = /^\d+(\.\d+)*[.)]?\s+(\S.*)$/;
// "ANNUAL LEAVE"
const ALL_CAPS_HEADING = /^[A-Z][A-Z0-9 &/,'()-]*$/;
// "=====" or "-----" under a title
const UNDERLINE = /^(={3,}|-{3,})$/;

interface HeadingMatch {
  title: string;
  consumesNextLine: boolean; // true when the next line was only an underline
}

// Decides whether `line` is a heading. These are heuristics: they handle common formats, not every format.
export function detectHeading(line: string, nextLine?: string): HeadingMatch | null {
  const text = line.trim();
  if (text === "" || text.length > MAX_HEADING_LENGTH || UNDERLINE.test(text)) return null;

  const markdown = MARKDOWN_HEADING.exec(text);
  if (markdown?.[1]) return { title: markdown[1], consumesNextLine: false };

  if (nextLine !== undefined && UNDERLINE.test(nextLine.trim())) {
    return { title: text, consumesNextLine: true };
  }

  const endsLikeSentence = /[.,;:]$/.test(text);

  if (KEYWORD_HEADING.test(text) && !endsLikeSentence) {
    return { title: text, consumesNextLine: false };
  }

  // A numbered line is a heading only if it looks like a title and not a list item
  // (e.g. "1. Submit the form before Friday." is a list item).
  const numbered = NUMBERED_HEADING.exec(text);
  if (numbered?.[2] && !endsLikeSentence) {
    const title = numbered[2];
    const startsUppercase = /^[A-Z]/.test(title);
    const wordCount = title.split(/\s+/).length;
    if (startsUppercase && wordCount <= 10) return { title: text, consumesNextLine: false };
  }

  if (ALL_CAPS_HEADING.test(text) && /[A-Z]{3,}/.test(text)) {
    return { title: text, consumesNextLine: false };
  }

  return null;
}

export class DocumentChunker {
  private readonly chunkSize: number;
  private readonly chunkOverlap: number;
  private readonly splitter: RecursiveCharacterTextSplitter; // only for a single over-long sentence

  constructor(options: ChunkerOptions = {}) {
    this.chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE;
    this.chunkOverlap = options.chunkOverlap ?? DEFAULT_CHUNK_OVERLAP;

    if (this.chunkOverlap >= this.chunkSize) {
      throw new Error("chunkOverlap must be smaller than chunkSize");
    }

    this.splitter = new RecursiveCharacterTextSplitter({
      chunkSize: this.chunkSize,
      chunkOverlap: this.chunkOverlap,
    });
  }

  // Step 1: split by headings. Sections with no body text are skipped.
  splitIntoSections(text: string): Section[] {
    const lines = text.split("\n");
    const sections: Section[] = [];
    let heading = DEFAULT_SECTION;
    let bodyLines: string[] = [];

    const closeSection = () => {
      const body = bodyLines.join("\n").trim();
      if (body !== "") sections.push({ heading, body });
      bodyLines = [];
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? "";
      const match = detectHeading(line, lines[i + 1]);

      if (match) {
        closeSection();
        heading = match.title;
        if (match.consumesNextLine) i++; // skip the "-----" underline
      } else {
        bodyLines.push(line);
      }
    }
    closeSection();

    return this.mergeTinySections(sections);
  }

  // A section with almost no text (like a title line at the top) makes a useless chunk.
  // We fold it into the NEXT section (or the previous one if it is the last), keeping its heading as text.
  private mergeTinySections(sections: Section[]): Section[] {
    const merged: Section[] = [];
    let carry = "";

    sections.forEach((section, index) => {
      const asText = section.heading === DEFAULT_SECTION ? section.body : `${section.heading}\n${section.body}`;
      const isLast = index === sections.length - 1;

      if (section.body.length < MIN_SECTION_CHARS && !isLast) {
        carry = carry ? `${carry}\n\n${asText}` : asText;
        return;
      }

      const previous = merged[merged.length - 1];
      const isTinyLast = isLast && section.body.length < MIN_SECTION_CHARS;

      if (isTinyLast && previous) {
        // Append everything still pending (earlier tiny sections + this one) so no text is lost.
        const pending = carry ? `${carry}\n\n${asText}` : asText;
        previous.body = `${previous.body}\n\n${pending}`;
      } else {
        const body = carry ? `${carry}\n\n${section.body}` : section.body;
        merged.push({ heading: section.heading, body });
      }
      carry = "";
    });

    return merged;
  }

  // Steps 2-4: sections -> chunks, each carrying the metadata needed for filtering and citations.
  async chunk(text: string, info: DocumentInfo): Promise<DocumentChunk[]> {
    const chunks: DocumentChunk[] = [];

    for (const section of this.splitIntoSections(text)) {
      const pieces = await this.splitSection(section.body);

      for (const piece of pieces) {
        const chunkText = piece.trim();
        if (chunkText === "") continue;

        const chunkIndex = chunks.length;
        chunks.push({
          id: `${info.documentId}::${chunkIndex}`,
          text: chunkText,
          // The document name and section help the embedding capture what the chunk is about.
          embeddingText: `${info.documentName} | ${section.heading}\n${chunkText}`,
          metadata: { ...info, section: section.heading, chunkIndex },
        });
      }
    }

    return chunks;
  }

  // Cuts ONE section into pieces of at most `chunkSize` characters, with sentence-aligned overlap.
  private async splitSection(body: string): Promise<string[]> {
    if (body.length <= this.chunkSize) return [body];

    const units = await this.toUnits(body);
    const pieces: string[] = [];
    let current: Unit[] = [];

    const lengthOf = (list: Unit[]) =>
      list.reduce((sum, unit, i) => sum + unit.text.length + (i > 0 ? unit.separator.length : 0), 0);

    for (const unit of units) {
      if (current.length > 0 && lengthOf(current) + unit.separator.length + unit.text.length > this.chunkSize) {
        pieces.push(joinUnits(current));
        current = this.overlapSeed(current);

        // If the overlap plus the new sentence is still too big, shrink the overlap.
        while (current.length > 0 && lengthOf(current) + unit.separator.length + unit.text.length > this.chunkSize) {
          current.shift();
        }
      }
      current.push(unit);
    }
    if (current.length > 0) pieces.push(joinUnits(current));

    return pieces;
  }

  // Splits text into sentences. A sentence longer than a whole chunk is cut by LangChain's splitter.
  private async toUnits(body: string): Promise<Unit[]> {
    const units: Unit[] = [];

    for (const [paragraphIndex, paragraph] of body.split(/\n{2,}/).entries()) {
      const sentences = paragraph.split(SENTENCE_BOUNDARY).map((s) => s.trim()).filter((s) => s !== "");

      for (const [sentenceIndex, sentence] of sentences.entries()) {
        const separator = units.length === 0 ? "" : sentenceIndex === 0 && paragraphIndex > 0 ? "\n\n" : " ";
        const parts = sentence.length > this.chunkSize ? await this.splitter.splitText(sentence) : [sentence];

        parts.forEach((part, partIndex) => {
          units.push({ text: part.trim(), separator: partIndex === 0 ? separator : " " });
        });
      }
    }

    return units;
  }

  // The last sentence(s) of a finished chunk, up to `chunkOverlap` characters, to start the next chunk with.
  private overlapSeed(finished: Unit[]): Unit[] {
    const seed: Unit[] = [];
    let length = 0;

    for (let i = finished.length - 1; i >= 0; i--) {
      const unit = finished[i];
      if (!unit) break;
      const added = unit.text.length + (seed.length > 0 ? unit.separator.length : 0);
      if (length + added > this.chunkOverlap) break;
      seed.unshift(unit);
      length += added;
    }

    if (seed.length > 0) return seed;

    // The last sentence alone is longer than the overlap: reuse its tail, starting at a word boundary.
    const last = finished[finished.length - 1]?.text ?? "";
    const tail = last.slice(-this.chunkOverlap);
    const firstSpace = tail.indexOf(" ");
    const wordAligned = firstSpace === -1 ? tail : tail.slice(firstSpace + 1);
    return wordAligned === "" ? [] : [{ text: wordAligned, separator: " " }];
  }
}

// One sentence (or a piece of a very long sentence) and the whitespace that came before it.
interface Unit {
  text: string;
  separator: string;
}

// After . ! or ? followed by whitespace and the start of a new sentence.
const SENTENCE_BOUNDARY = /(?<=[.!?])\s+(?=[A-Z0-9"'(])/;

function joinUnits(units: Unit[]): string {
  return units.map((unit, i) => (i === 0 ? unit.text : unit.separator + unit.text)).join("");
}
