/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as lib_access from "../lib/access.js";
import type * as lib_events from "../lib/events.js";
import type * as lib_roles from "../lib/roles.js";
import type * as lib_wallkit from "../lib/wallkit.js";
import type * as notifications from "../notifications.js";
import type * as people from "../people.js";
import type * as wallkit from "../wallkit.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "lib/access": typeof lib_access;
  "lib/events": typeof lib_events;
  "lib/roles": typeof lib_roles;
  "lib/wallkit": typeof lib_wallkit;
  notifications: typeof notifications;
  people: typeof people;
  wallkit: typeof wallkit;
}>;

export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
