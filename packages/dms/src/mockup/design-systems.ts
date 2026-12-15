import type { FileChange, OpResult } from "@antelopejs/interface-dms-builder";
import { BUILDER_DISABLED_MESSAGE, isBuilderEnabled } from "../config";
import type { DesignSystemName } from "../implementations/dms-builder/engine";

/** A design system the project lists, and whether the live dashboard is built from it. */
export interface DesignSystemSummary {
  name: DesignSystemName;
  platform: boolean;
}

/** A design system the project lists, whether the live dashboard is built from it, and its newest version number. */
export interface DesignSystemEntry {
  name: string;
  platform: boolean;
  seq: number;
}

/** The design systems the design routes list, resolve, create and move the platform flag of, over the current project. */
export interface DesignSystemOperations {
  /** The systems the project lists, `default` first, then by name. */
  list(): Promise<DesignSystemSummary[]>;
  /** The system `mockup` uses, the platform's without a mockup, or undefined when no mockup has the name. */
  resolve(mockup?: string): Promise<DesignSystemSummary | undefined>;
  /** A system named `wanted`, or the next free name, blank or copied from the listed system `from`. */
  create(
    wanted: DesignSystemName,
    from?: DesignSystemName,
  ): Promise<OpResult<DesignSystemSummary>>;
  /** Makes the listed system `system` the platform system. */
  setPlatform(system: DesignSystemName): Promise<void>;
  /** The mockups whose spec names the system, by name. */
  users(system: DesignSystemName): Promise<string[]>;
  /** Removes the folder of the listed system `system`, its logos and fonts included, and answers a change per file. */
  remove(system: DesignSystemName): Promise<FileChange[]>;
}

async function engine() {
  if (!isBuilderEnabled(true)) throw new Error(BUILDER_DISABLED_MESSAGE);
  return import("../implementations/dms-builder/engine");
}

async function listed(): Promise<DesignSystemSummary[]> {
  const { listDesignSystems } = await engine();
  return listDesignSystems().map(({ name, platform }) => ({ name, platform }));
}

/** The design systems of the current project, read at each call. */
export const BUILDER_SYSTEMS: DesignSystemOperations = {
  list: listed,
  async resolve(mockup) {
    const { resolveDesignSystem } = await engine();
    const system = resolveDesignSystem(mockup);
    return system && { name: system.name, platform: system.platform };
  },
  async create(wanted, from) {
    const { createDesignSystem } = await engine();
    const created = createDesignSystem(wanted, from);
    if (!created.ok) return created;
    const { name } = created.data;
    const found = (await listed()).find((system) => system.name === name);
    return { ...created, data: { name, platform: found?.platform ?? false } };
  },
  async setPlatform(system) {
    const { setPlatformDesignSystem } = await engine();
    setPlatformDesignSystem(system);
  },
  async users(system) {
    const { designSystemUsers } = await engine();
    return designSystemUsers(system);
  },
  async remove(system) {
    const { deleteDesignSystem } = await engine();
    return deleteDesignSystem(system);
  },
};
