import fs from "node:fs";
import path from "node:path";
import {
  type DesignPreset,
  designPresetDirectory,
} from "@antelopejs/dms-design";
import { z } from "zod";

export const jsonObject = z.record(z.string(), z.unknown());
export type JsonObject = z.infer<typeof jsonObject>;

function presetFile(preset: DesignPreset, file: string): JsonObject {
  return jsonObject.parse(
    JSON.parse(
      fs.readFileSync(path.join(designPresetDirectory(preset), file), "utf8"),
    ),
  );
}

export function presetDocument(preset: DesignPreset) {
  const { resolver: _resolver, ...theme } = presetFile(preset, "theme.json");
  return {
    theme,
    tokens: {
      base: presetFile(preset, "tokens/base.tokens.json"),
      light: presetFile(preset, "tokens/light.tokens.json"),
      dark: presetFile(preset, "tokens/dark.tokens.json"),
    },
  };
}
