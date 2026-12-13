/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as catalog_data from "../catalog/data.js";
import type * as catalog_lib from "../catalog/lib.js";
import type * as catalog_sync from "../catalog/sync.js";
import type * as catalog_tables from "../catalog/tables.js";
import type * as createve_asana from "../createve/asana.js";
import type * as createve_asanaAuth from "../createve/asanaAuth.js";
import type * as createve_chat from "../createve/chat.js";
import type * as createve_create from "../createve/create.js";
import type * as createve_emails from "../createve/emails.js";
import type * as createve_graphics from "../createve/graphics.js";
import type * as createve_lib_access from "../createve/lib/access.js";
import type * as createve_lib_asana from "../createve/lib/asana.js";
import type * as createve_lib_asanaApi from "../createve/lib/asanaApi.js";
import type * as createve_lib_brand from "../createve/lib/brand.js";
import type * as createve_lib_cloudflare from "../createve/lib/cloudflare.js";
import type * as createve_lib_createAi from "../createve/lib/createAi.js";
import type * as createve_lib_createChat from "../createve/lib/createChat.js";
import type * as createve_lib_functions from "../createve/lib/functions.js";
import type * as createve_lib_graphics from "../createve/lib/graphics.js";
import type * as createve_lib_imagePrompt from "../createve/lib/imagePrompt.js";
import type * as createve_lib_layout from "../createve/lib/layout.js";
import type * as createve_lib_notify from "../createve/lib/notify.js";
import type * as createve_lib_requesterApi from "../createve/lib/requesterApi.js";
import type * as createve_lib_routing from "../createve/lib/routing.js";
import type * as createve_lib_socials from "../createve/lib/socials.js";
import type * as createve_lib_workflow from "../createve/lib/workflow.js";
import type * as createve_people from "../createve/people.js";
import type * as createve_requester from "../createve/requester.js";
import type * as createve_requests from "../createve/requests.js";
import type * as createve_socials from "../createve/socials.js";
import type * as createve_tables from "../createve/tables.js";
import type * as createve_tasksheet from "../createve/tasksheet.js";
import type * as createve_templates from "../createve/templates.js";
import type * as createve_validators from "../createve/validators.js";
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
import type * as referrals_directory from "../referrals/directory.js";
import type * as referrals_geo from "../referrals/geo.js";
import type * as referrals_lib from "../referrals/lib.js";
import type * as referrals_portal from "../referrals/portal.js";
import type * as referrals_public from "../referrals/public.js";
import type * as referrals_sheet from "../referrals/sheet.js";
import type * as referrals_tables from "../referrals/tables.js";
import type * as wallkit from "../wallkit.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "catalog/data": typeof catalog_data;
  "catalog/lib": typeof catalog_lib;
  "catalog/sync": typeof catalog_sync;
  "catalog/tables": typeof catalog_tables;
  "createve/asana": typeof createve_asana;
  "createve/asanaAuth": typeof createve_asanaAuth;
  "createve/chat": typeof createve_chat;
  "createve/create": typeof createve_create;
  "createve/emails": typeof createve_emails;
  "createve/graphics": typeof createve_graphics;
  "createve/lib/access": typeof createve_lib_access;
  "createve/lib/asana": typeof createve_lib_asana;
  "createve/lib/asanaApi": typeof createve_lib_asanaApi;
  "createve/lib/brand": typeof createve_lib_brand;
  "createve/lib/cloudflare": typeof createve_lib_cloudflare;
  "createve/lib/createAi": typeof createve_lib_createAi;
  "createve/lib/createChat": typeof createve_lib_createChat;
  "createve/lib/functions": typeof createve_lib_functions;
  "createve/lib/graphics": typeof createve_lib_graphics;
  "createve/lib/imagePrompt": typeof createve_lib_imagePrompt;
  "createve/lib/layout": typeof createve_lib_layout;
  "createve/lib/notify": typeof createve_lib_notify;
  "createve/lib/requesterApi": typeof createve_lib_requesterApi;
  "createve/lib/routing": typeof createve_lib_routing;
  "createve/lib/socials": typeof createve_lib_socials;
  "createve/lib/workflow": typeof createve_lib_workflow;
  "createve/people": typeof createve_people;
  "createve/requester": typeof createve_requester;
  "createve/requests": typeof createve_requests;
  "createve/socials": typeof createve_socials;
  "createve/tables": typeof createve_tables;
  "createve/tasksheet": typeof createve_tasksheet;
  "createve/templates": typeof createve_templates;
  "createve/validators": typeof createve_validators;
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
  "referrals/directory": typeof referrals_directory;
  "referrals/geo": typeof referrals_geo;
  "referrals/lib": typeof referrals_lib;
  "referrals/portal": typeof referrals_portal;
  "referrals/public": typeof referrals_public;
  "referrals/sheet": typeof referrals_sheet;
  "referrals/tables": typeof referrals_tables;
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
