import { z } from "zod";
import type { DraftSettingKey } from "./designDraftSettings";
import type { DesignDocument, DesignJson } from "./designSystem";
import { SEED_PALETTE } from "./designSystemEdits";
import { densityChoice, radiusChoice, visionText } from "./designSystemView";

/** Translates `key` of the locale files, with its named values. */
export type Translate = (
  key: string,
  values?: Record<string, string | number>,
) => string;

/** A value of a setting as a person reads it: its text, and the colour it draws, if any. */
export interface SettingText {
  text: string;
  swatch?: string;
}

const K = "dms.mockup.design_system";
const D = `${K}.draft`;
const TEXT = z.string();
const STACK = z.array(z.string()).nonempty();
const ATOM_SETTINGS = z.record(z.string(), z.json());
const VISION_PREVIEW = 48;

function valueAt(root: DesignJson | undefined, path: readonly string[]) {
  let value = root;
  for (const key of path) {
    const group = ATOM_SETTINGS.safeParse(value);
    value = group.success ? group.data[key] : undefined;
  }
  return value;
}

/** The setting's name, as the inspector or the Components tuner names its control. */
export function settingName(key: DraftSettingKey, t: Translate): string {
  switch (key.kind) {
    case "name":
      return t(`${D}.setting_name`);
    case "logo":
      return key.slot === "default"
        ? t(`${D}.logo_${key.mode === "dark" ? "dark" : "light"}`)
        : t(`${D}.logo_slot`, { slot: key.slot, mode: key.mode });
    case "seed":
      return t(`${K}.seed`);
    case "role":
      return t(`${K}.role_${key.role}`);
    case "neutral":
      return t(`${K}.role_neutral`);
    case "font":
      return t(`${D}.font_${key.slot}`);
    case "radius":
      return t(`${K}.radius`);
    case "density":
      return t(`${K}.density`);
    case "vision":
      return t(`${K}.vision`);
    case "atom":
      return t(`${D}.atom`, {
        atom: t(`${K}.atom_${key.atom}`),
        scope:
          key.scope === "*"
            ? t(`${D}.scope_all`)
            : key.scope.replaceAll("-", " "),
      });
    case "advanced":
      return t(`${D}.advanced`);
  }
}

function textOf(value: DesignJson | undefined): string | undefined {
  const parsed = TEXT.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

function visionSetting(
  document: DesignDocument | undefined,
  t: Translate,
): SettingText {
  const vision = document?.vision;
  if (vision === undefined) return { text: t(`${D}.unset`) };
  const preview = visionText(vision);
  return {
    text:
      preview.length > VISION_PREVIEW
        ? `${preview.slice(0, VISION_PREVIEW)}…`
        : preview,
  };
}

function atomSetting(
  theme: DesignJson | undefined,
  key: Extract<DraftSettingKey, { kind: "atom" }>,
  unset: SettingText,
): SettingText {
  const settings = ATOM_SETTINGS.safeParse(
    valueAt(theme, ["components", key.atom, key.scope]),
  );
  if (!settings.success) return unset;
  return {
    text: Object.entries(settings.data)
      .map(
        ([name, value]) => `${name} ${textOf(value) ?? JSON.stringify(value)}`,
      )
      .join(", "),
  };
}

function fontSetting(
  base: DesignJson | undefined,
  key: Extract<DraftSettingKey, { kind: "font" }>,
  unset: SettingText,
): SettingText {
  const stack = STACK.safeParse(valueAt(base, ["font", key.slot, "$value"]));
  return stack.success ? { text: stack.data[0] } : unset;
}

/**
 * What `document` sets for the setting `key`, as a person reads it: a
 * palette by name with its swatch, a font's first family, a choice of the
 * inspector by name, "DMS default" where the design sets nothing.
 */
export function settingText(
  key: DraftSettingKey,
  document: DesignDocument | undefined,
  t: Translate,
  swatchOf: (palette: string) => string | undefined,
): SettingText {
  const unset = { text: t(`${D}.default`) };
  const theme = document?.theme;
  const base = document?.tokens.base;
  switch (key.kind) {
    case "name": {
      const name = textOf(valueAt(theme, ["brand", "name"]));
      return name === undefined ? unset : { text: name };
    }
    case "logo": {
      const file = textOf(
        valueAt(theme, ["brand", "logo", key.slot, key.mode]),
      );
      return file === undefined
        ? { text: t(`${D}.unset`) }
        : { text: file.split("/").at(-1) ?? file };
    }
    case "role":
    case "neutral": {
      const palette = textOf(
        valueAt(theme, ["roles", key.kind === "role" ? key.role : "neutral"]),
      );
      return palette === undefined
        ? unset
        : { text: palette, swatch: swatchOf(palette) };
    }
    case "seed": {
      const hex = textOf(
        valueAt(base, ["color", SEED_PALETTE, "500", "$value", "hex"]),
      );
      return hex === undefined ? unset : { text: hex, swatch: hex };
    }
    case "font":
      return fontSetting(base, key, unset);
    case "radius":
      return { text: t(`${K}.radius_${radiusChoice(document)}`) };
    case "density":
      return { text: t(`${K}.density_${densityChoice(document)}`) };
    case "vision":
      return visionSetting(document, t);
    case "atom":
      return atomSetting(theme, key, unset);
    case "advanced":
      return { text: "" };
  }
}
