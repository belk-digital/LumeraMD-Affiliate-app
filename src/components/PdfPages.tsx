"use client";

import { useEffect, useRef } from "react";

export type PdfState = "loading" | "ready" | "failed";

/**
 * Draws every page of a PDF, one under the other. Browsers' built-in PDF frames show nothing, or only
 * the first page, on many phones, so we draw the pages ourselves.
 */
export default function PdfPages({ src, onState }: { src: string; onState: (state: PdfState) => void }) {
  const holder = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = holder.current!;
    let stopped = false;
    let close: (() => void) | undefined;

    async function draw() {
      onState("loading");
      try {
        const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
        const task = pdfjs.getDocument({ url: src });
        close = () => void task.destroy();
        const pdf = await task.promise;
        for (let n = 1; n <= pdf.numPages && !stopped; n++) {
          const page = await pdf.getPage(n);
          // Sharp on high density screens, without making enormous canvases.
          const width = box.clientWidth * Math.min(window.devicePixelRatio || 1, 2);
          const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.className = "mb-3 block h-auto w-full rounded-md bg-white shadow-sm";
          canvas.setAttribute("role", "img");
          canvas.setAttribute("aria-label", `Page ${n} of ${pdf.numPages}`);
          await page.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;
          if (stopped) return;
          box.appendChild(canvas);
          // The first page is enough to start reading.
          if (n === 1) onState("ready");
        }
      } catch (err) {
        if (stopped) return;
        console.error("Could not show the document", err);
        onState("failed");
      }
    }

    draw();
    return () => {
      stopped = true;
      close?.();
      box.replaceChildren();
    };
  }, [src, onState]);

  return <div ref={holder} />;
}
