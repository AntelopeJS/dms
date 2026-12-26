/** Stable relation data types. @packageDocumentation */
import type { ControllerClass } from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import type { DecoratorTarget } from "@antelopejs/interface-core/decorators";
import { DataAPIMeta } from "@antelopejs/interface-data-api/metadata";
import { z } from "zod";
import { FormComponents } from "../../form-schema";
import type {
  FormContainerPageTexts,
  TableViewTabFilter,
} from "../../table-view/options";
import { DataType, RegisterDataType } from "../core";
import { buildOutsideCycle } from "../internal/relation-add-form";
import { decorateRelation } from "../internal/relation-foreign";
import { relationAddOptions, selectUrl } from "../internal/relation-endpoints";
import { DefaultDataCompareTypes } from "../compare-types";

/** {@link FormComponents.RelationFilterBy}, `field` typed on the related row. */
export interface RelationFilterBy<T extends ControllerClass> {
  /**
   * Field of the related table to match. It must be filterable there
   * (`filterable: true` or `@Filter`).
   */
  field: keyof InstanceType<T> & string;
  /** Id of the form field whose value the related `field` must equal. */
  from: string;
}

function relationCompareModes(multiple?: boolean) {
  return multiple
    ? [
        DefaultDataCompareTypes.Include,
        DefaultDataCompareTypes.Exclude,
        DefaultDataCompareTypes.ArrayContainsString,
        DefaultDataCompareTypes.IsEmpty,
        DefaultDataCompareTypes.IsNotEmpty,
      ]
    : [
        DefaultDataCompareTypes.Is,
        DefaultDataCompareTypes.IsNot,
        DefaultDataCompareTypes.IsEmpty,
        DefaultDataCompareTypes.IsNotEmpty,
      ];
}

function relationDefaultCompareMode(multiple?: boolean) {
  return multiple
    ? DefaultDataCompareTypes.Include
    : DefaultDataCompareTypes.Is;
}

/**
 * The `relation` data type: a row of another table, picked in a searchable list
 * its `select` route answers. The value is the id of the row, a list of ids with
 * `multiple`. Unless `filterOnly` is set, the lists of the data controller carry
 * the related row in place of the id.
 *
 * It filters with `is` (the default), `is_not`, `is_empty` and `is_not_empty`;
 * with `multiple`, with `include` (the default), `exclude`,
 * `array_contains_string`, `is_empty` and `is_not_empty`.
 *
 * In a form, the picker also offers to add a related row when the related
 * controller has a `new` route and the user holds the `add` permission of a
 * table view on it.
 *
 * @docsApi
 */
@RegisterDataType("relation")
export class RelationType<T extends ControllerClass> extends DataType {
  constructor(
    public readonly options: {
      /** i18n key with `$`, or a literal. */
      placeholder?: string;
      /**
       * Several rows can be picked, and the value is the list of their values. A
       * table cell shows a badge per row, and `+N` for the ones past three.
       */
      multiple?: boolean;
      /**
       * Picking the selected row again clears the value. On by default; ignored
       * with `multiple`, where a second pick always takes a row off the list.
       */
      deselectable?: boolean;
      /** Data controller of the related table. It needs a `select` route. */
      dataApiController: T;
      /**
       * Index of the related table the stored value is looked up in. The primary
       * key without it.
       */
      index?: string;
      /** Which field of a related row fills each part of the picker. */
      keyMapping?: {
        /** Field shown as the row's name. The picker reads `label` without it. */
        label?: keyof InstanceType<T> & string;
        /** Field stored as the value. The picker reads `value` without it. */
        value?: keyof InstanceType<T> & string;
        /**
         * Field holding the row's picture, an image URL or a stored image. Rows
         * show no picture without it.
         */
        avatar?: keyof InstanceType<T> & string;
        /**
         * Field that makes a row impossible to pick when it is truthy. The
         * picker reads `disabled` without it.
         */
        disabled?: keyof InstanceType<T> & string;
      };
      /**
       * Use the relation purely as a native FILTER, without resolving the
       * related row into the `/list` output.
       *
       * By default a relation column applies a `Foreign(...)` join
       * (see {@link decorateField}) so list rows carry the resolved related
       * object (e.g. `{ name: "..." }`) instead of the raw foreign-key id.
       * That join is right for grid/form display but wrong for a column that
       * is only meant to drive the funnel filter on a read-only list: it
       * rewrites the scalar id away and (because the join also rebuilds the
       * list projection) can drop the row's own id key from the pluck.
       *
       * With `filterOnly: true` the join is skipped entirely. The column keeps
       * its relation `compareModes` and `filterComponents` (the searchable
       * relation picker in the funnel) and, when declared `filterable: true`,
       * the backend `@Filter` still runs equality on the RAW scalar column —
       * so the funnel filters correctly while `/list` rows keep the raw id
       * under its key and keep the row id key (`_id`/`rowIdKey`) untouched.
       *
       * The backend filter operates on the stored scalar, which already holds
       * exactly the value the relation picker emits (`keyMapping.value`, or
       * the `index` value), so equality filtering stays correct without the
       * join. A table cell or a card of the column then shows the raw id.
       */
      filterOnly?: boolean;
      /**
       * Title and description of the drawer the picker's "add" entry
       * opens, e.g. "New user". `$`-prefixed: i18n keys. Default to "New
       * entry".
       */
      addForm?: FormContainerPageTexts;
      /**
       * Lists only the related rows whose `field` equals the form's value
       * of `from`, e.g. `{ field: "customer", from: "customer" }` for a
       * ticket's site. `field` must be filterable on the related
       * controller: declaring it otherwise throws at registration. It narrows
       * what the picker offers and refuses nothing on save.
       */
      filterBy?: RelationFilterBy<T>;
      /**
       * Lists only the related rows meeting a fixed condition, written like
       * a tab's filter: `{ accessorKey: "isArchived", mode: "ne", value:
       * "true" }` for the active rows of an `@ArchiveField` table. `mode` is
       * one the related field's filter takes (`eq` or `ne` for an archive
       * field, a compare mode such as `is` or `is_not` for a filterable
       * column). `accessorKey` must be filterable on the related controller:
       * declaring it otherwise throws at registration. It narrows what the
       * picker of a form offers and refuses nothing on save; the picker of a
       * table filter reaches every row.
       */
      filter?: TableViewTabFilter & {
        accessorKey: keyof InstanceType<T> & string;
      };
    },
  ) {
    super(
      relationCompareModes(options.multiple),
      relationDefaultCompareMode(options.multiple),
      options,
    );
  }

  protected defaultInputComponent() {
    return this.relationInput(true, this.options.multiple);
  }

  override filterComponents() {
    return { default: this.relationInput(false, false) };
  }

  public describedInputComponent() {
    return this.relationInput(false, this.options.multiple);
  }

  private relationInput(canAdd: boolean, multiple: boolean | undefined) {
    const controller = this.options.dataApiController;
    const addOptions = canAdd
      ? buildOutsideCycle(controller, () => relationAddOptions(controller))
      : undefined;

    return FormComponents.InputRelation({
      placeholder: this.options.placeholder,
      multiple,
      deselectable: this.options.deselectable,
      searchUrl: selectUrl(controller),
      keyMapping: this.options.keyMapping,
      filterBy: this.options.filterBy,
      filter: this.options.filter,
      addForm: addOptions?.addForm,
      addPermissionIds: addOptions?.addPermissionIds,
      addFormTexts: this.options.addForm,
    });
  }

  getValidation(): z.ZodType {
    return this.options.multiple ? z.array(z.string()) : z.string();
  }

  private assertFiltersFilterable(key: PropertyKey): void {
    const { filters } = GetMetadata(
      this.options.dataApiController,
      DataAPIMeta,
    );
    const fields = {
      "filterBy.field": this.options.filterBy?.field,
      "filter.accessorKey": this.options.filter?.accessorKey,
    };
    for (const [option, field] of Object.entries(fields)) {
      if (!field || filters[field]) continue;
      throw new Error(
        `Relation "${String(key)}": ${option} "${field}" is not filterable on ${this.options.dataApiController.name}; declare it filterable: true there.`,
      );
    }
  }

  public decorateField(
    target: DecoratorTarget,
    key: PropertyKey,
    descriptor?: PropertyDescriptor,
  ): void {
    this.assertFiltersFilterable(key);
    if (this.options.filterOnly) {
      return;
    }
    decorateRelation(
      this.options.dataApiController,
      this.options,
      target,
      key,
      descriptor ?? {},
    );
  }
}

/**
 * Relation to a self-referencing table rendered as a cascader.
 *
 * The target controller exposes a flat list through its `select` endpoint
 * (the `parent` field of `keyMapping` must be decorated with `@Select()`);
 * the widget rebuilds the tree client-side and displays the full path
 * (e.g. `Electronics / Audio / Headphones`) in table cells.
 *
 * It filters as {@link RelationType} does.
 *
 * @docsApi
 */
@RegisterDataType("cascader_relation")
export class CascaderRelationType<T extends ControllerClass> extends DataType {
  constructor(
    public readonly options: {
      /** i18n key with `$`, or a literal. "Select an item" without it. */
      placeholder?: string;
      /**
       * Several rows can be picked, and the value is the list of their values. A
       * table cell shows a badge per row, and `+N` for the ones past three.
       */
      multiple?: boolean;
      /**
       * Picking the selected row again clears the value. On by default; ignored
       * with `multiple`, where a second pick always takes a row off the list.
       */
      deselectable?: boolean;
      /** Data controller of the related table. It needs a `select` route. */
      dataApiController: T;
      /**
       * Index of the related table the stored value is looked up in. The primary
       * key without it.
       */
      index?: string;
      /** Which field of a related row fills each part of the picker. */
      keyMapping: {
        /** Field shown as the row's name, alone and in the path of its children. */
        label: keyof InstanceType<T> & string;
        /** Field stored as the value. */
        value: keyof InstanceType<T> & string;
        /**
         * Field holding the `value` of the parent row. A row with no parent, or
         * whose parent is not in the list, is a root.
         */
        parent: keyof InstanceType<T> & string;
        /**
         * Field that makes a row, and every row under it, impossible to pick
         * when it is truthy.
         */
        disabled?: keyof InstanceType<T> & string;
      };
      /** Levels listed, a root being level 1. Deeper rows are left out. */
      maxDepth?: number;
      /** Only a row with no row listed under it can be picked. */
      leafOnly?: boolean;
      /**
       * Use the cascader relation purely as a native FILTER, without
       * resolving the related row into the `/list` output.
       *
       * @see RelationType `filterOnly` for the full rationale: the relation
       * picker and the backend `@Filter` keep working on the raw scalar id,
       * while the join (which would rewrite the value and can drop the row id
       * key) is skipped.
       */
      filterOnly?: boolean;
    },
  ) {
    super(
      relationCompareModes(options.multiple),
      relationDefaultCompareMode(options.multiple),
      options,
    );
  }

  protected defaultInputComponent() {
    return this.cascaderInput(this.options.multiple);
  }

  override filterComponents() {
    return { default: this.cascaderInput(false) };
  }

  private cascaderInput(multiple: boolean | undefined) {
    return FormComponents.InputCascader({
      placeholder: this.options.placeholder,
      multiple,
      deselectable: this.options.deselectable,
      searchUrl: selectUrl(this.options.dataApiController),
      keyMapping: this.options.keyMapping,
      maxDepth: this.options.maxDepth,
      leafOnly: this.options.leafOnly,
    });
  }

  getValidation(): z.ZodType {
    return this.options.multiple ? z.array(z.string()) : z.string();
  }

  public decorateField(
    target: DecoratorTarget,
    key: PropertyKey,
    descriptor?: PropertyDescriptor,
  ): void {
    if (this.options.filterOnly) {
      return;
    }
    decorateRelation(
      this.options.dataApiController,
      this.options,
      target,
      key,
      descriptor ?? {},
    );
  }
}
