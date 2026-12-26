/**
 * Config values (`AddBlockInput.config`, `ConfigureBlock` patches, a page's
 * `permission`) are plain JSON by default, written as literals. Four sentinel
 * object shapes emit non-literal TypeScript: {@link DataTypeValue} for a
 * DataType instance, {@link RefValue} for a class of a generated resource,
 * {@link BlockValue} for a nested block and {@link ExprValue} for a raw
 * expression. Anywhere a catalog field is marked `x-dataType`, pass a
 * {@link DataTypeValue} — not a raw `$expr`.
 *
 * A value of a block's configuration: plain data, never a function or a class
 * instance. `undefined` stands for an absent member, which the builder skips
 * when it writes, and which removes the key in a `ConfigureBlock` patch. The
 * sentinel objects are {@link ConfigObject}s.
 */
export type ConfigValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | ConfigValue[]
  | ConfigObject;

/** An object of {@link ConfigValue}s: a block's options, or a child's metadata. */
export interface ConfigObject {
  [key: string]: ConfigValue;
}

/**
 * A DataType value for a Form field's `type` (or a TableView `Column` `type`).
 * Emitted as `new <DataType>(<config>)` with the import auto-added.
 *
 * ```ts
 * { $dataType: "string", config: { placeholder: "Name" } }
 * // → type: new DefaultDataTypes.StringType({ placeholder: "Name" })
 * ```
 */
export type DataTypeValue = {
  /**
   * A `DataTypeDescriptor.id` from the catalog, e.g. `"string"` | `"select"`.
   * Any other id is refused with `invalid_config`.
   */
  $dataType: string;
  /**
   * The DataType's options; omit for a no-arg `new <DataType>()`. A `price`
   * without a `unit` is written with `unit: "minor"`.
   */
  config?: ConfigObject;
};

/**
 * A raw TypeScript expression, emitted verbatim. Required for values the builder
 * cannot model structurally. The referenced symbol must already be in scope in
 * the target file; the builder does not add its import. Page drafts and query
 * parameters refuse it.
 *
 * dms-assistant's MCP mode rejects `$expr`, because arbitrary code defeats the
 * structured guarantees. Only dms-assistant's Code mode, which edits project
 * files directly, should use it.
 */
export type ExprValue = {
  $expr: string;
};

/**
 * A reference to a builder-generated resource class, emitted as the bare class
 * identifier with its import auto-added. The structured, validated alternative to
 * `$expr` for a class reference — e.g. a `RelationType`'s `dataApiController`.
 *
 * ```ts
 * { $ref: { resource: "product" } }
 * // → productDataAPI   (imported from the resource's data-api.ts)
 * ```
 *
 * `as` selects which of the resource's classes: `"dataApi"` (default, the
 * `DataController`), `"table"` (the `Table`), or `"model"` (the `BasicDataModel`).
 * The resource must exist (unknown → `invalid_config`). Unlike `$expr`, this is
 * **allowed in MCP mode**. A reference to `"table"` or `"model"` reads back as
 * code, so `BlockNode.lockedOptions` lists its option from then on.
 */
export type RefValue = {
  $ref: {
    /** A `ResourceRef` — the resource's name, e.g. `"product"`. */
    resource: string;
    /** Which class to reference; defaults to `"dataApi"`. */
    as?: "dataApi" | "table" | "model";
  };
};

/**
 * A nested block, for the rare option that holds a component rather than data —
 * a ChartCard's `chart`, which the catalog marks `x-component`. Emitted as the
 * factory call with its import auto-added, and read back as this same shape.
 *
 * ```ts
 * { $block: { type: "ChartArea", config: { xaxisType: "datetime" } } }
 * // → chart: ChartArea({ xaxisType: "datetime" })
 * ```
 *
 * Allowed in MCP mode: the type is checked against the catalog and the config
 * is serialized the same way any other config is.
 */
export type BlockValue = {
  $block: {
    /**
     * A `BlockTypeDescriptor.type` from the catalog. Any other type is refused
     * with `invalid_config`.
     */
    type: string;
    /** The block's options; omit for a factory call with no argument. */
    config?: ConfigObject;
  };
};
