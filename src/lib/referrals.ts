"use client";

// Browser helpers for NB Referrals. The flyer artwork, India map and usage timeline are the old
// app's plain JS modules, served from /referrals/*.js and loaded at run time.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadModule<T = any>(path: string): Promise<T> {
  return (await import(/* webpackIgnore: true */ path)) as T;
}

export const device = () =>
  typeof navigator !== "undefined" && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? "mobile" : "desktop";

export const STAGE_TITLE: Record<string, string> = {
  lead_created: "Lead Created",
  onboarded: "Lead Onboarded",
  business_started: "Business Started",
  already_in_system: "Existing Partner",
};

export const rupeesExact = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export function saveFile(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function csv(rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    let s = String(v ?? "");
    if (/^[=+\-@]/.test(s)) s = "'" + s; // no spreadsheet formulas
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\n");
}

export function downloadCsv(name: string, rows: (string | number | null | undefined)[][]) {
  const url = URL.createObjectURL(new Blob([csv(rows)], { type: "text/csv;charset=utf-8" }));
  saveFile(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
