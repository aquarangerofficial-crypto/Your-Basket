export const MAX_BYTES = 32 * 1024 * 1024;
const TYPES: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", heic: "image/heic", heif: "image/heif", avif: "image/avif",
  pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", txt: "text/plain", md: "text/markdown", csv: "text/csv", json: "application/json",
};
export const ACCEPT = `image/*,video/mp4,video/quicktime,video/webm,${Object.keys(TYPES).map((e) => `.${e}`).join(",")}`;
/** Judged by name alone, for going through whole folders. The server looks inside. */
export const canKeep = (name: string) => !name.startsWith(".") && (name.split(".").pop()?.toLowerCase() ?? "") in TYPES;

/** Types a browser can put in an <img>. iPhone's HEIC isn't one everywhere. */
export const isShowable = (type: string | null) => !!type?.startsWith("image/") && !/hei[cf]$/.test(type);

/** A picture of a PDF's first page, for the grid. */
export async function pdfThumb(file: Blob): Promise<Blob | null> {
  try {
    const [pdfjs, { default: PdfWorker }] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?worker")]);
    pdfjs.GlobalWorkerOptions.workerPort ??= new PdfWorker();
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    const page = await pdf.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 640 / Math.max(base.width, base.height) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    return await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.85));
  } catch {
    return null;
  }
}
