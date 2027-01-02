import { h } from "vue";
import {
  type CustomerFileData,
  type CustomerPage,
  fillText,
} from "../customerFile";
import { button, tabButton } from "./controls";

/** What the file shows while no page is open: the flows, every page, or the questions. */
export type FileMode = "flows" | "pages" | "questions";

interface HeaderOptions {
  /** The number of the version sent before that is shown; none for this file's own. */
  version: number | undefined;
  /** How many comments there are, in words. */
  comments: string;
  /** How many of their earlier comments the team replied to, in words; none when it replied to none. */
  replies: string | undefined;
  isListOpen: boolean;
  canSend: boolean;
  /** Shown live on the staging Studio, which saves the comments as they change: no button sends them. */
  isLive: boolean;
  onVersion: (number: number | undefined) => void;
  onComments: () => void;
  onSend: () => void;
}

/** The versions the file shows: its own, then each sent before, newest first. */
function versionPicker(file: CustomerFileData, options: HeaderOptions) {
  const { texts } = file;
  const own = "latest";
  return h("label", { class: "cf-version" }, [
    h("span", { class: "cf-hidden" }, texts.version_label),
    h(
      "select",
      {
        value: options.version === undefined ? own : String(options.version),
        "data-version-picker": "",
        onChange: ({ target }: Event) => {
          if (!(target instanceof HTMLSelectElement)) return;
          options.onVersion(
            target.value === own ? undefined : Number(target.value),
          );
        },
      },
      [
        h(
          "option",
          { value: own },
          file.version === undefined
            ? texts.version_current
            : fillText(texts.version_latest, { number: file.version }),
        ),
        ...file.versions.map(({ number, sentOn }) =>
          h(
            "option",
            { key: number, value: String(number) },
            fillText(options.isLive ? texts.version_made : texts.version_sent, {
              number,
              date: sentOn,
            }),
          ),
        ),
      ],
    ),
  ]);
}

/** The version on screen and its day, for the Studio's bar above it, which already names the product and the mockup: the one shared, or the older one `shown`. */
function sharedOn(
  { texts, version, exportedOn: date, versions }: CustomerFileData,
  shown: number | undefined,
) {
  const old = versions.find(({ number }) => number === shown);
  if (old) {
    return fillText(texts.version_made, {
      number: old.number,
      date: old.sentOn,
    });
  }
  return version === undefined
    ? fillText(texts.shared_on, { date })
    : fillText(texts.shared_version_on, { number: version, date });
}

/**
 * The head of the file: the product, the mockup and when it was exported,
 * then the version shown, the comments and the one filled button, which sends
 * them. Shown live on the staging Studio, under its bar, it keeps only the
 * version and the day it was shared, the version picker and the comments.
 */
export function fileHeader(file: CustomerFileData, options: HeaderOptions) {
  const { texts } = file;
  return h("header", { class: "cf-header" }, [
    !options.isLive &&
      h("div", { class: "cf-brand" }, [
        h("span", {
          class: "cf-logo",
          role: "img",
          "aria-label": "AntelopeJS DMS",
        }),
        h("span", { class: "cf-badge" }, "Studio"),
      ]),
    h(
      "div",
      { class: "cf-project" },
      options.isLive
        ? [h("p", sharedOn(file, options.version))]
        : [
            h("h1", file.title),
            h("p", fillText(texts.exported_on, { date: file.exportedOn })),
          ],
    ),
    h("div", { class: "cf-actions" }, [
      file.versions.length > 0 && versionPicker(file, options),
      button({
        label: options.comments,
        icon: "comment",
        look: "outline",
        badge: options.replies,
        isPressed: options.isListOpen,
        onClick: options.onComments,
      }),
      !options.isLive &&
        button({
          label: texts.send,
          icon: "send",
          look: "main",
          isDisabled: !options.canSend,
          onClick: options.onSend,
        }),
    ]),
  ]);
}

interface NavOptions {
  mode: FileMode;
  space: string | undefined;
  /** The page open, among the pages one opens in turn; none while no page is. */
  page?: { inTurn: readonly CustomerPage[]; index: number };
  /** Whether a click on a canvas places a comment: the Comment tool is on. */
  isPlacing: boolean;
  onMode: (mode: FileMode) => void;
  onSpace: (space: string | undefined) => void;
  open: (page: string) => void;
}

/** The way back from the page open, where it is, and the pages before and after it. */
function pageBar(
  { texts }: CustomerFileData,
  { mode, page, open }: NavOptions,
) {
  if (!page) return [];
  const { inTurn, index } = page;
  const step = (label: string, icon: "previous" | "next", to: number) =>
    button({
      label,
      icon,
      isIconOnly: true,
      isDisabled: !inTurn[to],
      onClick: () => open(inTurn[to]?.id ?? ""),
    });
  const back = {
    flows: texts.back_flow,
    pages: texts.back_pages,
    questions: texts.back_questions,
  }[mode];
  const { section, stateOf, title } = inTurn[index] ?? {};
  return [
    button({ label: back, icon: "back", onClick: () => open("") }),
    h("p", { class: "cf-where" }, [
      section && h("span", `${section}, `),
      stateOf && h("span", `${stateOf}, `),
      h("strong", title),
    ]),
    h("div", { class: "cf-steps" }, [
      step(texts.previous_page, "previous", index - 1),
      h("span", `${index + 1} / ${inTurn.length}`),
      step(texts.next_page, "next", index + 1),
    ]),
  ];
}

/** The views of the file, as tabs: the flows and the questions when it has some, and every page. */
function modeTabs(file: CustomerFileData, { mode, onMode }: NavOptions) {
  const { texts } = file;
  const open = file.questions.filter(({ status }) => status === "open").length;
  const questions =
    open > 0 ? `${texts.tab_questions} ${open}` : texts.tab_questions;
  const modes: [FileMode, string][] = [
    ["flows", texts.tab_flows],
    ["pages", texts.tab_pages],
    ["questions", questions],
  ];
  const shown = modes.filter(
    ([value]) =>
      value === "pages" ||
      (value === "flows" ? file.flows : file.questions).length > 0,
  );
  if (shown.length < 2) return undefined;
  return h(
    "div",
    { class: "cf-tabs", role: "tablist", "aria-label": texts.tab_label },
    shown.map(([value, label]) =>
      tabButton(label, mode === value, () => onMode(value)),
    ),
  );
}

/** The spaces of the file, as tabs, while it shows flows or pages; the one space it was exported for, as words. */
function spaceTabs(
  file: CustomerFileData,
  { mode, space, onSpace }: NavOptions,
) {
  const { texts } = file;
  if (mode === "questions") return undefined;
  if (file.space !== undefined) {
    return h(
      "p",
      { class: "cf-space-only" },
      fillText(texts.space_only, { space: file.space.title }),
    );
  }
  if (file.spaces.length === 0) return undefined;
  return h("div", { class: "cf-group" }, [
    h("span", texts.space),
    h("div", { class: "cf-tabs", role: "tablist", "aria-label": texts.space }, [
      tabButton(texts.space_all, space === undefined, () => onSpace(undefined)),
      ...file.spaces.map(({ id, title }) =>
        tabButton(title, space === id, () => onSpace(id)),
      ),
    ]),
  ]);
}

/** What a click does, said in the bar: on the page open or with the Comment tool, it places a comment; on a canvas, it opens a page. */
function hintOf({ texts }: CustomerFileData, options: NavOptions) {
  if (options.page) return texts.hint_page;
  if (options.mode === "questions") return undefined;
  return options.isPlacing ? texts.hint_page : texts.hint_diagram;
}

/** The bar under the head: the views and the spaces, or the way back from the page open, then what a click does. */
export function fileNav(file: CustomerFileData, options: NavOptions) {
  const hint = hintOf(file, options);
  return h("nav", { class: "cf-bar" }, [
    ...(options.page
      ? pageBar(file, options)
      : [modeTabs(file, options), spaceTabs(file, options)]),
    hint && h("p", { class: "cf-hint" }, hint),
  ]);
}
