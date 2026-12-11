import type {
  DesignStructure,
  DesignUpdate,
  DesignUpdated,
  MutationOpts,
  OpResult,
} from "@antelopejs/interface-dms-builder";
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

/** What a mockup reads of the design: the design system its spec names, and whether its draft stands in front of it. */
export interface DesignReading extends DesignSystemSummary {
  draft: boolean;
}

/** The design systems the design routes read, write, create and move the platform flag of, over the current project. */
export interface DesignSystemOperations {
  /** The systems the project lists, `default` first, then by name. */
  list(): Promise<DesignSystemSummary[]>;
  /** What `mockup` reads, or undefined when no mockup has the name. */
  reading(mockup: string): Promise<DesignReading | undefined>;
  /** The design of `system`'s folder, as design_get answers it. */
  read(system: DesignSystemName): Promise<OpResult<DesignStructure>>;
  /** design_update over `system`'s folder. */
  write(
    system: DesignSystemName,
    update: DesignUpdate,
    opts?: MutationOpts,
  ): Promise<OpResult<DesignUpdated>>;
  /** A system named `wanted`, a design system name, or the next free name, blank or copied from the listed system `from`. */
  create(
    wanted: string,
    from?: DesignSystemName,
  ): Promise<OpResult<DesignSystemSummary>>;
  /** Makes the listed system `system` the platform system. */
  setPlatform(system: DesignSystemName): Promise<void>;
}

/** The builder's engine, loaded when first needed so a start that never reads a design never loads its compiler; refused, like every builder operation, where the builder is not enabled. */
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
  async reading(mockup) {
    const { mockupDesignRead } = await engine();
    const read = mockupDesignRead(mockup);
    if (!read) return undefined;
    const found = (await listed()).find(({ name }) => name === read.system);
    return {
      name: read.system,
      platform: found?.platform ?? false,
      draft: read.draft,
    };
  },
  async read(system) {
    const { getDesign, designEdits, designSystemDirectory } = await engine();
    return getDesign(designSystemDirectory(system), { edits: designEdits() });
  },
  async write(system, update, opts) {
    const {
      DEFAULT_DESIGN_SYSTEM,
      designSystemDirectory,
      unsupported,
      updateDesign,
    } = await engine();
    if (update.migrateThemeLayer && system !== DEFAULT_DESIGN_SYSTEM) {
      return unsupported(
        "only design/ moves the theme layer: update the default system",
      );
    }
    return updateDesign(
      designSystemDirectory(system),
      system === DEFAULT_DESIGN_SYSTEM
        ? "design/"
        : `design system "${system}"`,
      update,
      opts,
    );
  },
  async create(wanted, from) {
    const { createDesignSystem, designSystemNameSchema } = await engine();
    const created = createDesignSystem(
      designSystemNameSchema.parse(wanted),
      from,
    );
    if (!created.ok) return created;
    const { name } = created.data;
    const found = (await listed()).find((system) => system.name === name);
    return { ...created, data: { name, platform: found?.platform ?? false } };
  },
  async setPlatform(system) {
    const { setPlatformDesignSystem } = await engine();
    setPlatformDesignSystem(system);
  },
};
