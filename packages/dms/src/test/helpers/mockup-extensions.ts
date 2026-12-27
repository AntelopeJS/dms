import type { RegisteredPage } from "../../types";
import {
  type CompiledSpec,
  compileSpec,
  type Json,
  type JsonObject,
  mockupNameSchema,
  parseSpec,
} from "../../mockup";
import { liveBlock, livePages, registeredPage } from "./mockup-modules";

const DEMO = mockupNameSchema.parse("demo");

export function section(title: string): JsonObject {
  return { type: "Section", options: { title } };
}

export function extension(
  id: string,
  target: string,
  extra: JsonObject = {},
  tree: JsonObject[] = [section(id)],
): JsonObject {
  return { id, title: `${id} title`, extends: target, tree, ...extra };
}

export function specOf(pages: JsonObject[], modules: Json[] = []): JsonObject {
  return { version: 1, modules, pages };
}

export const MEMBERS = "settings.workspace.members";

/** The members page as a module registers it: a header, a table and a content block with two children. */
const MEMBERS_PAGE: RegisteredPage = registeredPage(
  MEMBERS,
  [
    liveBlock("header"),
    liveBlock("table"),
    liveBlock("content", [liveBlock("tasks"), liveBlock("notes")]),
  ],
  {
    title: "$page.settings.members.title",
    icon: "i-ph-users",
    description: "$page.settings.members.description",
  },
);

export function compiled(
  spec: JsonObject,
  pages: readonly RegisteredPage[] = [MEMBERS_PAGE],
): CompiledSpec {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec, { live: livePages(...pages) });
}
