import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { compile } from "tailwindcss";

const require = createRequire(import.meta.url);

/**
 * The CSS Tailwind v4 builds for `classes` over its own theme and `theme`,
 * as the dashboard's stylesheet includes them.
 *
 * @param {string} theme
 * @param {readonly string[]} classes
 * @returns {Promise<string>}
 */
export const tailwindBuild = async (theme, classes) => {
  const compiler = await compile(
    `@import "tailwindcss/theme.css" layer(theme);\n${theme}\n@tailwind utilities;\n`,
    {
      base: import.meta.dirname,
      loadStylesheet: async (id) => {
        const path = require.resolve(id);
        return {
          path,
          base: dirname(path),
          content: readFileSync(path, "utf8"),
        };
      },
    },
  );
  return compiler.build([...classes]);
};
