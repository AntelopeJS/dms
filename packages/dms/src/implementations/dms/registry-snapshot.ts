import { registrationOwners } from "@antelopejs/interface-dms/internal/registration-owner";
import { resolveCategoryInfo } from "@antelopejs/interface-dms/page/internal/category-resolution";
import {
  pageExtensionOwnerOf,
  pageExtensions,
  pageMetadataByFullId,
} from "@antelopejs/interface-dms/page/internal/registry";
import type {
  CategoryInfo,
  PageInfo,
} from "@antelopejs/interface-dms/page/types";
import { pagesBySlug } from "../../utils";
import { categoriesByFullId, moduleRegistry } from "./page/state";
import { listTenantAccessGates } from "./tenant-access";

/** A category or a page the menu is built from. */
export interface RegisteredEntry {
  /** The entry's full id, such as `settings.workspace.billing`. */
  fullId: string;
  /** As registered, an i18n key included. */
  title: string;
  icon?: string;
  description?: string;
  /** The full id of the category the entry is filed under. */
  category?: string;
  /** The `module` option the entry declares. */
  module?: string;
  /** The entry's `order` in its category's menu; none sorts as 0. */
  order?: number;
  hidden: boolean;
  /** The id of the AntelopeJS module that registered the entry; none when it was registered outside any. */
  owner?: string;
  /** The keys of the blocks a page declares; empty for a category. */
  blocks: string[];
}

/** What the DMS runtime holds now of what modules register, as plain data. */
export interface RegistrySnapshot {
  /** The roots `RegisterModule` registered, by their id. */
  modules: Array<{
    id: string;
    title: string;
    icon?: string;
    description?: string;
    owner?: string;
  }>;
  categories: RegisteredEntry[];
  pages: RegisteredEntry[];
  /** The `RegisterPageExtension`s, each with the page it extends. */
  extensions: Array<{ name: string; target: string; owner?: string }>;
  /** The `RegisterTenantAccessGate`s. */
  tenantGates: Array<{ id: string; owner?: string }>;
}

function entryOf(info: CategoryInfo | PageInfo): RegisteredEntry {
  const parent = resolveCategoryInfo(info.category);
  const blocks = pageMetadataByFullId.get(info.fullId)?.components ?? {};
  return {
    fullId: info.fullId,
    title: info.displayName,
    hidden: info.hidden === true,
    blocks: Object.keys(blocks),
    ...(info.icon !== undefined && { icon: info.icon }),
    ...(info.order !== undefined && { order: info.order }),
    ...(info.description !== undefined && { description: info.description }),
    ...(parent !== undefined && { category: parent.fullId }),
    ...(info.module !== undefined && { module: info.module }),
    ...(registrationOwners.ownerOf(info) !== undefined && {
      owner: registrationOwners.ownerOf(info),
    }),
  };
}

/**
 * What the registries the real menu is built from hold now: the module roots,
 * categories and pages, the page extensions and the tenant access gates, each
 * with the module that registered it.
 */
export function readRegistrySnapshot(): RegistrySnapshot {
  return {
    modules: Object.values(moduleRegistry).map((info) => ({
      id: info.id,
      title: info.title,
      ...(info.icon && { icon: info.icon }),
      ...(info.description && { description: info.description }),
      ...(registrationOwners.ownerOf(info) !== undefined && {
        owner: registrationOwners.ownerOf(info),
      }),
    })),
    categories: Object.values(categoriesByFullId).map(entryOf),
    pages: Object.values(pagesBySlug).map(entryOf),
    extensions: [...pageExtensions.values()].flatMap((infos) =>
      infos.map((info) => ({
        name: info.extensionName,
        target: info.targetFullId,
        ...(pageExtensionOwnerOf(info) !== undefined && {
          owner: pageExtensionOwnerOf(info),
        }),
      })),
    ),
    tenantGates: listTenantAccessGates().map((gate) => ({
      id: gate.id,
      ...(registrationOwners.ownerOf(gate) !== undefined && {
        owner: registrationOwners.ownerOf(gate),
      }),
    })),
  };
}
