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
import { dataTypes } from "./internal/data-type-registry";
import type { z } from "zod";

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

export interface DataCompareMode {
  filter(
    context: RequestContext,
    proxy: ValueProxy<unknown>,
    key: string,
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- Published comparator extension point accepts values interpreted by each registered mode.
    value: unknown,
    // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published comparator rows belong to application schemas, not a fixed interface model.
    row: ValueProxy<Record<string, unknown>>,
  ): ValueProxyOrValue<boolean>;
}

/** One filter a {@link DataType} applies to the rows of a list. */
export interface DataTypeFilterRequest {
  context: RequestContext;
  /** The stored value of the filtered field. */
  proxy: ValueProxy<unknown>;
  /** The name of the filtered field. */
  key: string;
  /** The value the field is compared with. */
  value: FilterValue[0];
  /** The id of the compare mode. */
  mode: string;
  /** The whole row, for a filter that reads another field of it. */
  row: Parameters<DataCompareMode["filter"]>[4];
}

/** Whether a data type lists the compare mode registered under `mode`. */
function listsCompareMode(type: DataType, mode: string): boolean {
  return type.compareModes.some(
    (modeClass) => dataCompareModesMetadata.get(modeClass)?.id === mode,
  );
}

export abstract class DataType {
  constructor(
    public readonly compareModes: Class<DataCompareMode>[] = [],
    public readonly defaultCompareMode?: Class<DataCompareMode>,
    // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published data-type options are interpreted by application-defined subclasses.
    public readonly options?: Record<string, unknown>,
  ) {}

  public filter(request: DataTypeFilterRequest): ValueProxyOrValue<boolean> {
    const { context, proxy, key, value, mode, row } = request;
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
  return (
    context,
    proxy,
    key,
    ...[value, mode, row]: [...FilterValue, row: DataTypeFilterRequest["row"]]
  ) => type.filter({ context, proxy, key, value, mode, row });
}

/**
 * Register a new data type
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
 * @param id - The id of the data compare mode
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
 * Create a new data type instance
 * @param id - The id of the data type
 * @param options - The options for the data type
 * @returns The data type instance
 */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- Published factory forwards options to the registered application class, which owns their interpretation.
export function CreateDataType(id: string, options?: unknown) {
  const cls = dataTypes.get(id);
  assert(cls, `Unknown type ${id}`);
  return new cls(options);
}

/**
 * Get the ID of a DataType instance
 */
export function getDataTypeId(instance: DataType): string | undefined {
  return dataTypesReverse.get(instance.constructor);
}

export interface DataTypeSerialized {
  id: string;
  compareModes: string[];
  defaultCompareMode?: string;
  filterComponents: Record<string, FilterComponent>;
  inputComponent: ComponentInfoSerialized;
}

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
        inputComponent: instance.describedInputComponent(),
      };
    }
  }
}
