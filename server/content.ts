import convertHeic from "heic-convert";
import { fileTypeFromBuffer } from "file-type";
import mammoth from "mammoth";
import { PDFDocument } from "pdf-lib";
import sharp, { type Sharp } from "sharp";

sharp.concurrency(1);
const MAX_PIXELS = 100_000_000;
/** Enough to recognize a document without paying to read a whole book. */
const PDF_PAGES = 5;
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const TEXT: Record<string, string> = { txt: "text/plain", md: "text/markdown", csv: "text/csv", json: "application/json" };
const KEPT = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif", "image/avif", "application/pdf", "video/mp4", "video/quicktime", "video/webm", DOCX]);

/** What the file really is, going by its bytes rather than its name. null: not something we keep. */
export async function identify(bytes: Uint8Array, name: string): Promise<string | null> {
  const found = await fileTypeFromBuffer(bytes);
  if (found) return KEPT.has(found.mime) ? found.mime : null;
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (!(ext in TEXT)) return null;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return TEXT[ext]!;
  } catch {
    return null;
  }
}

const isHeic = (type: string) => type === "image/heic" || type === "image/heif";

async function picture(bytes: Uint8Array, type: string): Promise<Sharp> {
  const readable = isHeic(type) ? new Uint8Array(await convertHeic({ buffer: bytes, format: "JPEG", quality: 0.9 })) : bytes;
  // rotate() applies the camera's orientation. Re-encoding leaves location and other metadata behind.
  return sharp(readable, { limitInputPixels: MAX_PIXELS }).rotate().flatten({ background: "#fff" });
}

/** For the grid. Phone formats browsers can't show get a larger one, which stands in for the original. */
export async function thumbnail(bytes: Uint8Array, type: string): Promise<Uint8Array | null> {
  if (!type.startsWith("image/")) return null;
  const side = isHeic(type) ? 1600 : 640;
  return (await picture(bytes, type)).resize(side, side, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
}

export interface Content {
  text: string;
  attachment?: { type: "image/jpeg" | "application/pdf"; base64: string };
  pages?: { shown: number; total: number };
}

/** What Claude gets to see of a stored file. */
export async function readForAi(bytes: Uint8Array, type: string): Promise<Content> {
  if (type.startsWith("image/")) {
    const jpeg = await (await picture(bytes, type)).resize(1400, 1400, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer();
    return { text: "", attachment: { type: "image/jpeg", base64: jpeg.toString("base64") } };
  }
  if (type === "application/pdf") {
    try {
      const pdf = await PDFDocument.load(bytes);
      const total = pdf.getPageCount();
      const first = await PDFDocument.create();
      for (const page of await first.copyPages(pdf, [...Array(Math.min(total, PDF_PAGES)).keys()])) first.addPage(page);
      const part = await first.save();
      if (part.length < 20_000_000)
        return { text: "", attachment: { type: "application/pdf", base64: Buffer.from(part).toString("base64") }, pages: { shown: Math.min(total, PDF_PAGES), total } };
    } catch { /* locked or damaged: its name is all there is to go by */ }
    return { text: "" };
  }
  if (type === DOCX) {
    const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    return { text: value.slice(0, 20_000) };
  }
  if (type.startsWith("text/") || type === "application/json") return { text: new TextDecoder().decode(bytes).slice(0, 20_000) };
  return { text: "" };
}
