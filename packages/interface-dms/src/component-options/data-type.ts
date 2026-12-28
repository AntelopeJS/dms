import assert from "node:assert";
import type { RequestContext } from "@antelopejs/interface-api";
import type {
  DataAPIMeta,
  FilterValue,
} from "@antelopejs/interface-data-api/metadata";
import {
  type Class,
  type DecoratorTarget,
  type ClassDecorator,
  MakeClassDecorator,
} from "@antelopejs/interface-core/decorators";
import type {
  ValueProxy,
  ValueProxyOrValue,
} from "@antelopejs/interface-database";
import type { ComponentInfoSerialized } from "../component";
import { isObject, isString } from "../utils/internal/type-check";
import { dataTypes } from "./internal/data-type-registry";
import type { z } from "zod";

/** The input of a filter, or `"noInput"` for a compare mode that reads no value. */
export type FilterComponent = ComponentInfoSerialized | "noInput";

interface DataCompareModeMetadata {
  id: string;
  instance: DataCompareMode;
  noInput: boolean;
}

const dataCompareModes = new Map<string, DataCompareMode>();
const dataCompareModesMetadata = new Map<
  Class<DataCompareMode>,
  DataCompareModeMetadata
>();
const dataTypesReverse = new WeakMap<Function, string>();

/**
 * One way a filter compares a field with a value (`is`, `contains`).
 * {@link RegisterDataCompareMode} creates a single instance of the class, which
 * every filter shares, so it holds no state.
 */
export interface DataCompareMode {
  /**
   * Builds the condition the database checks on each row; nothing is filtered
   * in memory.
   *
   * @param proxy The filtered field, as the database reads it.
   * @param key Name of the filtered field.
   * @param value The value of the filter. `DataType.filter` passes it as text.
   * @param row The whole row, for a mode that reads other fields.
   */
  filter(
    context: RequestContext,
    proxy: ValueProxy<unknown>,
    key: string,
    value: unknown,
    row: ValueProxy<Record<string, unknown>>,
  ): ValueProxyOrValue<boolean>;
}

/** Whether a data type lists the compare mode registered under `mode`. */
function listsCompareMode(type: DataType, mode: string): boolean {
  return type.compareModes.some(
    (modeClass) => dataCompareModesMetadata.get(modeClass)?.id === mode,
  );
}

/**
 * What the DMS knows about one kind of value: the input that edits it, the
 * schema that checks it and the comparisons its filter offers. A form field and
 * a table column take one as their `type`. An instance holds only its options,
 * so several fields and columns can share it. A file or image column needs its
 * own options, since the table view writes its `attachmentField` in them.
 */
export abstract class DataType {
  constructor(
    /**
     * The comparisons a filter offers on a value of this type. None by default,
     * and {@link filter} then matches no row.
     */
    public readonly compareModes: Class<DataCompareMode>[] = [],
    /**
     * The comparison selected when a user adds a filter; the first of the list
     * without it.
     */
    public readonly defaultCompareMode?: Class<DataCompareMode>,
    /**
     * The options the type was built with. The frontend does not receive them:
     * it reads the ones {@link defaultInputComponent} passes to the input.
     */
    // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published data-type options are interpreted by application-defined subclasses.
    public readonly options?: Record<string, unknown>,
  ) {}

  /**
   * Builds the database condition of a filter with the compare mode registered
   * under `mode`. A type overrides it when a mode must compare its values
   * another way, as `DateType` does to compare whole days.
   *
   * @param proxy The filtered field, as the database reads it.
   * @param key Name of the filtered field.
   * @param value The value of the filter, which the mode receives as text.
   * @param mode Id of a compare mode.
   * @param row The whole row, for a mode that reads other fields.
   * @returns `false`, which keeps no row, when `mode` is not registered or the
   * type does not list it.
   */
  // oxlint-disable-next-line eslint/max-params -- Data-type implementations and callers share this positional filter contract.
  public filter(
    context: RequestContext,
    proxy: ValueProxy<unknown>,
    key: string,
    value: FilterValue[0],
    mode: string,
    row: Parameters<DataCompareMode["filter"]>[4],
  ): ValueProxyOrValue<boolean> {
    const compareMode = dataCompareModes.get(mode);
    if (!compareMode || !listsCompareMode(this, mode)) return false;
    return compareMode.filter(context, proxy, key, String(value), row);
  }

  /**
   * Returns the default input component for this data type.
   * Override this method in subclasses to provide a custom input component.
   *
   * @returns The default input component for this data type
   */
  protected abstract defaultInputComponent(): ComponentInfoSerialized;

  /**
   * Returns filters components for this data type.
   * This component is used in filters for filtering values of this data type.
   * Must include a 'default' component, and can optionally include
   * mode-specific components for different compare modes.
   * Override this method in subclasses for custom filter components per mode.
   *
   * @returns A record of filter components with at least a 'default' key
   */
  public filterComponents(): Record<string, ComponentInfoSerialized> & {
    default: ComponentInfoSerialized;
  } {
    return {
      default: this.defaultInputComponent(),
    };
  }

  /**
   * Returns the form input component for this data type.
   * This component is used in forms for editing values of this data type.
   *
   * @returns The input component for this data type
   */
  public inputComponent(): ComponentInfoSerialized {
    return this.defaultInputComponent();
  }

  /**
   * The input component a value of this type is described with where
   * nothing is entered through it: a table column's type, whose cells, cards
   * and quick filters read its options, and a read-only form field. Defaults
   * to {@link inputComponent}; a type whose input carries what only an
   * editable control uses (a relation's inline "add" form) leaves it out, so
   * a page does not ship it once per column.
   *
   * @returns The input component, without what only editing uses
   */
  public describedInputComponent(): ComponentInfoSerialized {
    return this.inputComponent();
  }

  /**
   * Returns a Zod schema for validating values of this data type.
   * This schema is used in the edit or new process in data-api to validate values
   * before saving to the database.
   *
   * @returns A Zod schema for this data type
   */
  abstract getValidation(): z.ZodType;

  /**
   * Called to add additional decorators on the field using this data type.
   *
   * @param target Class prototype
   * @param key Property name
   * @param descriptor Property descriptor
   */
  public decorateField?(
    target: DecoratorTarget,
    key: PropertyKey,
    descriptor?: PropertyDescriptor,
  ): void;
}

/**
 * The data-api filter that compares a field as `type` does. `@Column` declares
 * it for a filterable column; `Filter(dataTypeFilter(type))` declares it for a
 * field that has no column.
 *
 * @param type The data type of the field
 * @returns The filter to hand to data-api's `Filter`
 */
export function dataTypeFilter(type: DataType): DataAPIMeta["filters"][string] {
  return type.filter.bind(type);
}

/**
 * Register a new data type. Registering a second class under the same id
 * replaces the first one.
 * @param id - The id of the data type
 * @returns The data type class decorator
 */
export const RegisterDataType: (id: string) => ClassDecorator<Class<DataType>> =
  MakeClassDecorator((target, id: string) => {
    dataTypes.set(id, target);
    dataTypesReverse.set(target, id);
  });

/**
 * Register a new data compare mode
 * @param id - The id of the data compare mode. A filter names the mode with the
 * i18n message `dms.table.compare_mode.<id>`.
 * @param noInput - Whether this compare mode requires no input (default: false)
 * @returns The data compare mode class decorator
 */
export const RegisterDataCompareMode: (
  id: string,
  noInput?: boolean,
) => ClassDecorator<Class<DataCompareMode>> = MakeClassDecorator(
  (target, id: string, noInput: boolean = false) => {
    const instance = new target();
    dataCompareModes.set(id, instance);
    dataCompareModesMetadata.set(target, {
      id,
      instance,
      noInput,
    });
  },
);

/**
 * Create a new data type instance, for a type chosen at runtime
 * @param id - The id of the data type
 * @param options - The options for the data type, passed to its constructor
 * @returns The data type instance
 * @throws When no data type is registered under `id`.
 */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- Published factory forwards options to the registered application class, which owns their interpretation.
export function CreateDataType(id: string, options?: unknown) {
  const cls = dataTypes.get(id);
  assert(cls, `Unknown type ${id}`);
  return new cls(options);
}

/**
 * Get the ID of a DataType instance: the one its own class is registered under,
 * never the one of a parent class. `undefined` when that class is not
 * registered.
 */
export function getDataTypeId(instance: DataType): string | undefined {
  return dataTypesReverse.get(instance.constructor);
}

/** A data type as the frontend receives it, built by {@link serializeType}. */
export interface DataTypeSerialized {
  /** The id its class is registered under. */
  id: string;
  /** Ids of its compare modes. A mode that is not registered is left out. */
  compareModes: string[];
  /** Id of the compare mode a new filter starts with. */
  defaultCompareMode?: string;
  /**
   * The input of a filter by compare mode id, and `default` for the modes that
   * name none.
   */
  filterComponents: Record<string, FilterComponent>;
  /**
   * The input described by `describedInputComponent()`, with the `fallback` of
   * the type's options. Table cells, cards and quick filters read its options.
   */
  inputComponent: ComponentInfoSerialized;
}

function describedColumnInput(instance: DataType): ComponentInfoSerialized {
  const input = instance.describedInputComponent();
  const fallback = instance.options?.fallback;
  if (!isString(fallback)) return input;
  const options = isObject(input.options) ? input.options : undefined;
  return { ...input, options: { ...options, fallback } };
}

/**
 * The description of a data type the frontend reads. `undefined` without an
 * instance, or when the class of the instance is not registered.
 */
export function serializeType(
  instance?: DataType,
): DataTypeSerialized | undefined {
  if (instance) {
    const id = getDataTypeId(instance);
    if (id) {
      const compareModes = instance.compareModes
        .map((modeClass) => dataCompareModesMetadata.get(modeClass)?.id)
        .filter((modeId): modeId is string => Boolean(modeId));

      const defaultCompareMode = instance.defaultCompareMode
        ? dataCompareModesMetadata.get(instance.defaultCompareMode)?.id
        : undefined;

      const inputComponents = instance.filterComponents();
      const filteredInputComponents: DataTypeSerialized["filterComponents"] = {
        ...inputComponents,
      };

      instance.compareModes.forEach((modeClass) => {
        const metadata = dataCompareModesMetadata.get(modeClass);
        if (metadata?.noInput) {
          filteredInputComponents[metadata.id] = "noInput";
        }
      });

      return {
        id,
        compareModes,
        defaultCompareMode,
        filterComponents: filteredInputComponents,
        inputComponent: describedColumnInput(instance),
      };
    }
  }
}
