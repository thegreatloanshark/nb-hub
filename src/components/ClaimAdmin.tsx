"use client";

import { useUser } from "@clerk/nextjs";
import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import { errorMessage } from "@/lib/format";

/** First set-up: the hub admin named in HUB_ADMIN_EMAILS adds themselves. */
export function ClaimAdmin({ email }: { email: string }) {
  const { user } = useUser();
  const claim = useMutation(api.people.claimAdmin);
  const [name, setName] = useState(user?.fullName ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <main className="page narrow">
      <form
        className="card"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await claim({ name });
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1>Set up NB Hub</h1>
        <p>
          <strong>{email}</strong> is listed as a hub admin. Confirm your name to become the first admin. You can then add
          everyone else under People and access.
        </p>
        <label className="field">
          <span>Your name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        {error && <p className="error">{error}</p>}
        <button disabled={busy}>{busy ? "Setting up…" : "Become hub admin"}</button>
      </form>
    </main>
  );
}
