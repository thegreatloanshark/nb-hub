/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as crons from "../crons.js";
import type * as emails from "../emails.js";
import type * as feed from "../feed.js";
import type * as gmail from "../gmail.js";
import type * as http from "../http.js";
import type * as lib_access from "../lib/access.js";
import type * as lib_events from "../lib/events.js";
import type * as lib_nb360 from "../lib/nb360.js";
import type * as lib_nb360Access from "../lib/nb360Access.js";
import type * as lib_outbox from "../lib/outbox.js";
import type * as lib_roles from "../lib/roles.js";
import type * as lib_wallkit from "../lib/wallkit.js";
import type * as milestones from "../milestones.js";
import type * as nb360 from "../nb360.js";
import type * as notifications from "../notifications.js";
import type * as people from "../people.js";
import type * as wallkit from "../wallkit.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  crons: typeof crons;
  emails: typeof emails;
  feed: typeof feed;
  gmail: typeof gmail;
  http: typeof http;
  "lib/access": typeof lib_access;
  "lib/events": typeof lib_events;
  "lib/nb360": typeof lib_nb360;
  "lib/nb360Access": typeof lib_nb360Access;
  "lib/outbox": typeof lib_outbox;
  "lib/roles": typeof lib_roles;
  "lib/wallkit": typeof lib_wallkit;
  milestones: typeof milestones;
  nb360: typeof nb360;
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
