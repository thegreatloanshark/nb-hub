"use client";

import { useMutation } from "convex/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import type { Doc } from "@convex/_generated/dataModel";
import { TEAMS, TEAM_LABEL, type Team } from "@convex/lib/roles";
import { GRAPHIC_KINDS, WALL_KINDS, WALL_KIND_LABEL, defaultTeamFor, isBankingKind, type WallKind } from "@convex/lib/wallkit";
import { endOfDayIST, errorMessage, startOfDayIST, toDateInput } from "@/lib/format";
import { useMe } from "@/lib/me";
import { WallCard } from "./WallCard";

/** Post a new Wall Kit update, or edit a draft / sent-back one. */
export function WallForm({ existing }: { existing?: Doc<"wallUpdates"> }) {
  const me = useMe();
  const router = useRouter();
  const create = useMutation(api.wallkit.create);
  const edit = useMutation(api.wallkit.edit);
  const [kind, setKind] = useState<WallKind>(existing?.kind ?? "rate_change");
  const [team, setTeam] = useState<Team>(existing?.team ?? defaultTeamFor(me?.person?.role ?? ""));
  const [title, setTitle] = useState(existing?.title ?? "");
  const [body, setBody] = useState(existing?.body ?? "");
  const [bank, setBank] = useState(existing?.bank ?? "");
  const [oldValue, setOldValue] = useState(existing?.oldValue ?? "");
  const [newValue, setNewValue] = useState(existing?.newValue ?? "");
  const [from, setFrom] = useState(toDateInput(existing?.effectiveFrom));
  const [until, setUntil] = useState(toDateInput(existing?.expiresAt));
  const [link, setLink] = useState(existing?.link ?? "");
  const [pinned, setPinned] = useState(existing?.pinned ?? false);
  const [personName, setPersonName] = useState(existing?.personName ?? "");
  const [metric, setMetric] = useState(existing?.metric ?? "");
  const [value, setValue] = useState(existing?.value?.toString() ?? "");
  const [rank, setRank] = useState(existing?.rank?.toString() ?? "");
  const [period, setPeriod] = useState(existing?.period ?? "");
  const [wantsGraphic, setWantsGraphic] = useState(existing?.wantsGraphic ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const banking = isBankingKind(kind);
  const approver = Boolean(me?.person?.isApprover);
  const num = (s: string) => (s.trim() === "" ? undefined : Number(s));

  const fields = {
    kind,
    team,
    title,
    body,
    bank: banking ? bank : undefined,
    oldValue: kind === "rate_change" ? oldValue : undefined,
    newValue: kind === "rate_change" ? newValue : undefined,
    effectiveFrom: banking ? startOfDayIST(from) : undefined,
    expiresAt: endOfDayIST(until),
    pinned,
    link,
    personName: banking ? undefined : personName,
    metric: banking ? undefined : metric,
    value: banking ? undefined : num(value),
    rank: kind === "ranking" ? num(rank) : undefined,
    period: banking ? undefined : period,
    wantsGraphic,
  };

  async function save(submit: boolean) {
    setBusy(true);
    setError(null);
    try {
      if (fields.value !== undefined && Number.isNaN(fields.value)) throw new Error("The value must be a number.");
      if (fields.rank !== undefined && Number.isNaN(fields.rank)) throw new Error("The rank must be a number.");
      if (existing) await edit({ id: existing._id, ...fields, submit });
      else await create({ ...fields, submit });
      router.push(submit && approver ? "/wallkit" : "/wallkit/mine");
    } catch (err) {
      setError(err instanceof Error && !/Convex/.test(err.message) ? err.message : errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="split">
      <form
        className="card form"
        onSubmit={(e) => {
          e.preventDefault();
          void save(true);
        }}
      >
        <div className="grid2">
          <label className="field">
            <span>Type</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as WallKind)}>
              <optgroup label="Banking updates">
                {WALL_KINDS.filter(isBankingKind).map((k) => (
                  <option key={k} value={k}>
                    {WALL_KIND_LABEL[k]}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Team wins">
                {WALL_KINDS.filter((k) => !isBankingKind(k)).map((k) => (
                  <option key={k} value={k}>
                    {WALL_KIND_LABEL[k]}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          <label className="field">
            <span>Team</span>
            <select value={team} onChange={(e) => setTeam(e.target.value as Team)}>
              {TEAMS.map((t) => (
                <option key={t} value={t}>
                  {TEAM_LABEL[t]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {banking && (
          <label className="field">
            <span>Bank or lender{kind === "rate_change" || kind === "new_bank" ? "" : " (optional)"}</span>
            <input value={bank} onChange={(e) => setBank(e.target.value)} placeholder="e.g. HDFC Bank" />
          </label>
        )}

        <label className="field">
          <span>Headline</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} required placeholder={banking ? "Home loan ROI revised" : "Top CRM closer of November"} />
        </label>

        {kind === "rate_change" && (
          <div className="grid2">
            <label className="field">
              <span>Old rate</span>
              <input value={oldValue} onChange={(e) => setOldValue(e.target.value)} placeholder="8.50%" />
            </label>
            <label className="field">
              <span>New rate</span>
              <input value={newValue} onChange={(e) => setNewValue(e.target.value)} placeholder="8.35%" />
            </label>
          </div>
        )}

        {!banking && (
          <div className="grid2">
            <label className="field">
              <span>Person or team</span>
              <input value={personName} onChange={(e) => setPersonName(e.target.value)} />
            </label>
            {kind === "ranking" && (
              <label className="field">
                <span>Rank</span>
                <input inputMode="numeric" value={rank} onChange={(e) => setRank(e.target.value)} placeholder="1" />
              </label>
            )}
            <label className="field">
              <span>Metric (optional)</span>
              <input value={metric} onChange={(e) => setMetric(e.target.value)} placeholder="Disbursals" />
            </label>
            <label className="field">
              <span>Value (optional)</span>
              <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
            </label>
            <label className="field">
              <span>Period (optional)</span>
              <input value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="Nov 2026" />
            </label>
          </div>
        )}

        <label className="field">
          <span>Details</span>
          <textarea rows={5} value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} />
        </label>

        <div className="grid2">
          {banking && (
            <label className="field">
              <span>Effective from (optional)</span>
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
          )}
          <label className="field">
            <span>Show until (optional)</span>
            <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
          </label>
        </div>

        <label className="field">
          <span>Link to the circular, sheet or Drive file (optional)</span>
          <input type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" />
        </label>

        <label className="check">
          <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
          Urgent: pin to the top of the wall
        </label>
        <label className="check">
          <input type="checkbox" checked={wantsGraphic} onChange={(e) => setWantsGraphic(e.target.checked)} />
          Ask Branding for a graphic when it goes live (CreateVE)
          {GRAPHIC_KINDS.includes(kind) && !wantsGraphic && <span className="hint"> Suggested for this type</span>}
        </label>

        {error && <p className="error">{error}</p>}
        <div className="row">
          <button disabled={busy}>{approver ? "Post live" : "Send for approval"}</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => void save(false)}>
            Save draft
          </button>
        </div>
        {!approver && <p className="small muted">Suraj or Adityaman approves each update before it shows on the wall.</p>}
      </form>
      <aside>
        <p className="small muted">Preview</p>
        <WallCard
          u={{
            _id: "preview",
            ...fields,
            title: title || "Headline",
            body,
            link: link || undefined,
            bank: fields.bank || undefined,
            oldValue: fields.oldValue || undefined,
            newValue: fields.newValue || undefined,
            personName: fields.personName || undefined,
            metric: fields.metric || undefined,
            period: fields.period || undefined,
            value: fields.value !== undefined && !Number.isNaN(fields.value) ? fields.value : undefined,
            rank: fields.rank !== undefined && !Number.isNaN(fields.rank) ? fields.rank : undefined,
          }}
        />
      </aside>
    </div>
  );
}
