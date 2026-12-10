"use client";

import { useMutation } from "convex/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@convex/_generated/api";
import { useRefMe } from "@/components/referrals/RefContext";
import { qrPng, referralUrl } from "@/components/referrals/useQr";
import { LinkTools } from "@/components/referrals/LinkTools";
import { device, loadModule, saveFile } from "@/lib/referrals";

// Creative Studio: the old app's deterministic canvas flyers (public/referrals/creative-templates.js).
// Each download is registered as its own flyer and its QR carries ?f=<id>.

const CTAS = ["Refer Now", "Share Your Referral", "Start Referring", "Refer & Earn", "Scan to Refer"];
const STYLES: [string, string][] = [
  ["reward-medallion", "Reward medallion"],
  ["bold-curves", "Bold contrast"],
  ["bonus-burst", "Bonus burst"],
  ["torn-banner", "Torn banner"],
  ["abstract-reward", "Abstract reward"],
  ["geometric", "Bold geometric"],
  ["identity", "Personalized card"],
  ["qr", "QR centerpiece"],
  ["split", "Split-screen"],
  ["minimal", "Minimal red-and-white"],
];
const INK = "#181818";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Templates = any;
const getImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

export default function StudioPage() {
  const me = useRefMe();
  const profile = me.profile!;
  const isTeam = me.role === "team";
  const registerFlyer = useMutation(api.referrals.portal.registerFlyer);
  const track = useMutation(api.referrals.portal.track);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [tpl, setTpl] = useState<Templates | null>(null);
  const [logo, setLogo] = useState<HTMLImageElement | null>(null);
  const [qr, setQr] = useState<HTMLImageElement | null>(null);
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [style, setStyle] = useState("reward-medallion");
  const [headline, setHeadline] = useState(0);
  const [callout, setCallout] = useState(4);
  const [cta, setCta] = useState(0);
  const [designation, setDesignation] = useState(isTeam ? "Team" : "Vertical Head");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void loadModule("/referrals/creative-templates.js").then((m) => {
      setTpl(m);
      setCallout(m.DEFAULT_CALLOUT_INDEX);
    });
    void getImage("/assets/nbl-logo.png").then(setLogo, () => setLogo(null));
  }, []);
  useEffect(() => {
    void qrPng(referralUrl(profile.shortPath)).then(getImage).then(setQr);
  }, [profile.shortPath]);

  const draw = useCallback(
    (qrImage: HTMLImageElement | null) => {
      const el = canvas.current;
      if (!el || !tpl) return;
      const c = el.getContext("2d")!;
      const text = (t: string, x: number, y: number, size = 40, color = INK, weight = 700, maxWidth = 950, align: CanvasTextAlign = "left") => {
        c.fillStyle = color;
        c.textAlign = align;
        c.font = `${weight} ${size}px Arimo, Arial, sans-serif`;
        c.fillText(String(t), x, y, maxWidth);
      };
      const rounded = (x: number, y: number, w: number, h: number, r: number, color: string) => {
        c.fillStyle = color;
        c.beginPath();
        c.roundRect(x, y, w, h, r);
        c.fill();
      };
      const qrCode = (x: number, y: number, size = 350) => {
        rounded(x - 10, y - 10, size + 20, size + 20, 5, "#FFF");
        if (qrImage) {
          c.save();
          c.imageSmoothingEnabled = false;
          c.drawImage(qrImage, x, y, size, size);
          c.restore();
        } else {
          c.strokeStyle = "#ddd";
          c.strokeRect(x, y, size, size);
        }
      };
      const logoBlock = () => {
        rounded(40, 30, 380, 120, 12, "#fff");
        if (logo) {
          const crop = logo.naturalWidth === 796 && logo.naturalHeight === 314 ? [105, 55, 598, 185] : [0, 0, logo.naturalWidth, logo.naturalHeight];
          const [sx, sy, sw, sh] = crop;
          const scale = Math.min(330 / sw, 94 / sh);
          c.drawImage(logo, sx, sy, sw, sh, 62, 43 + (94 - sh * scale) / 2, sw * scale, sh * scale);
        } else text("NoBroker Loans", 63, 98, 42, INK, 800);
      };
      tpl.renderCreative(style, {
        c,
        hero: tpl.HEADLINES[headline],
        callout: tpl.CALLOUTS[callout],
        cta: CTAS[cta],
        name: isTeam ? tpl.TEAM_FLYER_NAME : profile.name,
        designation: isTeam ? tpl.TEAM_DESIGNATION : designation,
        contactLine: isTeam ? tpl.TEAM_CONTACT_LINE : tpl.CONTACT_LINE,
        phone: isTeam ? profile.mobile : "",
        photo: tpl.isPhotoFree(style) ? null : photo,
        qrCode,
        logoBlock,
      });
    },
    [tpl, logo, style, headline, callout, cta, designation, photo, isTeam, profile],
  );
  useEffect(() => draw(qr), [draw, qr]);

  const onPhoto = async (file?: File) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8_000_000) {
      setNote("Use a JPG, PNG or WebP below 8 MB.");
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      setPhoto(await getImage(url));
      setNote(file.type === "image/png" ? "Photo loaded. For clean cut-outs, use a transparent PNG." : "Photo loaded with circular cropping. For background removal, upload a transparent PNG.");
    } catch {
      setNote("Unable to load image. Please choose another image.");
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const shuffle = () => {
    if (!tpl) return;
    const pick = (n: number) => Math.floor(Math.random() * n);
    setStyle(STYLES[pick(STYLES.length)][0]);
    setHeadline(pick(tpl.HEADLINES.length));
    setCallout(pick(tpl.CALLOUTS.length));
    setCta(pick(CTAS.length));
  };

  const download = async () => {
    if (!logo) {
      setNote("The official brand logo has not loaded. Please refresh and try again.");
      return;
    }
    setBusy(true);
    let fid: string | null = null;
    try {
      fid = (await registerFlyer({ style, headline, callout, cta, designation: isTeam ? "Team" : designation, device: device() })).id;
      draw(await getImage(await qrPng(referralUrl(profile.shortPath, fid))));
    } catch {
      fid = null;
      void track({ event: "flyer_download", device: device() }).catch(() => {});
    }
    try {
      saveFile(canvas.current!.toDataURL("image/png"), `NoBroker-Loans-Referral-${profile.name.replace(/[^a-z0-9]/gi, "-")}${fid ? "-" + fid : ""}.png`);
    } finally {
      draw(qr);
      setBusy(false);
    }
  };

  const photoFree = tpl ? tpl.isPhotoFree(style) : true;
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Creative Studio</h1>
          <p className="muted">Customize, preview and share your personalized referral creative.</p>
        </div>
      </div>
      <div className="rf-studio">
        <section className="card">
          <div className="rf-controls">
            <label>
              Creative direction
              <select value={style} onChange={(e) => setStyle(e.target.value)}>
                {STYLES.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Designation
              <select value={designation} disabled={isTeam} onChange={(e) => setDesignation(e.target.value)}>
                {(isTeam ? ["Team"] : ["Vertical Head", "Zonal Head", "Regional Head"]).map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            {!photoFree && (
              <label>
                Photograph (optional)
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => onPhoto(e.target.files?.[0])} />
                {photo && (
                  <button className="secondary" type="button" onClick={() => (setPhoto(null), setNote("Image removed."))}>
                    Remove image
                  </button>
                )}
              </label>
            )}
            <label>
              Hero headline
              <select value={headline} onChange={(e) => setHeadline(+e.target.value)}>
                {(tpl?.HEADLINES ?? []).map((t: string, i: number) => (
                  <option key={t} value={i}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Supporting callout
              <select value={callout} onChange={(e) => setCallout(+e.target.value)}>
                {(tpl?.CALLOUTS ?? []).map((t: string, i: number) => (
                  <option key={t} value={i}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              CTA
              <select value={cta} onChange={(e) => setCta(+e.target.value)}>
                {CTAS.map((t, i) => (
                  <option key={t} value={i}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="rf-locked">
            <b>Referral description (locked).</b> {tpl ? `${tpl.DESCRIPTION} ${isTeam ? tpl.TEAM_CONTACT_LINE : tpl.CONTACT_LINE}` : ""}
            <br />
            ₹5,000 reward, description and footer terms are fixed. QR attribution is automatic.
          </p>
          <div className="rf-actions">
            <button className="secondary" onClick={shuffle}>
              Mix &amp; match
            </button>
            <button onClick={download} disabled={busy || !tpl}>
              Download PNG
            </button>
          </div>
          {note && <p className="small muted">{note}</p>}
          <h3>Link and QR</h3>
          <LinkTools shortPath={profile.shortPath} />
        </section>
        <section className="card">
          <canvas ref={canvas} width={1200} height={1500} aria-label="Flyer preview" />
        </section>
      </div>
    </main>
  );
}
