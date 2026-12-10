// Writes convex/_generated/api.d.ts from the files in convex/, the same way `npx convex dev` does,
// so the app type-checks before a Convex deployment is connected. `npx convex dev` overwrites it.
import { readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../convex/", import.meta.url));
const skip = new Set(["_generated", "schema.ts", "auth.config.ts", "tsconfig.json"]);
const mods = [];
(function walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (skip.has(name) || name.startsWith(".")) continue;
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|js)$/.test(name) && !/\.(test|d)\.ts$/.test(name)) mods.push(relative(root, p).replace(/\.(ts|js)$/, ""));
  }
})(root);
const ident = (m) => m.replace(/[/-]/g, "_");
const key = (m) => (/^[A-Za-z_$][\w$]*$/.test(m) ? m : JSON.stringify(m));
const out = `/* eslint-disable */
/**
 * Generated \`api\` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run \`npx convex dev\`.
 * @module
 */

${mods.map((m) => `import type * as ${ident(m)} from "../${m}.js";`).join("\n")}

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
${mods.map((m) => `  ${key(m)}: typeof ${ident(m)};`).join("\n")}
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
`;
writeFileSync(join(root, "_generated/api.d.ts"), out);
console.log(`api.d.ts: ${mods.length} modules`);
