import type {
  BlockNode,
  ConfigObject,
  ConfigValue,
  TableViewSettings,
} from "@antelopejs/interface-dms-builder";
import type { configureBlock } from "./ops";
import type { Check } from "./table-view-checks";

type Config = NonNullable<BlockNode["config"]>;
type Patch = Parameters<typeof configureBlock>[1];

export function isRecord(value: ConfigValue): value is ConfigObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The options a display holds now: none when the table does not offer it. */
export function optionsOf(display: ConfigValue | undefined): Config {
  return display !== undefined && isRecord(display) ? display : {};
}

/** The options that name a display the table offers, each with the setting that replaces it. */
const DISPLAY_REFERENCES = [
  { option: "defaultDisplay", replacedBy: "defaultDisplay" },
  { option: "views", replacedBy: "views" },
  { option: "mobileDisplay" },
] as const satisfies readonly {
  option: string;
  replacedBy?: keyof TableViewSettings;
}[];

/** Refuses to remove `display` while an option that may name it is code the builder cannot read. */
function refuseCodeReferences(
  check: Check,
  display: string,
  locked: ReadonlySet<string>,
  settings: TableViewSettings,
): void {
  for (const reference of DISPLAY_REFERENCES) {
    const isReplaced =
      "replacedBy" in reference && settings[reference.replacedBy] !== undefined;
    if (locked.has(reference.option) && !isReplaced) {
      check.refuse(
        `/${display}`,
        `the table's ${reference.option} option is written in code, which may name the ${display} display: edit it in code first`,
      );
    }
  }
}

/** The views without the displays the table stops offering; none when no view opens on one. */
function viewsWithout(
  check: Check,
  views: ConfigValue | undefined,
  removed: readonly string[],
): Config | undefined {
  const { items, ...rest } = optionsOf(views);
  if (!Array.isArray(items)) {
    return undefined;
  }
  let isChanged = false;
  const kept = items.map((view) => {
    const { display, ...others } = optionsOf(view);
    const gone = removed.find((id) => id === display);
    if (gone === undefined) {
      return view;
    }
    isChanged = true;
    check.warnings.push({
      code: "setting_dropped",
      message: `the table no longer offers the ${gone} display, so the view ${JSON.stringify(others.id)} no longer opens on it`,
    });
    return others;
  });
  return isChanged ? { ...rest, items: kept } : undefined;
}

/**
 * What the settings take off the views and the display of phones: the displays the table offers
 * now and stops offering, which its registration refuses there.
 */
export function removedDisplaysPatch(
  check: Check,
  current: Config,
  locked: ReadonlySet<string>,
  settings: TableViewSettings,
  removed: readonly string[],
): Patch {
  for (const display of removed) {
    refuseCodeReferences(check, display, locked, settings);
  }
  const patch: Patch = {};
  const phoneDisplay = removed.find((id) => id === current.mobileDisplay);
  if (phoneDisplay !== undefined) {
    check.warnings.push({
      code: "setting_dropped",
      message: `the table no longer offers the ${phoneDisplay} display, so phones no longer open on it`,
    });
    patch.mobileDisplay = undefined;
  }
  const views =
    settings.views === undefined
      ? viewsWithout(check, current.views, removed)
      : undefined;
  if (views) {
    patch.views = views;
  }
  return patch;
}
