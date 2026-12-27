import type { ConfigSchema } from "@antelopejs/interface-dms-builder";
import { type ClassDeclaration, Node, type TypeNode } from "ts-morph";

/** The type of the options a DataType holds, declared by its class or by one it extends. */
export function optionsTypeOf(cls: ClassDeclaration): TypeNode | undefined {
  const declared = cls.getProperty("options");
  if (declared) {
    return declared.getTypeNode();
  }
  const base = cls.getBaseClass();
  return base && optionsTypeOf(base);
}

/**
 * Marks the options a DataType is handed a table's DataAPI class in — a
 * relation's `dataApiController`.
 *
 * Their type is the class's own parameter, `T`, and the text alone does not
 * say what `T` is: read as an object, the option was offered as JSON to type
 * in, for a value no one can write as JSON. The constraint on the parameter is
 * what says it is a table.
 */
export function markControllerOptions(
  config: ConfigSchema,
  optionsType: TypeNode | undefined,
  controllers: Set<string>,
): ConfigSchema {
  if (!optionsType || !Node.isTypeLiteral(optionsType) || !controllers.size) {
    return config;
  }
  const marked: ConfigSchema = { ...config };
  for (const property of optionsType.getProperties()) {
    const text = property.getTypeNode()?.getText().trim() ?? "";
    if (controllers.has(text)) {
      marked[property.getName()] = {
        type: "unknown",
        optional: property.hasQuestionToken(),
        "x-controller": true,
      };
    }
  }
  return marked;
}
