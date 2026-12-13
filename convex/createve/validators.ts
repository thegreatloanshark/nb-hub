import { v } from "convex/values";
import { AUDIENCES, REQUEST_TYPES, ROLES, SOURCES, STAGES, STYLES } from "./lib/workflow";
import { ALL_PLATFORMS, POST_STATUSES } from "./lib/socials";
import { GRAPHIC_STATUSES, TEMPLATE_STATUSES } from "./lib/graphics";

// CreateVE's validators (kept from its own schema), shared by the hub schema and CreateVE's functions.
const union = <T extends string>(values: readonly T[]) => v.union(...values.map((x) => v.literal(x)));

export const vStage = union(STAGES);
export const vType = union(REQUEST_TYPES);
export const vStyle = union(STYLES);
export const vAudience = union(AUDIENCES);
export const vSource = union(SOURCES);
export const vRole = union(ROLES);
export const vPlatform = union(ALL_PLATFORMS);
export const vPostStatus = union(POST_STATUSES);
export const vGraphicStatus = union(GRAPHIC_STATUSES);
export const vTemplateStatus = union(TEMPLATE_STATUSES);
