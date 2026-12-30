import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { compile } from "tailwindcss";

const require = createRequire(import.meta.url);

/**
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

/**
 * @param {string} css
 * @param {string} selector
 * @returns {string}
 */
export const ruleOf = (css, selector) => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? "" : css.slice(start, css.indexOf("}", start) + 1);
};
