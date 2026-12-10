"use client";

import { useAction, useMutation, useQuery } from "convex/react";
import { useCallback } from "react";
import type { FunctionArgs, FunctionReference, FunctionReturnType } from "convex/server";

// Who is calling now comes from the Clerk sign-in, which Convex reads from the session token.
// These hooks are kept from the interim builds (when they added the picked email) so pages need no change.

/** useQuery for staff functions. */
export function useStaffQuery<F extends FunctionReference<"query">>(fn: F, args?: FunctionArgs<F> | "skip"): FunctionReturnType<F> | undefined {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return useQuery(fn as any, args === "skip" ? "skip" : (args ?? {}));
}

/** useMutation for staff functions. */
export function useStaffMutation<F extends FunctionReference<"mutation">>(fn: F) {
  const mutate = useMutation(fn);
  return useCallback((args?: FunctionArgs<F>) => mutate((args ?? {}) as FunctionArgs<F>) as Promise<FunctionReturnType<F>>, [mutate]);
}

/** useAction for staff actions. */
export function useStaffAction<F extends FunctionReference<"action">>(fn: F) {
  const run = useAction(fn);
  return useCallback((args?: FunctionArgs<F>) => run((args ?? {}) as FunctionArgs<F>) as Promise<FunctionReturnType<F>>, [run]);
}
