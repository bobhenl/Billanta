/**
 * pdf.js, served from /public/pdfjs (`pnpm pdfjs:sync`) and loaded only when
 * a PDF is read or shown: the QR reader of received invoices and the live
 * preview of the invoice look, which draws pages onto canvases because iOS
 * Safari shows only the first page of a PDF in a frame.
 */
export interface PdfJs {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument(src: { data: ArrayBuffer }): {
    promise: Promise<{
      numPages: number;
      getPage(n: number): Promise<{
        getViewport(o: { scale: number }): { width: number; height: number };
        render(o: { canvasContext: CanvasRenderingContext2D; viewport: unknown }): { promise: Promise<void> };
      }>;
      destroy(): Promise<void>;
    }>;
  };
}

let pdfjs: Promise<PdfJs> | null = null;
export function loadPdfJs(): Promise<PdfJs> {
  pdfjs ??= (import(/* webpackIgnore: true */ '/pdfjs/pdf.min.mjs' as string) as Promise<PdfJs>).then((m) => {
    m.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
    return m;
  });
  pdfjs.catch(() => {
    pdfjs = null;
  });
  return pdfjs;
}
