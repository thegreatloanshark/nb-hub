"use client";

import { useEffect, useRef } from "react";
import type { Layout } from "@convex/createve/lib/layout";
import { FORMATS, sampleDesign, type FormatId } from "@/lib/create/presets";
import { render } from "@/lib/create/render";

/** A small preview of a template's layout with sample words and the drawn art. */
export function LayoutPreview({ layout, width = 220 }: { layout: Layout; width?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const f = FORMATS[layout.format as FormatId];
  useEffect(() => {
    const c = ref.current?.getContext("2d");
    if (!c) return;
    const logo = new Image();
    const draw = () => render(c, sampleDesign(layout.format as FormatId), { logo: logo.complete && logo.naturalWidth ? logo : null, art: null, photo: null, qr: null, font: "Arimo" }, layout);
    logo.onload = draw;
    logo.src = "/assets/nbl-logo-trim.png";
    draw();
  }, [layout]);
  return <canvas ref={ref} width={f.w} height={f.h} style={{ width, height: "auto", border: "1px solid var(--line, #e4e4e4)", borderRadius: 8 }} aria-label="Template preview" />;
}
