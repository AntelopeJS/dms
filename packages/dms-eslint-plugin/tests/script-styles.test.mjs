import dms from "../src/index.mjs";
import { TEXT, hardColour, typescript, use } from "./helpers.mjs";

typescript.run(
  "no-off-scale-text in a script style",
  dms.rules["no-off-scale-text"],
  {
    valid: [
      {
        name: "an Intl style option, a variable, a custom property, a non-string value and a write off style are no size",
        filename: "format.ts",
        code: [
          'export const money = new Intl.NumberFormat("en", { style: "currency", currency: "USD" });',
          'export const view = () => h("div", { style: { fontSize: "var(--text-md)" } });',
          "export function f(el: HTMLElement, size: string) {",
          '  el.style.fontSize = "var(--text-md)";',
          "  el.style.fontSize = size;",
          '  el.style.setProperty("--x", "13px");',
          '  el.dataset.fontSize = "13px";',
          "  el.style = size;",
          '  Object.assign(el.dataset, { fontSize: "13px" });',
          "}",
        ].join("\n"),
      },
    ],
    invalid: [
      {
        name: "an h() style object and a style string report; a reader that skips the style key of a render function misses both",
        filename: "view.ts",
        code: 'export const a = () => h("div", { style: { fontSize: "13px", "font-size": "15px" } });\nexport const b = () => h("div", { style: "font-size: 13px" });',
        errors: [
          {
            message: use("var(--text-md) (13 px)", "fontSize: 13px", TEXT),
            line: 1,
          },
          {
            message: use("var(--text-sm) (14 px)", "font-size: 15px", TEXT),
            line: 1,
          },
          {
            message: use("var(--text-md) (13 px)", "font-size: 13px", TEXT),
            line: 2,
          },
        ],
      },
      {
        name: "an element style write reports each form: a property, a computed name, cssText, setProperty and Object.assign; a reader that stops at the property form misses the rest",
        filename: "write.ts",
        code: [
          "export function f(el: HTMLElement) {",
          '  el.style.fontSize = "13px";',
          '  el.style["font-size"] = "15px";',
          '  el.style.cssText = "font-size: 13px";',
          '  el.style.setProperty("font-size", "15px");',
          '  Object.assign(el.style, { fontSize: "13px" });',
          "}",
        ].join("\n"),
        errors: [
          {
            message: use("var(--text-md) (13 px)", "fontSize: 13px", TEXT),
            line: 2,
          },
          {
            message: use("var(--text-sm) (14 px)", "font-size: 15px", TEXT),
            line: 3,
          },
          {
            message: use("var(--text-md) (13 px)", "font-size: 13px", TEXT),
            line: 4,
          },
          {
            message: use("var(--text-sm) (14 px)", "font-size: 15px", TEXT),
            line: 5,
          },
          {
            message: use("var(--text-md) (13 px)", "fontSize: 13px", TEXT),
            line: 6,
          },
        ],
      },
    ],
  },
);

typescript.run(
  "no-hard-colour in a script style",
  dms.rules["no-hard-colour"],
  {
    valid: [
      {
        name: "a variable colour in a style object and an element write passes",
        filename: "view.ts",
        code: 'export const a = () => h("div", { style: { color: "var(--ui-primary)" } });\nexport function f(el: HTMLElement) { el.style.color = "var(--ui-primary)"; }',
      },
    ],
    invalid: [
      {
        name: "a colour keyword in a style object, a style string and an element write reports; a reader that measures sizes only misses the keyword",
        filename: "view.ts",
        code: 'export const a = () => h("div", { style: { color: "red" } });\nexport const b = () => h("div", { style: "background: #fff" });\nexport function f(el: HTMLElement) { el.style.color = "red"; }',
        errors: [
          { message: hardColour("red"), line: 1 },
          { message: hardColour("#fff"), line: 2 },
          { message: hardColour("red"), line: 3 },
        ],
      },
    ],
  },
);

typescript.run(
  "no-hard-colour reports every colour of a string",
  dms.rules["no-hard-colour"],
  {
    valid: [
      {
        name: "a string with no colour passes",
        filename: "view.ts",
        code: 'export const css = "color: var(--ui-text); padding: 4px";',
      },
    ],
    invalid: [
      {
        name: "a template literal with two hex colours reports both; a reader that stops at the first hides #00ff00",
        filename: "view.ts",
        code: "export const css = `.x { color: #ff0000; background: #00ff00; }`;",
        errors: [
          { message: hardColour("#ff0000"), line: 1, column: 33 },
          { message: hardColour("#00ff00"), line: 1, column: 54 },
        ],
      },
      {
        name: "a hex and a colour function in one string report both, in the order of the text",
        filename: "view.ts",
        code: 'export const css = "color: rgb(1, 2, 3); border: 1px solid #abc";',
        errors: [
          { message: hardColour("rgb(1, 2, 3)") },
          { message: hardColour("#abc") },
        ],
      },
      {
        name: "fourteen hex values report fourteen findings",
        filename: "view.ts",
        code: `export const css = "${Array.from({ length: 14 }, (_, i) => `#${String(i).padStart(2, "0")}${String(i).padStart(2, "0")}${String(i).padStart(2, "0")}`).join(" ")}";`,
        errors: Array.from({ length: 14 }, (_, i) => ({
          message: hardColour(
            `#${String(i).padStart(2, "0")}${String(i).padStart(2, "0")}${String(i).padStart(2, "0")}`,
          ),
        })),
      },
    ],
  },
);
