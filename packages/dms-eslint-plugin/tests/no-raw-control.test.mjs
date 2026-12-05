import dms from "../src/index.mjs";
import {
  DROP_ZONE,
  GRID_TABLE,
  RADIO_ROW,
  ROW_BUTTON,
  control,
  fails,
  passes,
  vue,
} from "./helpers.mjs";

vue.run("no-raw-control", dms.rules["no-raw-control"], {
  valid: [
    passes("an atom passes", '<UButton label="Save" />'),
    passes(
      "a hidden input carries no control",
      '<input type="hidden" name="token" />',
    ),
    passes(
      "an SVG link is not an HTML control",
      '<svg><a href="#chart"><circle r="1" /></a></svg>',
    ),
    passes("a component named like an element passes", "<Button />"),
    passes(
      "a raw control that marks itself as the control of the atom registered for it passes",
      '<div><button data-dms-atom="rowButton" /><label data-dms-atom="dropZone"><input data-dms-atom="dropZone" type="file" /></label><label data-dms-atom="radioRow"><input data-dms-atom="radioRow" type="radio" /></label><table data-dms-atom="gridTable"><tbody /></table></div>',
    ),
    passes(
      "a dynamic component that renders no raw control, a component or an element the template cannot see passes",
      '<div><component :is="\'span\'" /><component :is="link ? DmsLink : \'div\'" /><component :is="\'DmsAutoLink\'" /><component :is="tag" /><component :is="\'button\'" data-dms-atom="rowButton" /></div>',
    ),
  ],
  invalid: [
    fails(
      "each raw control names its atom",
      '<div><a href="/x">a</a><button>b</button><details><summary>s</summary></details><dialog open>d</dialog><hr /><input /><kbd>k</kbd><label>l</label><progress /><select><option>o</option></select><table><tbody><tr><td>t</td></tr></tbody></table><textarea /></div>',
      [
        control("ULink", "a"),
        control("UButton", "button", ROW_BUTTON),
        control("UCollapsible", "details"),
        control("UModal", "dialog"),
        control("USeparator", "hr"),
        control("UInput", "input"),
        control("UKbd", "kbd"),
        control("UFormField", "label", `${DROP_ZONE} or ${RADIO_ROW}`),
        control("UProgress", "progress"),
        control("USelect", "select"),
        control("UTable", "table", GRID_TABLE),
        control("UTextarea", "textarea"),
      ],
    ),
    fails(
      "an input names the atom of its type",
      '<div><input type="checkbox" /><input type="color" /><input type="file" class="hidden" /><input type="number" /><input type="radio" /><input type="range" /><input type="submit" /></div>',
      [
        control("UCheckbox", "input"),
        control("UColorPicker", "input"),
        control("UFileUpload", "input", DROP_ZONE),
        control("UInputNumber", "input"),
        control("URadioGroup", "input", RADIO_ROW),
        control("USlider", "input"),
        control("UButton", "input"),
      ],
    ),
    fails(
      "a marker bound to an expression, a marker of another atom, a marker on another control and an unknown marker do not excuse a raw control",
      '<div><button :data-dms-atom="\'rowButton\'" /><button data-dms-atom="dropZone" /><input data-dms-atom="rowButton" type="file" /><button data-dms-atom="nope" /><button data-dms-atom="constructor" /></div>',
      [
        control("UButton", "button", ROW_BUTTON),
        control("UButton", "button", ROW_BUTTON),
        control("UFileUpload", "input", DROP_ZONE),
        control("UButton", "button", ROW_BUTTON),
        control("UButton", "button", ROW_BUTTON),
      ],
    ),
    fails(
      "a dynamic component names the atom of each raw control its is can render: a static is, a string, a template string, each branch of a conditional or a logical expression, and through a TypeScript cast",
      "<div><component is=\"button\" /><Component :is=\"'textarea'\" /><component :is=\"`select`\" /><component :is=\"external ? 'a' : 'button'\" /><component :is=\"open ? 'span' : 'button'\" /><component :is=\"tag || 'input'\" type=\"checkbox\" /><component :is=\"(open ? 'label' : 'div') as string\" /></div>",
      [
        control("UButton", "button", ROW_BUTTON),
        control("UTextarea", "textarea"),
        control("USelect", "select"),
        control("ULink", "a"),
        control("UButton", "button", ROW_BUTTON),
        control("UButton", "button", ROW_BUTTON),
        control("UCheckbox", "input"),
        control("UFormField", "label", `${DROP_ZONE} or ${RADIO_ROW}`),
      ],
    ),
    {
      ...fails(
        "the report sits on the start tag",
        '<div>\n  <button type="button">b</button>\n</div>',
        [control("UButton", "button", ROW_BUTTON)],
      ),
      errors: [
        {
          message: control("UButton", "button", ROW_BUTTON),
          line: 2,
          column: 3,
          endColumn: 25,
        },
      ],
    },
  ],
});
