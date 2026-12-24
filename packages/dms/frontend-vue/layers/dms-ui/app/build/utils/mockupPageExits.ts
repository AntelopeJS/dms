import { isObject, isString } from "../../../../dms-core/app/utils/type-check";
import { SKETCH_NODE_TYPE, type PreviewNode } from "./blockPreview";
import { groupBy } from "./groupBy";
import type { JsonWritable, JsonWritableObject } from "./json";
import type { MockupPageState } from "./mockup";
import { mockupLinkOf } from "./mockupLinks";

/** How a page leads to the other pages of the mockup, each named by its id. */
export interface PageExits {
  /** The labels of the buttons that open a page, by that page: as written, so one that starts with `$` is a translation key. */
  buttons: ReadonlyMap<string, readonly string[]>;
  /** The pages a click on a row of a table or on an entry of a sketch's list opens. */
  rows: ReadonlySet<string>;
  /** The pages the Add or the Edit of a table opens, which hold its forms. */
  forms: ReadonlySet<string>;
}

/** A field of a block's options, as the compiled page holds it. */
type Field = JsonWritable | undefined;

/** A button, or a row's click: the page it opens, when it opens one of the mockup. */
interface Exit {
  page: string | undefined;
  label: Field;
}

/** The options of a block that list its buttons, each with a `label` and where it goes. */
const BUTTON_LISTS: ReadonlySet<string> = new Set([
  "actions",
  "customButtons",
  "eventActions",
]);

/** The label a table draws on each of its own actions when the spec writes none. */
const TABLE_LABELS = {
  add: "$dms.table.new_row",
  edit: "$dms.button.edit",
  details: "$dms.button.details",
} as const;

/** The parts of a sketch that list data: a link in one is an entry's, not a button. */
const SKETCH_ENTRIES = "tr, li";

/** Any origin: the links of a compiled page are paths of the Studio. */
const ORIGIN = "http://mockup.invalid";

const isFields = (value: Field): value is JsonWritableObject =>
  isObject(value) && value !== null && !Array.isArray(value);

const fieldsOf = (value: Field): JsonWritableObject =>
  isFields(value) ? value : {};

const entriesOf = (value: Field): JsonWritableObject[] =>
  Array.isArray(value) ? value.filter(isFields) : [];

function pageOf(href: Field): string | undefined {
  return isString(href) ? mockupLinkOf(href, ORIGIN)?.page : undefined;
}

function buttonOf(button: JsonWritableObject): Exit {
  return {
    page: pageOf(button.to) ?? pageOf(fieldsOf(button.target).url),
    label: button.label,
  };
}

/** Gathers the exits of a page as its blocks are walked. */
class ExitsWalk implements PageExits {
  readonly buttons = new Map<string, string[]>();
  readonly rows = new Set<string>();
  readonly forms = new Set<string>();

  button({ page, label }: Exit): void {
    const text = isString(label) ? label.trim() : "";
    if (page === undefined || !text) return;
    const known = this.buttons.get(page) ?? [];
    if (!known.includes(text)) this.buttons.set(page, [...known, text]);
  }

  /** The actions of a table. The one a row click runs, which `resolveRowClickAction` picks on the real table, is no button. */
  table(options: JsonWritableObject): void {
    const actions = fieldsOf(options.rowActions);
    const pages = fieldsOf(options.formPages);
    const own = (
      key: keyof typeof TABLE_LABELS,
      href: Field,
    ): Exit | undefined => {
      const action = actions[key];
      const isOn = isFields(action)
        ? action.isEnabled !== false
        : action === true;
      return isOn
        ? {
            page: pageOf(href),
            label: fieldsOf(action).label ?? TABLE_LABELS[key],
          }
        : undefined;
    };
    const add = own("add", pages.new);
    const edit = own("edit", pages.edit);
    const details = own("details", pages.view);
    const custom = entriesOf(actions.custom).map((action) => ({
      ...buttonOf(action),
      isDefault: action.isDefault === true,
    }));
    const clicked =
      options.rowClick === "none"
        ? undefined
        : (custom.find((action) => action.isDefault) ?? edit ?? details);
    if (clicked?.page !== undefined) this.rows.add(clicked.page);
    for (const form of [add, edit]) {
      if (form?.page !== undefined) this.forms.add(form.page);
    }
    for (const action of [add, edit, details, ...custom]) {
      if (action && action !== clicked) this.button(action);
    }
  }

  /** The buttons a block's options list, at any depth. */
  options(value: Field): void {
    if (Array.isArray(value)) {
      for (const entry of value) this.options(entry);
    } else if (isFields(value)) {
      for (const [key, entry] of Object.entries(value)) {
        if (BUTTON_LISTS.has(key))
          for (const button of entriesOf(entry)) this.button(buttonOf(button));
        this.options(entry);
      }
    }
  }

  /** The links of a sketch, each a button named by its words, unless they are the entries of a list: in a row or a list item, or with different words for one page. */
  sketch(html: Field): void {
    if (!isString(html) || !html.includes("<a")) return;
    const links = [
      ...new DOMParser()
        .parseFromString(html, "text/html")
        .querySelectorAll("a[href]"),
    ].map((link) => ({
      page: pageOf(link.getAttribute("href") ?? undefined),
      label: link.textContent.replaceAll(/\s+/g, " ").trim(),
      isEntry: link.closest(SKETCH_ENTRIES) !== null,
    }));
    for (const [page, group] of groupBy(links, (link) => link.page)) {
      const labels = new Set(group.map(({ label }) => label));
      const isList = labels.size > 1 || group.some(({ isEntry }) => isEntry);
      if (!isList) group.slice(0, 1).forEach((link) => this.button(link));
      else if (page !== undefined) this.rows.add(page);
    }
  }

  node({ type, options, children }: PreviewNode): void {
    if (type === SKETCH_NODE_TYPE) {
      this.sketch(options?.html);
      return;
    }
    if (isFields(options?.rowActions)) this.table(options);
    this.options(options);
    for (const child of children ?? []) this.node(child);
  }
}

/**
 * How `page` leads to other pages: the labels of the buttons of its header,
 * its blocks and its sketches, and what its tables' rows and forms open. A
 * link that is neither, such as a tile of a grid of links, is in none.
 */
export function pageExits(
  page: Pick<MockupPageState, "headerActions" | "tree">,
): PageExits {
  const exits = new ExitsWalk();
  for (const { label, target } of page.headerActions ?? [])
    exits.button({ page: pageOf(target?.url), label });
  for (const node of page.tree) exits.node(node);
  return exits;
}

/** Whether a block of `tree` is a form that writes, not one that shows a row read-only. */
export function hasWritingForm(tree: readonly PreviewNode[]): boolean {
  return tree.some(
    ({ type, options, children }) =>
      type === "Form" ||
      (type === "ResourceForm" && options?.mode !== "view") ||
      hasWritingForm(children ?? []),
  );
}
