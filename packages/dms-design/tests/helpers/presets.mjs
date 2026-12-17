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

/** @returns {string[]} The names of the folders under `presets/` */
export function presetFolders() {
  return readdirSync(join(designPresetDirectory("clean"), ".."), {
    withFileTypes: true,
  })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

/**
 * @param {DesignPreset} preset
 * @returns {import("../../dist/index.js").DesignSource} The preset, read as a design folder
 */
export function presetSource(preset) {
  const source = readDesign(designPresetDirectory(preset));
  if (!source) throw new Error(`the ${preset} preset has no theme.json`);
  return source;
}

/**
 * @param {DesignPreset} preset
 * @returns {import("../../dist/index.js").CompiledDesign} The preset compiled over the DMS default
 */
export const compilePreset = (preset) =>
  compileDesign([...dms.sources, presetSource(preset)], dms);

/**
 * @param {DesignPreset} preset
 * @param {string} file A path relative to the preset's folder
 * @returns {Record<string, unknown>} The JSON object the file holds
 */
export function presetJson(preset, file) {
  const text = readFileSync(join(designPresetDirectory(preset), file), "utf8");
  return z.record(z.string(), z.unknown()).parse(JSON.parse(text));
}
