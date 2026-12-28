import type {
  FieldAspectsPatch,
  ResourceFieldStructure,
} from "@antelopejs/interface-dms-builder";
import type { PropertyDeclaration } from "ts-morph";
import type { DecoratorSymbol } from "./resource-emit";

/**
 * A field's code that a rewrite keeps: by name, the decorators as their author wrote them, none
 * when they left one out, and what `@Field` takes after the database type.
 */
export interface WrittenField {
  decorators: ReadonlyMap<string, readonly string[]>;
  fieldOptions: readonly string[];
}

/** What a field that is added keeps: nothing. */
export const NEW_FIELD: WrittenField = {
  decorators: new Map(),
  fieldOptions: [],
};

/** The decorators of a field to write, and the ones to import, with those of `written` in their place. */
export function asWritten(
  decorators: readonly string[],
  symbols: readonly DecoratorSymbol[],
  { decorators: written }: WrittenField,
) {
  return {
    decorators: decorators.flatMap(
      (text) => written.get(/\w+/.exec(text)?.[0] ?? "") ?? [text],
    ),
    symbols: symbols.filter(
      (symbol) => !written.has(symbol === "AccessMode" ? "Access" : symbol),
    ),
  };
}

interface ConfiguredField {
  current: ResourceFieldStructure;
  dataApiProp: PropertyDeclaration;
  tableProp: PropertyDeclaration;
}

/** The decorators whose arguments the builder does not model, each with the aspect it writes. */
const DECORATOR_ASPECTS = [
  ["Listable", "listable"],
  ["Select", "selectable"],
  ["Searchable", "searchable"],
  ["Sortable", "sortable"],
  ["ArchiveField", "archiveField"],
  ["Optional", "required"],
  ["Access", "access"],
  ["Index", "indexed"],
] as const;

/**
 * The decorators of a field that a patch leaves as they are: those whose aspect it does not send,
 * or sends with the value the field has.
 */
export function writtenField(
  { current, dataApiProp, tableProp }: ConfiguredField,
  patch: FieldAspectsPatch,
): WrittenField {
  const kept = DECORATOR_ASPECTS.filter(
    ([, aspect]) =>
      patch[aspect] === undefined || patch[aspect] === current[aspect],
  );
  const decorators = [
    ...dataApiProp.getDecorators(),
    ...tableProp.getDecorators(),
  ];
  return {
    decorators: new Map(
      kept.map(([name]) => [
        name,
        decorators
          .filter((decorator) => decorator.getName() === name)
          .map((decorator) => decorator.getText()),
      ]),
    ),
    fieldOptions:
      tableProp
        .getDecorator("Field")
        ?.getArguments()
        .slice(1)
        .map((argument) => argument.getText()) ?? [],
  };
}
