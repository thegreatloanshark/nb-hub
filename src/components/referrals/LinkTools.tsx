"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import { device, saveFile } from "@/lib/referrals";
import { qrSvg, referralUrl, useQrPng } from "./useQr";

/** The VH's unique referral link and QR, with copy and download. */
export function LinkTools({ shortPath, compact }: { shortPath: string; compact?: boolean }) {
  const track = useMutation(api.referrals.portal.track);
  const url = referralUrl(shortPath);
  const png = useQrPng(url);
  const [note, setNote] = useState("");
  const copy = async () => {
    void track({ event: "link_copy", device: device() }).catch(() => {});
    await navigator.clipboard.writeText(url);
    setNote("Referral link copied.");
  };
  const downloadQr = async () => {
    void track({ event: "qr_download", device: device() }).catch(() => {});
    const svg = await qrSvg(url);
    const href = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    saveFile(href, "NoBroker-Loans-Referral-QR.svg");
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };
  return (
    <div className={compact ? "" : "rf-split"}>
      <div>
        <div className="rf-link-box">
          <input readOnly value={url} aria-label="Your referral link" onFocus={(e) => e.target.select()} />
          <button onClick={copy}>Copy referral link</button>
        </div>
        <p className="small muted">New referrals are automatically associated with your approved VH Code.</p>
        {note && <p className="small success">{note}</p>}
      </div>
      {!compact && (
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {png ? <img className="rf-qr" src={png} alt="Your referral QR code" /> : <div className="rf-qr" />}
          <div className="rf-actions">
            <button className="secondary" onClick={downloadQr}>
              Download QR
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
