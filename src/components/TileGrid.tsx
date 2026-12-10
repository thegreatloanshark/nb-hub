"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { gridColumns, type HubModule } from "@/lib/modules";

const MIN_TILE = 260;
const GAP = 16;

/** The hub's even, centered tile grid: at most 3 per row, short last row centered. */
export function TileGrid({ modules }: { modules: HubModule[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(3);
  useEffect(() => {
    const el = ref.current?.parentElement;
    if (!el) return;
    const measure = () => setFit(Math.max(1, Math.floor((el.clientWidth + GAP) / (MIN_TILE + GAP))));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cols = gridColumns(modules.length, fit);
  return (
    <div ref={ref} className="hub-grid" style={{ ["--cols" as string]: cols }}>
      {modules.map((m) =>
        m.soon ? (
          <div key={m.id} className="hub-tile soon" aria-disabled="true">
            <TileBody m={m} />
            <span className="hub-tile-go">Coming soon</span>
          </div>
        ) : (
          <Link
            key={m.id}
            href={m.href}
            className="hub-tile"
            onClick={() => {
              const w = window as unknown as { dataLayer?: unknown[] };
              (w.dataLayer = w.dataLayer || []).push({ event: "hub_app_open", app_id: m.id });
            }}
          >
            <TileBody m={m} />
            <span className="hub-tile-go" aria-hidden="true">
              Open →
            </span>
          </Link>
        ),
      )}
    </div>
  );
}

function TileBody({ m }: { m: HubModule }) {
  return (
    <>
      <span className="hub-tile-icon">
        <Icon name={m.icon} />
      </span>
      <span className="hub-tile-body">
        <span className="hub-tile-name">{m.name}</span>
        <span className="hub-tile-line">{m.tagline}</span>
      </span>
    </>
  );
}
