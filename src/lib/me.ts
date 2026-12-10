"use client";

import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Doc } from "@convex/_generated/dataModel";
import { MODULES, type HubModule } from "@/lib/modules";

export type Me = {
  email: string | null;
  person: Doc<"people"> | null;
  isStaff: boolean;
  canClaimAdmin: boolean;
};

export function useMe(): Me | undefined {
  return useQuery(api.people.me, {}) as Me | undefined;
}

/** The modules this person can open, in hub order. */
export function modulesFor(me: Me | undefined): HubModule[] {
  if (!me) return [];
  const p = me.person;
  return MODULES.filter((m) => (m.everyone && me.isStaff) || (p && (p.admin || p.apps.includes(m.id))));
}

export function canOpenModule(me: Me | undefined, m: HubModule): boolean {
  return modulesFor(me).some((x) => x.id === m.id);
}
