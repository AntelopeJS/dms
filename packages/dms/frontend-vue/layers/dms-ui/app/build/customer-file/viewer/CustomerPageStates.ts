import { h, type VNode } from "vue";
import {
  OVERVIEW_FRAME_WIDTH,
  OVERVIEW_MIN_HEIGHT,
  type OverviewFrame,
} from "../../utils/mockupOverview";
import { type CustomerPage, fillText } from "../customerFile";
import type { CustomerTexts } from "../customerTexts";
import { button } from "./controls";
import { icon } from "./icons";
import { FileImage } from "./images";

const stop = (event: Event) => event.stopPropagation();

/** The picture of a page in small, read once it comes near the screen and while it is not drawn too small to read, or the words that say it has none. */
export function thumbnail(
  page: CustomerPage,
  texts: CustomerTexts,
  isTooSmall = false,
) {
  return page.picture
    ? h(FileImage, {
        key: page.picture.thumbnail,
        image: page.picture.thumbnail,
        alt: "",
        isTooSmall,
      })
    : h("span", { class: "cf-frame-blank" }, texts.no_picture);
}

interface StatesOptions {
  frame: OverviewFrame;
  page: CustomerPage;
  isOpen: boolean;
  /** How many comments each page or state has, by its id. */
  counts: ReadonlyMap<string, number>;
  texts: CustomerTexts;
  /** Unfolds the states, or folds them when they are open. */
  toggle: () => void;
  open: (state: string) => void;
  /** The pins of the comments on a state, drawn `height` tall at the desktop width, as marks: the state's picture is a button. */
  pinsOn: (state: string, height: number, isMark: true) => VNode[];
}

/** A state's picture at its page's proportions, its top in view, with the pins on it: a click on it with the Comment tool places a comment there. */
function statePage(
  state: CustomerPage,
  texts: CustomerTexts,
  pinsOn: StatesOptions["pinsOn"],
) {
  const height = state.picture?.height ?? OVERVIEW_MIN_HEIGHT;
  return h(
    "span",
    {
      class: "cf-state-page",
      style: { aspectRatio: `${OVERVIEW_FRAME_WIDTH} / ${height}` },
      "data-page": state.id,
    },
    [thumbnail(state, texts), pinsOn(state.id, height, true)],
  );
}

function statesTray(
  page: CustomerPage,
  states: readonly CustomerPage[],
  { texts, toggle, open, pinsOn }: StatesOptions,
) {
  const heading = fillText(texts.states_of, { title: page.title });
  return h(
    "section",
    {
      class: "cf-states-tray",
      "aria-label": heading,
      "data-states-tray": page.id,
      onPointerdown: stop,
      onWheel: stop,
    },
    [
      h("header", { class: "cf-states-head" }, [
        h("h2", heading),
        button({
          label: texts.states_close,
          icon: "close",
          isIconOnly: true,
          onClick: toggle,
        }),
      ]),
      h(
        "ul",
        { class: "cf-states-list" },
        states.map((state) =>
          h("li", { key: state.id }, [
            h(
              "button",
              {
                type: "button",
                class: "cf-state",
                "aria-label": fillText(texts.open_page, { title: state.title }),
                "data-state": state.id,
                onClick: () => open(state.id),
              },
              [
                h("span", { class: "cf-state-picture" }, [
                  statePage(state, texts, pinsOn),
                ]),
                h("span", { class: "cf-state-title" }, state.title),
              ],
            ),
          ]),
        ),
      ),
    ],
  );
}

/**
 * Under a page of the diagram that has states, the badge with their count
 * and the comments on them, and once it is pressed the pictures of the states below the page, over the
 * diagram and without moving it. Nothing for a page without states.
 */
export function pageStates(options: StatesOptions) {
  const { frame, page, isOpen, counts, texts, toggle } = options;
  const states = page.states ?? [];
  if (states.length === 0) return undefined;
  const comments = states.reduce(
    (sum, state) => sum + (counts.get(state.id) ?? 0),
    0,
  );
  const { rect } = frame;
  return h(
    "div",
    {
      key: `${frame.id}~states`,
      class: ["cf-states", isOpen && "cf-states-open"],
      style: { left: `${rect.x}px`, top: `${rect.y + rect.height}px` },
    },
    [
      h(
        "button",
        {
          type: "button",
          class: "cf-states-badge",
          "aria-expanded": isOpen,
          "data-states": frame.id,
          onPointerdown: stop,
          onClick: toggle,
        },
        [
          icon("stack"),
          fillText(
            states.length === 1 ? texts.states_one : texts.states_other,
            {
              count: states.length,
            },
          ),
          comments > 0 &&
            h("span", { class: "cf-count" }, [icon("comment"), comments]),
        ],
      ),
      isOpen && statesTray(page, states, options),
    ],
  );
}
