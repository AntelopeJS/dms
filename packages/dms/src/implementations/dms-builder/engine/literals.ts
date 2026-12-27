import {
  type CallExpression,
  type ClassDeclaration,
  type Identifier,
  Node,
  type ObjectLiteralExpression,
} from "ts-morph";
import { booleanConstant, optionMember } from "./constant-value";

export function getObjectProperty(
  obj: ObjectLiteralExpression,
  name: string,
): Node | undefined {
  const prop = optionMember(obj, name);
  if (!prop || !Node.isPropertyAssignment(prop)) {
    return undefined;
  }
  return prop.getInitializer();
}

export function getBooleanProperty(
  obj: ObjectLiteralExpression,
  name: string,
): boolean | undefined {
  return booleanConstant(getObjectProperty(obj, name));
}

export function getIdentifierProperty(
  obj: ObjectLiteralExpression,
  name: string,
): Identifier | undefined {
  const init = getObjectProperty(obj, name);
  return init && Node.isIdentifier(init) ? init : undefined;
}

export function getCalleeName(call: CallExpression): string | undefined {
  const expr = call.getExpression();
  return Node.isIdentifier(expr) ? expr.getText() : undefined;
}

export function getExtendsCall(
  cls: ClassDeclaration,
): CallExpression | undefined {
  const ext = cls.getExtends();
  if (!ext) {
    return undefined;
  }
  const expr = ext.getExpression();
  return Node.isCallExpression(expr) ? expr : undefined;
}
