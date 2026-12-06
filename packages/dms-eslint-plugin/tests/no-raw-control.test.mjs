import dms from "../src/index.mjs";
import {
  DROP_ZONE,
  FIELD_ROW,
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
      '<div><button data-dms-atom="rowButton" /><label data-dms-atom="dropZone"><input data-dms-atom="dropZone" type="file" /></label><label data-dms-atom="radioRow"><input data-dms-atom="radioRow" type="radio" /></label><label data-dms-atom="fieldRow" /><table data-dms-atom="gridTable"><tbody /></table></div>',
    ),
    passes(
      "a dynamic component that renders no raw control, a component or an element the template cannot see passes",
      '<div><component :is="\'span\'" /><component :is="link ? DmsLink : \'div\'" /><component :is="\'DmsAutoLink\'" /><component :is="tag" /><component :is="\'button\'" data-dms-atom="rowButton" /></div>',
    ),
    {
      name: "a script binding that is reassigned, imported, a parameter, a prop or cyclic resolves to nothing and reports nothing",
      filename: "Card.vue",
      code: `<script setup lang="ts">
import { computed } from "vue";
import imported from "./tag";
let mutable = "button";
const first: string = second;
const second = first;
const fromCall = pick("button");
const fromProp = props.tag;
</script>
<template><div><component :is="imported" /><component :is="mutable" /><component :is="first" /><component :is="fromCall" /><component :is="fromProp" /><component :is="missing" /></div></template>`,
    },
    {
      name: "a computed label marked as the field row passes",
      filename: "Card.vue",
      code: `<script setup lang="ts">
import { computed } from "vue";
const labelTag = computed(() => (props.labelFor ? "label" : "div"));
</script>
<template><component :is="labelTag" data-dms-atom="fieldRow" /></template>`,
    },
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
        control(
          "UFormField",
          "label",
          `${DROP_ZONE}, ${RADIO_ROW} or ${FIELD_ROW}`,
        ),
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
        control(
          "UFormField",
          "label",
          `${DROP_ZONE}, ${RADIO_ROW} or ${FIELD_ROW}`,
        ),
      ],
    ),
    fails(
      "a dynamic component names each raw control a same-file const, ref, shallowRef or computed its is reads can render",
      `<script setup lang="ts">
import { computed, ref, shallowRef } from "vue";
const FIXED = "button";
const choice = open ? "textarea" : "div";
const tagRef = ref<string>("select");
const tagShallow = shallowRef(\`kbd\`);
const tagFromRef = computed(() => (props.href ? "a" : "div"));
const labelTag = computed(() => (props.labelFor ? "label" : "div"));
const blockTag = computed(() => {
  if (props.table) return "table";
  if (props.rule) return "hr" as string;
  return "span";
});
</script>
<template><div><component :is="FIXED" /><component :is="choice" /><component :is="tagRef" /><component :is="tagShallow" /><component :is="tagFromRef" /><component :is="labelTag" /><component :is="blockTag" /><component :is="(FIXED as string)" /></div></template>`,
      [
        control("UButton", "button", ROW_BUTTON),
        control("UTextarea", "textarea"),
        control("USelect", "select"),
        control("UKbd", "kbd"),
        control("ULink", "a"),
        control(
          "UFormField",
          "label",
          `${DROP_ZONE}, ${RADIO_ROW} or ${FIELD_ROW}`,
        ),
        control("UTable", "table", GRID_TABLE),
        control("USeparator", "hr"),
        control("UButton", "button", ROW_BUTTON),
      ],
    ),
    fails(
      "FieldRow's computed label tag reports the raw label it can render",
      `<script setup lang="ts">
import { computed } from "vue";
const labelTag = computed(() => (props.labelFor ? "label" : "div"));
</script>
<template><component :is="labelTag" :for="props.labelFor" /></template>`,
      [
        control(
          "UFormField",
          "label",
          `${DROP_ZONE}, ${RADIO_ROW} or ${FIELD_ROW}`,
        ),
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
