import { GetMetadata } from "@antelopejs/interface-core";
import {
  type Class,
  type DecoratorTarget,
  MakeMethodAndPropertyDecorator,
} from "@antelopejs/interface-core/decorators";
import {
  Access,
  AccessMode,
  DataAPIMeta,
  type FieldData,
  Filter,
  GetEffectiveMode,
  Listable,
} from "@antelopejs/interface-data-api/metadata";
import {
  getModifiedFields,
  LocalizationModifier,
} from "@antelopejs/interface-database-decorators";
import type { Component, ComponentBuilder } from "../../component";
import { isString } from "../../utils/internal/type-check";
import { decoratedClass } from "../../utils/internal/decorated-class";
import { buildTableConfig, decorateColumn } from "./internal/meta-helpers";
import { filterArchiveField } from "./internal/archive-filter";
import { DataType, serializeType } from "../data-types";
import { installTableViewMeta } from "../data-types/internal/table-view-meta-slot";
import type {
  FieldGroup,
  FormBuilder,
  FormField,
  FormFieldOrGroup,
} from "../form-types";
import {
  FormMode,
  type ReadonlyBehavior,
  ReadonlyBehaviorType,
} from "../types";
import type { TableViewGuards } from "../types/guards";
import type {
  TableViewFooterSummary,
  TableViewOptions,
  TableViewOptionsSerialized,
  TableViewRowActionOptions,
} from "./options";
import { brandClass } from "../../utils/internal/brand";
import type { ColumnGroupConfig, ColumnOptions } from "./column-options";

export type * from "./column-options";

const FORM_MODE_BY_VIEW_MODE: Record<"view" | "edit" | "new", FormMode> = {
  view: FormMode.view,
  edit: FormMode.edit,
  new: FormMode.new,
};

const ACCESS_ACTION_BY_FORM_MODE: ReadonlyMap<FormMode, string> = new Map([
  [FormMode.new, "new"],
  [FormMode.edit, "edit"],
  [FormMode.view, "get"],
]);

/** Insertion-ordered set of weakly held objects; `live` drops the collected ones. */
class WeakRefList<T extends object> {
  private readonly refs = new Set<WeakRef<T>>();

  public add(value: T): void {
    if (this.live().includes(value)) return;
    this.refs.add(new WeakRef(value));
  }

  public live(): T[] {
    const values: T[] = [];
    for (const ref of this.refs) {
      const value = ref.deref();
      if (value) values.push(value);
      else this.refs.delete(ref);
    }
    return values;
  }
}

/**
 * Whether a TableView built over a controller writes through its data routes
 * (`write`: at least one of add, duplicate, edit, delete, archive or restore
 * is enabled) or only reads them (`read`).
 */
export type TableViewAccess = "read" | "write";

/** A data type of the same class whose options can change on their own. */
function copyDataType(type: DataType): DataType {
  const copy: unknown = Object.create(Reflect.getPrototypeOf(type));
  if (!(copy instanceof DataType)) {
    throw new TypeError("A copied data type must stay a DataType");
  }
  return Object.assign(copy, type, {
    options: type.options && { ...type.options },
  });
}

const FOOTER_SUMMARY_ID = /^\d+$/;

const WRITE_ACTION_IDS = new Set([
  "add",
  "edit",
  "delete",
  "archive",
  "restore",
]);

/**
 * What the decorators and the table views of a data controller declared. Read
 * it with `GetMetadata(controller, TableViewMeta)`.
 */
export class TableViewMeta {
  public static key = Symbol();

  static {
    installTableViewMeta(TableViewMeta);
  }

  constructor(public readonly target: DecoratorTarget) {}

  /**
   * The options of the table view that writes over the controller, or of the
   * last one built while none writes.
   */
  public options: TableViewOptions<any> = {};
  /** What each `@Column` declared, by field name. */
  public readonly columns: Record<string, ColumnOptions> = {};
  /** What each `@ColumnGroup` declared, by group id. */
  public readonly groups: Record<string, ColumnGroupConfig> = {};
  /** The field `@ArchiveField` marks; absent when no field carries it. */
  public archiveField?: string;
  /**
   * Row rules the data routes enforce on every write: those of the writing
   * TableView over the controller (archive-mode defaults included), unless
   * set explicitly with `setControllerRowActionRules`.
   */
  public controllerRowActionRules?: TableViewRowActionOptions<any>;
  /**
   * The guards the write routes run: those of the first table view over the
   * controller that declares some, unless set with `setControllerGuards`.
   */
  public controllerGuards?: TableViewGuards<any>;
  /**
   * Whether the view, list and select actions still answer while a tenant
   * access gate denies the tenant. One table view asking for it turns it on for
   * the whole controller.
   */
  public bypassTenantAccessGate = false;
  private readonly componentBuilderRefs = new WeakRefList<
    ComponentBuilder<TableViewOptionsSerialized>
  >();
  private readonly readOnlyBuilders = new WeakSet<
    ComponentBuilder<TableViewOptionsSerialized>
  >();
  private readonly resourceFormRefs = new WeakRefList<FormBuilder>();

  /**
   * A controller derived from this one (`DataController(Table, {},
   * Controller("/b", Parent))`) starts with its columns, groups, options and
   * archive field. The TableViews and forms built over the parent stay the
   * parent's: the derived controller serves its own.
   */
  public inherit(parent: TableViewMeta): void {
    for (const [key, column] of Object.entries(parent.columns)) {
      this.columns[key] = { ...column, type: copyDataType(column.type) };
    }
    Object.assign(this.groups, parent.groups);
    this.options = { ...parent.options };
    this.archiveField = parent.archiveField;
  }

  /**
   * Every live TableView built on this controller, in build order. Several
   * pages may mount their own TableView over the same data routes, only one
   * of which writes (see `writingComponentBuilders`).
   */
  public get componentBuilders(): ComponentBuilder<TableViewOptionsSerialized>[] {
    return this.componentBuilderRefs.live();
  }

  /**
   * The live TableViews of `componentBuilders` that write through the data
   * routes. A page mounts one at most: `TableView()` refuses a second one.
   */
  public get writingComponentBuilders(): ComponentBuilder<TableViewOptionsSerialized>[] {
    return this.componentBuilders.filter(
      (builder) => !this.readOnlyBuilders.has(builder),
    );
  }

  /**
   * Records a TableView built on this controller (once per builder). A
   * component standing in for one -- a custom editor carrying the table's
   * actions -- is recorded the same way, as a writer by default.
   */
  public addComponentBuilder(
    builder: ComponentBuilder<TableViewOptionsSerialized>,
    access: TableViewAccess = "write",
  ): void {
    this.componentBuilderRefs.add(builder);
    if (access === "read") this.readOnlyBuilders.add(builder);
    else this.readOnlyBuilders.delete(builder);
  }

  /**
   * Every live `new` / `edit` form built over this controller, in build order:
   * the `ResourceForm` blocks and the forms each TableView opens. They all
   * submit to its data routes.
   */
  public get resourceFormBuilders(): FormBuilder[] {
    return this.resourceFormRefs.live();
  }

  /**
   * Records a form that submits to this controller, once per builder. The form
   * is held weakly: it leaves `resourceFormBuilders` once nothing else uses it.
   */
  public addResourceFormBuilder(builder: FormBuilder): void {
    this.resourceFormRefs.add(builder);
  }

  /**
   * Every live component that submits to this controller's write routes: its
   * writing TableView and its `new` / `edit` forms (ResourceForm blocks, and
   * the forms a page-mode TableView mounts on its form sub-pages). A file one
   * of them staged is one those routes may save.
   */
  public get writingComponents(): Component[] {
    return [...this.writingComponentBuilders, ...this.resourceFormBuilders];
  }

  /**
   * The permission id `actionId` carries on each TableView of this controller
   * that a page mounts, without duplicates: holding any one of them is what
   * authorizes the action on the data routes. A write action is guarded by
   * the writing TableView alone, so a read-only TableView sharing the
   * controller grants reads only. Empty when no mounted table view declares
   * the action.
   */
  public actionPermissionIds(actionId: string): string[] {
    const writers = this.writingComponentBuilders;
    const builders =
      WRITE_ACTION_IDS.has(actionId) && writers.length > 0
        ? writers
        : this.componentBuilders;
    const ids = builders
      .map((builder) => builder.getAction(actionId)?.permissionId)
      .filter((id): id is string => !!id);
    return [...new Set(ids)];
  }

  /**
   * Sets the rules the write routes enforce. A table view that writes over the
   * controller and is built later replaces them.
   */
  public setControllerRowActionRules(rules: TableViewRowActionOptions<any>) {
    this.controllerRowActionRules = rules;
  }

  /**
   * Sets the guards the write routes run, in place of those already set. A
   * table view built later does not replace them.
   */
  public setControllerGuards(guards: TableViewGuards<any>) {
    this.controllerGuards = guards;
  }

  /** Turns `bypassTenantAccessGate` on; nothing turns it off again. */
  public setBypassTenantAccessGate() {
    this.bypassTenantAccessGate = true;
  }

  private gateBypassRegistrations = new Set<boolean>();

  /**
   * Whether some table views over the controller ask for
   * `bypassTenantAccessGate` and others do not. The DMS then logs a warning.
   */
  public get hasMixedGateBypassRegistrations(): boolean {
    return this.gateBypassRegistrations.size > 1;
  }

  /** Records whether one table view asked for `bypassTenantAccessGate`. */
  public recordGateBypassRegistration(requested: boolean): void {
    this.gateBypassRegistrations.add(requested);
  }

  private resolveReadonlyBehavior(
    readonlyBehavior: ReadonlyBehavior | undefined,
    mode: FormMode,
  ): ReadonlyBehaviorType {
    if (!readonlyBehavior) {
      return ReadonlyBehaviorType.default;
    }

    if (isString(readonlyBehavior)) {
      return readonlyBehavior;
    }

    return readonlyBehavior[mode] || ReadonlyBehaviorType.default;
  }

  /** Whether a field is read-only in the data API action a form runs. */
  private isReadOnlyIn(meta: FieldData, mode: FormMode): boolean {
    const action = ACCESS_ACTION_BY_FORM_MODE.get(mode);
    return GetEffectiveMode(meta, action) === AccessMode.ReadOnly;
  }

  private getRequiredForMode(data: FieldData, mode: FormMode): boolean {
    if (mode === FormMode.view) return false;
    return data.mandatory?.has(mode) || false;
  }

  private buildFormField(
    key: string,
    options: ColumnOptions,
    meta: FieldData,
    formMode: FormMode,
    localizedFields: PropertyKey[],
  ): FormField {
    const behavior = this.resolveReadonlyBehavior(
      options.readonlyBehavior,
      formMode,
    );
    const isDisabled =
      formMode === FormMode.view ||
      this.isReadOnlyIn(meta, formMode) ||
      behavior === ReadonlyBehaviorType.disabled;
    const isRequired = this.getRequiredForMode(meta, formMode);
    const isLocalized = localizedFields.includes(key);
    const { tableClass } = GetMetadata(this.target, DataAPIMeta);

    return {
      id: key,
      label: options.name ?? key,
      description: options.description,
      type: options.type,
      inputComponent:
        options.inputComponent?.serializeSync() ??
        (isDisabled ? options.type.describedInputComponent() : undefined),
      disabled: isDisabled,
      showEmptyOnCreate: options.showEmptyOnCreate,
      required: isRequired,
      defaultValue: options.defaultValue,
      localized: isLocalized,
      fallbackLocale: isLocalized
        ? LocalizationModifier.fallbackLocaleOf(tableClass, key)
        : undefined,
      visibleWhen: options.visibleWhen,
      disabledWhen: options.disabledWhen,
    };
  }

  /**
   * The fields of the generated form for `mode`, in the columns' order. A
   * column without an input is left out, and so is a read-only one whose
   * `readonlyBehavior` is `hidden` for that form. Every field of `view` is
   * locked.
   */
  public getFormFields(mode: "view" | "edit" | "new"): FormFieldOrGroup[] {
    const metadata = GetMetadata(this.target, DataAPIMeta);
    const formMode = FORM_MODE_BY_VIEW_MODE[mode];
    const localizedFields = getModifiedFields(
      metadata.tableClass.prototype,
      LocalizationModifier,
    );

    const sortedEntries = Object.entries(this.columns)
      .sort((a, b) => (a[1].order ?? 0) - (b[1].order ?? 0))
      .filter(([key, options]) => {
        const meta = metadata.fields[key];

        if (this.isReadOnlyIn(meta, formMode)) {
          const behavior = this.resolveReadonlyBehavior(
            options.readonlyBehavior,
            formMode,
          );
          if (behavior === ReadonlyBehaviorType.hidden) {
            return false;
          }
        }

        return !!(options.inputComponent || options.type.inputComponent());
      });

    const result: FormFieldOrGroup[] = [];
    const processedGroups = new Set<string>();

    for (const [key, options] of sortedEntries) {
      const meta = metadata.fields[key];

      if (options.group) {
        if (processedGroups.has(options.group)) {
          continue;
        }
        processedGroups.add(options.group);

        const groupConfig = Object.hasOwn(this.groups, options.group)
          ? this.groups[options.group]
          : undefined;
        const groupFields = sortedEntries
          .filter(([, opts]) => opts.group === options.group)
          .map(([k, opts]) =>
            this.buildFormField(
              k,
              opts,
              metadata.fields[k],
              formMode,
              localizedFields,
            ),
          );

        const fieldGroup: FieldGroup = {
          id: options.group,
          label: groupConfig?.label ?? options.group,
          description: groupConfig?.description,
          orientation: groupConfig?.orientation,
          order: groupConfig?.order,
          fields: groupFields,
        };
        result.push(fieldGroup);
      } else {
        result.push(
          this.buildFormField(key, options, meta, formMode, localizedFields),
        );
      }
    }

    return result;
  }

  private buildConfig() {
    return buildTableConfig(this, serializeType);
  }

  /**
   * The `location` of the controller's routes and its columns as the frontend
   * receives them, in their order. Built again at each read.
   */
  public get config() {
    return this.buildConfig();
  }

  /** Declares the column of a field, in place of one declared before. */
  public setColumn(key: string, options: ColumnOptions) {
    this.columns[key] = options;
  }

  /** Declares a group of form fields, in place of one of the same id. */
  public setGroup(id: string, config: ColumnGroupConfig) {
    this.groups[id] = config;
  }

  private readonly footerSummaries: TableViewFooterSummary[] = [];

  /** Records footer summaries; the ids the `summary` route knows them by. */
  public registerFooterSummaries(
    summaries: TableViewFooterSummary[],
  ): string[] {
    return summaries.map((summary) => {
      this.footerSummaries.push(summary);
      return String(this.footerSummaries.length - 1);
    });
  }

  /** A footer summary by the id `registerFooterSummaries` gave it. */
  public footerSummary(id: string): TableViewFooterSummary | undefined {
    return FOOTER_SUMMARY_ID.test(id)
      ? this.footerSummaries[Number(id)]
      : undefined;
  }

  /** Called by `TableView`: replaces the options recorded before. */
  public setOptions(options: TableViewOptions<any>) {
    this.options = options;
  }

  /** Called by `@ArchiveField`: replaces the field marked before. */
  public setArchiveField(field: string) {
    this.archiveField = field;
  }
}

/**
 * Whether `value` is an {@link TableViewMeta}, including one built by another copy of this package,
 * where `instanceof` answers false.
 */
export const IsTableViewMeta = brandClass(TableViewMeta, "TableViewMeta");

/**
 * Makes a field of a data controller a column of its table views, and a field
 * of their forms.
 *
 * It registers the validation of `type` on the write routes unless `validate`
 * is `false`, and the filter of `type` when `filterable` is `true`. A relation
 * type also registers the join to its table.
 *
 * @throws TypeError on a member named by a symbol.
 */
export const Column = MakeMethodAndPropertyDecorator(
  (target, key, descriptor, options: ColumnOptions) => {
    const meta = GetMetadata(decoratedClass(target), TableViewMeta);
    decorateColumn(target, key, descriptor, options, meta);
  },
);

/**
 * Class decorator of a data controller: declares the group of form fields that
 * columns join by naming `id` in their `group`.
 */
export function ColumnGroup(id: string, config: ColumnGroupConfig) {
  return (target: Class) => {
    GetMetadata(target, TableViewMeta).setGroup(id, config);
  };
}

/**
 * Marks the boolean field that holds whether a row is archived. A table view
 * with `archiveMode` requires it.
 *
 * It makes the field listable, and read-only unless the field declares an
 * `@Access`. It also registers a filter that compares the field with `true` or
 * `false`; `TableView` throws when another `@Filter` replaces it.
 *
 * @throws TypeError on a member named by a symbol.
 */
export const ArchiveField = MakeMethodAndPropertyDecorator((target, key) => {
  if (!isString(key)) {
    throw new TypeError(
      `An ArchiveField must be a member named by a string, not ${String(key)}`,
    );
  }
  const fieldName = key;
  const owner = decoratedClass(target);
  GetMetadata(owner, TableViewMeta).setArchiveField(fieldName);

  Filter(filterArchiveField)(target, fieldName);
  Listable()(target, key);
  const field = GetMetadata(owner, DataAPIMeta).fields[fieldName];
  if (!field?.mode) Access(AccessMode.ReadOnly)(target, key);
});

/**
 * Adds the field to the rows the select route answers, which relation pickers
 * read. `requiredFields` lists the stored fields a computed field reads, as in
 * `@Listable`.
 */
export const Select = MakeMethodAndPropertyDecorator(
  (target, key, descriptor, requiredFields?: boolean | string[]) => {
    return Listable(requiredFields, "select")(target, key, descriptor ?? {});
  },
);

/**
 * Adds the field to the exported file, under the field's key. A field without
 * it is not exported. `requiredFields` lists the stored fields a computed field
 * reads, as in `@Listable`.
 */
export const Exported = MakeMethodAndPropertyDecorator(
  (target, key, descriptor, requiredFields?: boolean | string[]) => {
    return Listable(requiredFields, "export")(target, key, descriptor ?? {});
  },
);
