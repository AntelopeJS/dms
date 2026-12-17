import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import {
  compileDesign,
  designPresetDirectory,
  dmsDefaultDesign,
  readDesign,
} from "../../dist/index.js";

const dms = dmsDefaultDesign();

/** @typedef {import("../../dist/index.js").DesignPreset} DesignPreset */

export function presetFolders() {
  return readdirSync(join(designPresetDirectory("clean"), ".."), {
    withFileTypes: true,
  })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

/** @param {DesignPreset} preset */
export function presetSource(preset) {
  const source = readDesign(designPresetDirectory(preset));
  if (!source) throw new Error(`the ${preset} preset has no theme.json`);
  return source;
}

/** @param {DesignPreset} preset */
export const compilePreset = (preset) =>
  compileDesign([...dms.sources, presetSource(preset)], dms);

/**
 * @param {DesignPreset} preset
 * @param {string} file
 */
export function presetJson(preset, file) {
  const text = readFileSync(join(designPresetDirectory(preset), file), "utf8");
  return z.record(z.string(), z.unknown()).parse(JSON.parse(text));
}
