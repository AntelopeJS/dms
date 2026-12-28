import fs from "node:fs";
import path from "node:path";
import { Node } from "ts-morph";
import { literalString, propertyKey, stringConstant } from "./constant-value";
import { dmsDatabaseIds } from "./dms-database";
import { DATABASE_INTERFACE } from "./interface-ids";
import { hasUnreadableMember, hides } from "./literal-overrides";
import { isPlainObject } from "./plain-object";
import { resolveProjectRoot } from "./project";
import {
  type ConfigDraft,
  ENV_OVERRIDES,
  MODULES,
  objectAt,
  propertyNamed,
  refuse,
  refuseUnreadable,
} from "./project-config";
import { moduleEntries, writtenModules } from "./project-config-readers";
import {
  removeConnectionFrom,
  removeNode,
  removeProperty,
} from "./project-config-remove";

const ENVIRONMENTS = "environments";
const ACCESS_PATH = ["config", "externalConnections"];

/** The paths core reads modules and variables from: the configuration's root, then each environment. */
function layersOf(draft: ConfigDraft): string[][] {
  const environments = objectAt(draft, [ENVIRONMENTS]);
  if (environments && hasUnreadableMember(environments)) {
    refuseUnreadable([], ENVIRONMENTS);
  }
  const names = (environments?.getProperties() ?? []).flatMap((member) => {
    if (Node.isPropertyAssignment(member)) {
      return [propertyKey(member.getNameNode())];
    }
    return Node.isShorthandPropertyAssignment(member) ? [member.getName()] : [];
  });
  return [[], ...names.map((name) => [ENVIRONMENTS, name])];
}

/** Whether a layer writes the module as a version string, which holds no configuration. */
function isVersion(draft: ConfigDraft, layer: string[], id: string): boolean {
  const modules = objectAt(draft, [...layer, MODULES]);
  const entry = modules && propertyNamed(modules, id)?.getInitializer();
  return stringConstant(entry) !== undefined;
}

/** Removes the access of `connection` from the dms-database entry `id` of a layer, refused where it may be held unread. */
function removeAccess(
  draft: ConfigDraft,
  layer: string[],
  id: string,
  connection: string,
): void {
  if (isVersion(draft, layer, id)) {
    return;
  }
  const owner = [...layer, MODULES, id, ...ACCESS_PATH];
  const keys = [...owner, connection];
  for (let depth = 2; depth < keys.length; depth += 1) {
    const along = objectAt(draft, keys.slice(0, depth));
    if (along && hides(along, keys[depth])) {
      refuseUnreadable(keys.slice(0, depth), keys[depth]);
    }
  }
  const held = () => {
    const connections = objectAt(draft, owner);
    return connections && propertyNamed(connections, connection);
  };
  while (held()) {
    removeProperty(draft, owner, connection);
  }
}

/** Removes the `envOverrides` paths of a layer that lead into `target`, and the variables that supplied nothing else. */
function removeVariablesInto(
  draft: ConfigDraft,
  layer: string[],
  target: string,
): void {
  const leadsInto = (node: Node | undefined) => {
    const written = literalString(node);
    return written === target || written?.startsWith(`${target}.`) === true;
  };
  const found = () =>
    (objectAt(draft, [...layer, ENV_OVERRIDES])?.getProperties() ?? [])
      .filter(Node.isPropertyAssignment)
      .flatMap((property): Node[] => {
        const paths = property.getInitializer();
        if (Node.isArrayLiteralExpression(paths)) {
          return paths.getElements().filter(leadsInto);
        }
        return leadsInto(paths) ? [property] : [];
      });
  for (let [node] = found(); node; [node] = found()) {
    removeNode(draft, node);
  }
}

/** Refuses when `antelope.<id>.json`, which core merges over the entry `id`, holds the access of `connection`. */
function refuseAccessInJson(id: string, connection: string): void {
  const name = `antelope.${id}.json`;
  const file = path.join(resolveProjectRoot(), name);
  if (!fs.existsSync(file)) {
    return;
  }
  let config: unknown;
  try {
    config = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    refuse(
      `${name} is not valid JSON, so the builder cannot tell whether it holds the access of connection "${connection}": correct it, then try again`,
    );
  }
  const connections = isPlainObject(config) && config.externalConnections;
  if (isPlainObject(connections) && Object.hasOwn(connections, connection)) {
    refuse(
      `${name} holds the access of connection "${connection}", which the next database connected under that id would get: delete \`externalConnections.${connection}\` there, then try again`,
    );
  }
}

/**
 * Takes a connection's registration out of dms-database: its `interface-database` binding, and its
 * access in every layer core reads one from, so the next database connected under the same id
 * starts read-only. Refused where the configuration may hold an access the builder cannot read.
 */
export function forgetRegistration(
  draft: ConfigDraft,
  connection: string,
): void {
  const ids = dmsDatabaseIds(draft);
  const modules = objectAt(draft, [MODULES]);
  if (
    modules &&
    hasUnreadableMember(modules) &&
    !writtenModules(draft).some(([id]) => ids.has(id))
  ) {
    refuseUnreadable([], MODULES);
  }
  for (const [id] of moduleEntries(draft)) {
    if (ids.has(id)) {
      removeConnectionFrom(draft, id, {
        interface: DATABASE_INTERFACE,
        id: connection,
      });
    }
  }
  const layers = layersOf(draft);
  for (const id of ids) {
    refuseAccessInJson(id, connection);
    for (const layer of layers) {
      removeAccess(draft, layer, id, connection);
      removeVariablesInto(
        draft,
        layer,
        [MODULES, id, ...ACCESS_PATH, connection].join("."),
      );
    }
  }
}
