"use client";

import { useQuery } from "convex/react";
import { createContext, useContext } from "react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@convex/_generated/api";

export type RefMe = Extract<NonNullable<FunctionReturnType<typeof api.referrals.portal.me>>, { access: true }>;
export const RefMeContext = createContext<RefMe | null>(null);

/** The signed-in person's Referrals access (set by the module layout). */
export function useRefMe(): RefMe {
  const me = useContext(RefMeContext);
  if (!me) throw new Error("useRefMe outside the Referrals layout");
  return me;
}

export function useDashboard() {
  return useQuery(api.referrals.portal.dashboard, {});
}
