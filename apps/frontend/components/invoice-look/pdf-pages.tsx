'use client';

import { useEffect, useRef, useState } from 'react';
import { loadPdfJs } from '@/lib/pdfjs';

/**
 * The pages of a PDF drawn onto canvases with pdf.js. A frame with the blob
 * would be simpler, but iOS Safari shows only the first page there and no
 * scrolling. `onError` lets the caller fall back to a plain download.
 * Each page is as wide as the column and never taller than `maxHeight`, so
 * the first page fits the screen next to the form.
 */
export function PdfPages({ pdf, label, maxHeight, onError }: { pdf: Blob; label: string; maxHeight?: string; onError?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const box = host.current;
    if (!box) return;
    (async () => {
      const lib = await loadPdfJs();
      const doc = await lib.getDocument({ data: await pdf.arrayBuffer() }).promise;
      try {
        // Sharp on a retina screen, without drawing a poster for a big monitor.
        const scale = Math.min(2.5, Math.max(1.5, (window.devicePixelRatio || 1) * 1.25));
        const canvases: HTMLCanvasElement[] = [];
        for (let n = 1; n <= doc.numPages; n++) {
          const page = await doc.getPage(n);
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          const ctx = canvas.getContext('2d')!;
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport }).promise;
          if (cancelled) return;
          canvases.push(canvas);
        }
        // Swapped in at once: the old pages stay up while the new ones draw, so typing does not flicker.
        box.replaceChildren(
          ...canvases.map((canvas, i) => {
            canvas.className = 'mx-auto block h-auto w-auto max-w-full rounded-sm bg-white shadow-md ring-1 ring-border';
            if (maxHeight) canvas.style.maxHeight = maxHeight;
            canvas.setAttribute('role', 'img');
            canvas.setAttribute('aria-label', `${label} ${i + 1}/${canvases.length}`);
            return canvas;
          })
        );
        setPages(canvases.length);
      } finally {
        await doc.destroy();
      }
    })().catch(() => {
      if (!cancelled) onError?.();
    });
    return () => {
      cancelled = true;
    };
    // onError is a callback from the parent; a new one must not redraw the pages.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf, maxHeight, label]);

  return <div ref={host} className="space-y-3" data-pages={pages} />;
}
