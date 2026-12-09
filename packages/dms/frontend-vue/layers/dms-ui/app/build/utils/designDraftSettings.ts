import {
  DESIGN_ROLES,
  type DesignDocument,
  type DesignRole,
  type DesignScheme,
} from "./designSystem";
import { NEUTRAL_SURFACES, ownPalette, SEED_PALETTE } from "./designColorEdits";
import type { FontSlot } from "./designSystemEdits";
import { isRecord } from "./recordGuards";

const FONT_SLOTS: readonly FontSlot[] = ["sans", "heading", "mono"];
const SCHEMES: readonly DesignScheme[] = ["light", "dark"];

/** A setting of the editor a draft changes: what one control of the inspector or of the Components tuner writes. */
export type DraftSettingKey =
  | { kind: "name" }
  | { kind: "logo"; slot: string; mode: string }
  | { kind: "seed" }
  | { kind: "role"; role: DesignRole }
  | { kind: "neutral" }
  | { kind: "font"; slot: FontSlot }
  | { kind: "radius" }
  | { kind: "density" }
  | { kind: "vision" }
  | { kind: "atom"; atom: string; scope: string }
  | { kind: "advanced" };

/** A setting a draft changes, with the values (JSON pointers) it changes. */
export interface DraftSetting {
  id: string;
  key: DraftSettingKey;
  pointers: string[];
}

/** The order the inspector shows its settings in, the Components tuner's after them, and what no control owns last. */
const ORDER: readonly DraftSettingKey["kind"][] = [
  "name",
  "logo",
  "seed",
  "role",
  "neutral",
  "font",
  "radius",
  "density",
  "vision",
  "atom",
  "advanced",
];

function segmentsOf(pointer: string): string[] {
  return pointer
    .slice(1)
    .split("/")
    .map((segment) => segment.replaceAll("~1", "/").replaceAll("~0", "~"));
}

const ROLE_NAMES: ReadonlySet<string> = new Set(DESIGN_ROLES);
const FONT_SLOT_NAMES: ReadonlySet<string> = new Set(FONT_SLOTS);

function isRole(name: string | undefined): name is DesignRole {
  return name !== undefined && ROLE_NAMES.has(name);
}

function isFontSlot(name: string | undefined): name is FontSlot {
  return name !== undefined && FONT_SLOT_NAMES.has(name);
}

function isNeutralSurface(scheme: string | undefined, path: string): boolean {
  const surfaces = SCHEMES.find((name) => name === scheme);
  return (
    surfaces !== undefined && Object.hasOwn(NEUTRAL_SURFACES[surfaces], path)
  );
}

function primaryIsSeed(draft: DesignDocument | undefined): boolean {
  const roles = draft?.theme.roles;
  return isRecord(roles) && roles.primary === SEED_PALETTE;
}

/** The role whose own palette each palette name is: `seed` primary's, `seed-<role>` the others'. */
const ROLE_OF_PALETTE: ReadonlyMap<string, DesignRole> = new Map(
  DESIGN_ROLES.map((role) => [ownPalette(role), role]),
);

/** The control that writes the colours of `role`: the neutral's, the seed colour for a primary on the seed palette, else the role's row. */
function roleSetting(
  role: DesignRole,
  draft: DesignDocument | undefined,
): DraftSettingKey {
  if (role === "neutral") return { kind: "neutral" };
  if (role === "primary" && primaryIsSeed(draft)) return { kind: "seed" };
  return { kind: "role", role };
}

function themeSetting(
  [group, name, slot, mode]: string[],
  draft: DesignDocument | undefined,
): DraftSettingKey {
  if (group === "brand" && name === "name") return { kind: "name" };
  if (group === "brand" && name === "logo") {
    return { kind: "logo", slot: slot ?? "default", mode: mode ?? "light" };
  }
  if (group === "roles" && isRole(name)) return roleSetting(name, draft);
  if (group === "$extensions" && slot === "seeds" && isRole(mode)) {
    return roleSetting(mode, draft);
  }
  if (group === "components" && name !== undefined) {
    return { kind: "atom", atom: name, scope: slot ?? "*" };
  }
  return { kind: "advanced" };
}

function tokenSetting(
  [file, ...path]: string[],
  draft: DesignDocument | undefined,
): DraftSettingKey {
  const dotted = path.join(".");
  if (file === "base") {
    const role =
      path[0] === "color" ? ROLE_OF_PALETTE.get(path[1] ?? "") : undefined;
    if (role)
      return role === "primary" ? { kind: "seed" } : roleSetting(role, draft);
    if (path[0] === "font" && path.length === 2 && isFontSlot(path[1])) {
      return { kind: "font", slot: path[1] };
    }
    if (dotted === "spacing") return { kind: "density" };
    if (dotted === "ui.radius" || dotted === "dms.radius-card") {
      return { kind: "radius" };
    }
  }
  return isNeutralSurface(file, dotted)
    ? { kind: "neutral" }
    : { kind: "advanced" };
}

/**
 * The setting that owns `pointer`, a value of the design a draft changes:
 * the control of the inspector or the tuner that writes it, or `advanced`
 * for a value no control writes. `draft` tells the primary role a seed
 * colour points at the seed palette from one picked by name.
 */
export function settingOf(
  pointer: string,
  draft: DesignDocument | undefined,
): DraftSettingKey {
  const [root, ...rest] = segmentsOf(pointer);
  if (root === "vision") return { kind: "vision" };
  if (root === "theme") return themeSetting(rest, draft);
  if (root === "tokens") return tokenSetting(rest, draft);
  return { kind: "advanced" };
}

/** A stable id of `key`, as the popover names its row. */
export function settingId(key: DraftSettingKey): string {
  switch (key.kind) {
    case "logo":
      return `logo:${key.slot}:${key.mode}`;
    case "role":
      return `role:${key.role}`;
    case "font":
      return `font:${key.slot}`;
    case "atom":
      return `atom:${key.atom}:${key.scope}`;
    default:
      return key.kind;
  }
}

/**
 * The setting a group's own `$` property follows, such as the `$type` of
 * the font group that goes with its last font: the first setting that owns
 * a value of that group.
 */
function groupOwner(
  pointer: string,
  owners: ReadonlyMap<string, DraftSettingKey>,
): DraftSettingKey | undefined {
  const slash = pointer.lastIndexOf("/");
  if (!pointer.slice(slash + 1).startsWith("$")) return undefined;
  const group = `${pointer.slice(0, slash)}/`;
  for (const [owned, key] of owners) {
    if (owned.startsWith(group) && key.kind !== "advanced") return key;
  }
  return undefined;
}

/**
 * The settings `changes` make, the pointers a draft changes, each with the
 * pointers it owns: one entry per control however many values it writes,
 * such as the 37 values one Neutral palette rewrites, in the order the
 * inspector shows them.
 */
export function draftSettings(
  changes: readonly string[],
  draft: DesignDocument | undefined,
): DraftSetting[] {
  const owners = new Map(
    changes.map((pointer) => [pointer, settingOf(pointer, draft)]),
  );
  const settings = new Map<string, DraftSetting>();
  for (const [pointer, owner] of owners) {
    const key =
      owner.kind === "advanced"
        ? (groupOwner(pointer, owners) ?? owner)
        : owner;
    const id = settingId(key);
    const setting = settings.get(id) ?? { id, key, pointers: [] };
    setting.pointers.push(pointer);
    settings.set(id, setting);
  }
  return [...settings.values()].sort(
    (left, right) =>
      ORDER.indexOf(left.key.kind) - ORDER.indexOf(right.key.kind),
  );
}
