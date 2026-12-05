import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fieldOf } from "../../mcp-bridge.mjs";

/**
 * @param {string} root
 * @param {string} path
 * @param {string} key
 */
export function fieldOnDisk(root, path, key) {
  const file = join(root, "design", path);
  return existsSync(file) ? fieldOf(JSON.parse(readFileSync(file, "utf8")), key) : undefined;
}


/**
 * Writes a design/ laid out as the builder writes it, whose only token is the radius unit, in both schemes.
 *
 * @param {string} root
 * @param {number} rem
 */
export function writeRadius(root, rem) {
  /** @param {string} path @param {unknown} value */
  const write = (path, value) => {
    const file = join(root, "design", path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
  };
  write("theme.json", { resolver: "tokens/design.resolver.json" });
  write("tokens/design.resolver.json", {
    $schema: "https://www.designtokens.org/schemas/2025.10/resolver.json",
    version: "2025.10",
    sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
    modifiers: { theme: { default: "light", contexts: { light: [{ $ref: "light.tokens.json" }], dark: [{ $ref: "dark.tokens.json" }] } } },
    resolutionOrder: [{ $ref: "#/sets/base" }, { $ref: "#/modifiers/theme" }],
  });
  write("tokens/base.tokens.json", { ui: { radius: { $type: "dimension", $value: { value: rem, unit: "rem" } } } });
  write("tokens/light.tokens.json", {});
  write("tokens/dark.tokens.json", {});
}

/**
 * A DTCG colour token of `hex`.
 *
 * @param {string} hex
 */
export function colorToken(hex) {
  const components = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255);
  return { $type: "color", $value: { colorSpace: "srgb", components, hex } };
}

/**
 * Writes a `design/` whose light mode holds `tokens` and nothing else.
 *
 * @param {string} root
 * @param {Record<string, unknown>} tokens
 */
export function writeLightTokens(root, tokens) {
  /** @param {string} path @param {unknown} value */
  const write = (path, value) => {
    const file = join(root, "design", path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
  };
  write("theme.json", { resolver: "tokens/design.resolver.json" });
  write("tokens/design.resolver.json", {
    version: "2025.10",
    modifiers: {
      theme: {
        default: "light",
        contexts: { light: [{ $ref: "light.tokens.json" }], dark: [] },
      },
    },
    resolutionOrder: [{ $ref: "#/modifiers/theme" }],
  });
  write("tokens/light.tokens.json", tokens);
}

/**
 * @param {string} root
 * @param {string} hex
 * @param {string} [token]
 */
export function writeLightToken(root, hex, token = "bg") {
  writeLightTokens(root, { ui: { [token]: colorToken(hex) } });
}

/**
 * Sets the mockup editor to write `design/` directly (Direct mode) rather than each mockup's draft, as `mockups/settings.json` says.
 *
 * @param {string} root
 */
export function editDesignDirectly(root) {
  const file = join(root, "mockups", "settings.json");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ designEdits: "direct" }, null, 2)}\n`);
}
