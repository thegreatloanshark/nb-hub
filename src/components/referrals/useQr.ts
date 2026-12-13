"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";

const OPTIONS = { errorCorrectionLevel: "M" as const, margin: 5, width: 1200, color: { dark: "#000000", light: "#FFFFFF" } };

/** The full referral link for a short path, optionally tied to one flyer. */
export function referralUrl(shortPath: string, flyer?: string) {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return `${origin}${shortPath}${flyer ? `?f=${flyer}` : ""}`;
}

export const qrPng = (url: string) => QRCode.toDataURL(url, { ...OPTIONS, type: "image/png" });
export const qrSvg = (url: string) => QRCode.toString(url, { ...OPTIONS, type: "svg" });

/** PNG data URL of the QR for a link (null while it is drawn). */
export function useQrPng(url: string | null) {
  const [png, setPng] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (!url) return;
    void qrPng(url).then((d) => live && setPng(d));
    return () => {
      live = false;
    };
  }, [url]);
  return url ? png : null;
}
