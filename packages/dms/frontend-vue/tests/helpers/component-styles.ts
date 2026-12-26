import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "vue/compiler-sfc";

const FRONTEND_ROOT = resolve(import.meta.dirname, "../..");

/** Applies the `<style>` blocks of a component to the document, which Vitest leaves out. */
export function installComponentStyles(componentPath: string): void {
  const source = readFileSync(resolve(FRONTEND_ROOT, componentPath), "utf8");
  const style = document.createElement("style");
  style.textContent = parse(source)
    .descriptor.styles.map((block) => block.content)
    .join("\n");
  document.head.append(style);
}
