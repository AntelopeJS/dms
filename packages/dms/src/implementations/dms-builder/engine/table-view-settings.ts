import type {
  BlockNode,
  BlockPath,
  ConfigureTableViewOpts,
  ConfigValue,
  FileChange,
  FooterSummarySetting,
  GroupedSetting,
  OpResult,
  OpWarning,
  TableDisplayId,
  TableViewSettings,
  ValidationIssue,
  ViewSetting,
  ViewsSetting,
} from "@antelopejs/interface-dms-builder";
import { changesPerFile } from "./changes-per-file";
import { isLiteralObject } from "./guards";
import { configureBlock, invalidConfig, unsupported } from "./ops";
import { configureField } from "./resource-ops-delete";
import { isString } from "./scalar-guards";
import { Check, type Column, columnOf } from "./table-view-checks";
import { optionsOf, removedDisplaysPatch } from "./table-view-removed-displays";
import { buildPageStructure } from "./page-structure";
import { mountSummaryRoute } from "./resource-summary-route";
import { buildResourceStructure } from "./resource-structure";

const TABLE_VIEW = "TableView";
const TABLE: TableDisplayId = "table";
const CARDS: TableDisplayId = "cards";

type Config = NonNullable<BlockNode["config"]>;
type Patch = Parameters<typeof configureBlock>[1];

/** The entries of `fields` that are set: an option left out is not written as `undefined`. */
function present(fields: Config): Config {
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  );
}

function findTableViews(blocks: BlockNode[]): BlockNode[] {
  return blocks.flatMap((block) => [
    ...(block.type === TABLE_VIEW ? [block] : []),
    ...findTableViews(block.children ?? []),
  ]);
}

/** The ids of the displays listed in a `displays` option. */
function listedIds(displays: Config[]): string[] {
  return displays.flatMap((entry) => (isString(entry.id) ? [entry.id] : []));
}

function viewOption(view: ViewSetting): Config {
  return present({
    id: view.id,
    label: view.label,
    icon: view.icon || undefined,
    count: view.count,
    filters: view.filters?.length
      ? view.filters.map((filter) =>
          present({
            accessorKey: filter.column,
            value: Array.isArray(filter.value)
              ? filter.value.join(",")
              : filter.value,
            mode: filter.mode ?? "is",
          }),
        )
      : undefined,
    search: view.search || undefined,
    sort: view.sort?.length
      ? view.sort.map((sort) =>
          present({ field: sort.column, desc: sort.desc }),
        )
      : undefined,
    columns: view.columns || undefined,
    display: view.display || undefined,
    density: view.density || undefined,
  });
}

function viewsOption(check: Check, views: ViewsSetting, offered: Set<string>) {
  const ids = new Set<string>();
  views.items.forEach((view, index) => {
    check.view(view, index, offered);
    if (ids.has(view.id)) {
      check.refuse(
        `/views/items/${index}/id`,
        `the view id "${view.id}" is taken`,
      );
    }
    ids.add(view.id);
  });
  if (views.defaultView !== undefined && !ids.has(views.defaultView)) {
    check.refuse(
      "/views/defaultView",
      `defaultView "${views.defaultView}" is not one of the views`,
    );
  }
  const { items, ...rest } = views;
  return { items: items.map(viewOption), ...rest };
}

function summaryOption(entry: FooterSummarySetting): Config {
  return present({
    label: entry.label,
    op: entry.op,
    field: entry.field && entry.op === "sum" ? entry.field : undefined,
    where: entry.where
      ? { field: entry.where.column, [entry.where.op]: entry.where.value }
      : undefined,
  });
}

interface OfferedDisplays {
  displays: Config[] | undefined;
  offered: Set<string>;
}

interface SettingsPlan {
  patch: Patch;
  issues: ValidationIssue[];
  warnings: OpWarning[];
  flags: Check["flags"];
  summary: boolean;
}

/**
 * The options the settings write over what the table holds, each with the setting that writes it
 * and the setting that removes it with `null`. Written in code, such an option cannot be merged,
 * so writing it would drop what the code holds.
 */
const MERGED_OPTIONS = [
  { option: "kanban", pointer: "/kanban", removedBy: "kanban" },
  { option: "grouped", pointer: "/grouped", removedBy: "grouped" },
  { option: "card", pointer: "/cards/fields" },
  { option: "displays", pointer: "/cards" },
  { option: "footer", pointer: "/footer", removedBy: "footer" },
] as const satisfies readonly {
  option: string;
  pointer: string;
  removedBy?: keyof TableViewSettings;
}[];

/** Refuses a patch that writes over an option the page sets in code, unless the settings remove it. */
function refuseCodeOptions(
  check: Check,
  patch: Patch,
  locked: ReadonlySet<string>,
  settings: TableViewSettings,
): void {
  for (const entry of MERGED_OPTIONS) {
    const { option, pointer } = entry;
    const removed = "removedBy" in entry && settings[entry.removedBy] === null;
    if (Object.hasOwn(patch, option) && locked.has(option) && !removed) {
      check.refuse(
        pointer,
        `the table's ${option} option is written in code, which the builder cannot merge into: edit it in code`,
      );
    }
  }
}

/** The displays the settings remove with `null`. */
function removedBy(settings: TableViewSettings): Set<ConfigValue> {
  return new Set(
    (["cards", "kanban", "grouped"] as const).filter(
      (id) => settings[id] === null,
    ),
  );
}

/** The `displays` option once the settings are written: none when only the table would be left. */
function displaysAfter(
  listed: Config[] | undefined,
  settings: TableViewSettings,
): Config[] | undefined {
  const removed = removedBy(settings);
  const base =
    settings.cards && !listed?.some((entry) => entry.id === CARDS)
      ? [...(listed ?? [{ id: TABLE }]), { id: CARDS }]
      : listed;
  if (!base?.some((entry) => removed.has(entry.id))) {
    return base;
  }
  const kept = base.filter((entry) => !removed.has(entry.id));
  return kept.every((entry) => entry.id === TABLE) ? undefined : kept;
}

/** The entries of the `displays` option the table holds, when the builder reads it. */
function listedDisplays(current: Config): Config[] | undefined {
  return Array.isArray(current.displays)
    ? current.displays.filter(isLiteralObject)
    : undefined;
}

/** The displays the table offers once the settings are written, in the switcher's order. */
function offeredAfter(
  current: Config,
  locked: ReadonlySet<string>,
  settings: TableViewSettings,
): OfferedDisplays {
  const displays = displaysAfter(listedDisplays(current), settings);
  const kanban =
    settings.kanban === undefined
      ? Boolean(current.kanban) || locked.has("kanban")
      : settings.kanban;
  const grouped =
    settings.grouped === undefined
      ? Boolean(current.grouped) || locked.has("grouped")
      : settings.grouped;
  const offered = new Set<string>(displays ? listedIds(displays) : [TABLE]);
  if (locked.has("displays")) {
    offered.add(CARDS);
  }
  if (kanban) {
    offered.add("kanban");
  }
  if (grouped) {
    offered.add("grouped");
  }
  return { displays, offered };
}

/** A display's current options with `written` laid over them: an option the settings leave out keeps its value. */
function laidOver(current: ConfigValue | undefined, written: Config): Config {
  return { ...optionsOf(current), ...present(written) };
}

/**
 * The grouped display's options once `setting` is written. Its `by` and `order` describe the
 * grouped column: `by` is not kept when the column changes, and an `order` the setting leaves
 * out goes when the column changes or the rows group by day or week. An `order` the setting
 * gives is checked and written, and `null` removes it.
 */
function groupedOption(
  check: Check,
  current: ConfigValue | undefined,
  setting: GroupedSetting,
): Config {
  const { groupBy, by, collapsible, count, order } = setting;
  const kept = optionsOf(current);
  const sameColumn = kept.groupByField === groupBy;
  const { by: _previousBy, ...keptWithoutBy } = kept;
  const grouped = laidOver(sameColumn ? kept : keptWithoutBy, {
    groupByField: groupBy,
    by,
    collapsible,
    count,
  });
  const groupedBy = isString(grouped.by) ? grouped.by : undefined;
  check.grouped(groupBy, groupedBy, grouped.count === true);
  if (order !== undefined) {
    const { order: _replaced, ...unordered } = grouped;
    if (order === null) {
      return unordered;
    }
    check.groupOrder(groupBy, groupedBy, order);
    return { ...unordered, order };
  }
  const ordersTheSameValues = sameColumn && (groupedBy ?? "value") === "value";
  if (grouped.order === undefined || ordersTheSameValues) {
    return grouped;
  }
  const { order: _dropped, ...unordered } = grouped;
  check.warnings.push({
    code: "setting_dropped",
    message: `the grouped order lists values of the column it grouped on, so it no longer applies to ${groupBy}${groupedBy && groupedBy !== "value" ? ` by ${groupedBy}` : ""}`,
  });
  return unordered;
}

function displayPatch(
  check: Check,
  current: Config,
  locked: ReadonlySet<string>,
  settings: TableViewSettings,
): Patch {
  const patch: Patch = {};
  if (settings.kanban !== undefined) {
    if (settings.kanban) {
      check.kanban(settings.kanban.groupBy);
      patch.kanban = laidOver(current.kanban, {
        groupByField: settings.kanban.groupBy,
        draggable: settings.kanban.draggable,
      });
    } else {
      patch.kanban = undefined;
    }
  }
  if (settings.grouped !== undefined) {
    patch.grouped = settings.grouped
      ? groupedOption(check, current.grouped, settings.grouped)
      : undefined;
  }
  if (settings.cards?.fields) {
    check.cardFields(settings.cards.fields);
    const card: Config = isLiteralObject(current.card)
      ? { ...current.card }
      : {};
    card.fields = settings.cards.fields;
    patch.card = card;
  }
  const { displays, offered } = offeredAfter(current, locked, settings);
  const removed = [...offeredAfter(current, locked, {}).offered].filter(
    (id) => !offered.has(id),
  );
  const isListChanged = displays?.length !== listedDisplays(current)?.length;
  if (settings.cards !== undefined || isListChanged) {
    patch.displays = displays;
  }
  return Object.assign(
    patch,
    defaultDisplayPatch(check, current, settings, offered),
    removedDisplaysPatch(check, current, locked, settings, removed),
  );
}

function defaultDisplayPatch(
  check: Check,
  current: Config,
  settings: TableViewSettings,
  offered: ReadonlySet<string>,
) {
  const { defaultDisplay } = settings;
  if (defaultDisplay === null) {
    return { defaultDisplay: undefined };
  }
  if (defaultDisplay !== undefined) {
    if (!offered.has(defaultDisplay)) {
      check.refuse(
        "/defaultDisplay",
        `the table does not offer the ${defaultDisplay} display; it offers ${[...offered].join(", ")}`,
      );
    }
    return { defaultDisplay };
  }
  const kept = current.defaultDisplay;
  if (isString(kept) && !offered.has(kept)) {
    check.warnings.push({
      code: "setting_dropped",
      message: `the ${kept} display is no longer offered, so it is no longer the default`,
    });
    return { defaultDisplay: undefined };
  }
  return {};
}

function footerPatch(
  check: Check,
  current: Config,
  settings: TableViewSettings,
) {
  if (settings.footer === undefined) {
    return {};
  }
  if (settings.footer === null) {
    return { footer: undefined };
  }
  const summary = settings.footer.summary;
  if (summary === undefined) {
    return {};
  }
  summary.forEach((entry, index) =>
    check.summary(entry, `/footer/summary/${index}`),
  );
  const { summary: _previous, ...kept } = isLiteralObject(current.footer)
    ? current.footer
    : {};
  const footer: Config =
    summary.length > 0
      ? { ...kept, summary: summary.map(summaryOption) }
      : kept;
  return { footer: Object.keys(footer).length > 0 ? footer : undefined };
}

/** What the settings write to the block's options, or why they are refused. */
function planSettings(
  columns: ReadonlyMap<string, Column>,
  current: Config,
  locked: ReadonlySet<string>,
  settings: TableViewSettings,
): SettingsPlan {
  const check = new Check(columns);
  const patch = displayPatch(check, current, locked, settings);
  if (settings.views !== undefined) {
    const offered = offeredAfter(current, locked, settings).offered;
    patch.views =
      settings.views === null
        ? undefined
        : viewsOption(check, settings.views, offered);
  }
  Object.assign(patch, footerPatch(check, current, settings));
  refuseCodeOptions(check, patch, locked, settings);
  return {
    patch,
    issues: check.issues,
    warnings: check.warnings,
    flags: check.flags,
    summary: (settings.footer?.summary?.length ?? 0) > 0,
  };
}

function targetBlock(
  ref: string,
  opts: ConfigureTableViewOpts | undefined,
): BlockNode | OpResult<never> {
  const structure = buildPageStructure(ref);
  if (!structure.ok) {
    return structure;
  }
  const tables = findTableViews(structure.data.blocks);
  const named = opts?.block
    ? tables.filter((block) => block.name === opts.block)
    : tables;
  if (named.length !== 1) {
    return invalidConfig<never>(
      named.length === 0
        ? `${ref} holds no TableView${opts?.block ? ` named "${opts.block}"` : ""}`
        : `${ref} holds ${named.length} TableViews: name one with \`block\` (${named.map((block) => block.name).join(", ")})`,
    );
  }
  return named[0];
}

/** Marks the columns the settings filter or sort on, which the builder wrote the controller to allow. */
function markFlags(
  controller: string,
  flags: Check["flags"],
): OpResult<undefined> | undefined {
  const changes: FileChange[] = [];
  for (const flag of ["filterable", "sortable"] as const) {
    for (const name of flags[flag]) {
      const marked = configureField(`${controller}#${name}`, {
        [flag]: true,
      });
      if (!marked.ok) {
        return marked;
      }
      changes.push(...marked.changes);
    }
  }
  return changes.length > 0
    ? { ok: true, data: undefined, changes }
    : undefined;
}

/** The controller's edits the settings call for: the flags they use, and the summary route a figure reads. */
function prepareController(
  controller: string,
  planned: ReturnType<typeof planSettings>,
): OpResult<undefined> {
  const flagged = markFlags(controller, planned.flags);
  if (flagged && !flagged.ok) {
    return flagged;
  }
  const mounted = planned.summary ? mountSummaryRoute(controller) : undefined;
  if (mounted && !mounted.ok) {
    return mounted;
  }
  return {
    ok: true,
    data: undefined,
    changes: [...(flagged?.changes ?? []), ...(mounted?.changes ?? [])],
  };
}

/**
 * Sets displays, views and footer figures on a page's TableView, after checking each choice
 * against the table's columns. The block is rewritten by `configureBlock`, so the page is
 * typechecked before anything is written; a footer figure first mounts the controller's summary
 * route, and that stays when the block's own rewrite is then refused.
 */
export function configureTableView(
  ref: string,
  settings: TableViewSettings,
  opts?: ConfigureTableViewOpts,
): OpResult<{ path: BlockPath }> {
  const block = targetBlock(ref, opts);
  if ("ok" in block) {
    return block;
  }
  if (!block.editable || !block.controller) {
    return unsupported<{ path: BlockPath }>(
      `the TableView ${block.name} is not editable or reads no known resource`,
    );
  }
  const resource = buildResourceStructure(block.controller);
  if (!resource.ok) {
    return resource;
  }
  const columns = new Map(
    resource.data.fields.map((field) => [field.name, columnOf(field)]),
  );
  const planned = planSettings(
    columns,
    block.config ?? {},
    new Set(Object.keys(block.lockedOptions ?? {})),
    settings,
  );
  if (planned.issues.length > 0) {
    return {
      ok: false,
      error: { code: "invalid_config", issues: planned.issues },
    };
  }
  const prepared = prepareController(block.controller, planned);
  if (!prepared.ok) {
    return prepared;
  }
  const written =
    Object.keys(planned.patch).length === 0
      ? { ok: true as const, data: undefined, changes: [] }
      : configureBlock(block.path, planned.patch, {
          expectedVersion: opts?.expectedVersion,
        });
  if (!written.ok) {
    return written;
  }
  const warnings = [...planned.warnings, ...(written.warnings ?? [])];
  const result: OpResult<{ path: BlockPath }> = {
    ok: true,
    data: { path: block.path },
    changes: changesPerFile([...prepared.changes, ...written.changes]),
  };
  if (warnings.length > 0) {
    result.warnings = warnings;
  }
  return result;
}
