import { h, ref } from "vue";
import { OVERVIEW_FRAME_WIDTH } from "../../utils/mockupOverview";
import type { CustomerTexts } from "../customerTexts";
import { icon } from "./icons";
import { liveCursors } from "./live";

/** How many tones the cursors take turns in, as the stylesheet names them. */
const TONES = 5;

/** The version the file shows, whose cursors alone it draws; none in a file that is not live. */
export const cursorVersion = ref<number>();

/** The tone of the cursor `id`: the same in every tab that draws it. */
const toneOf = (id: string) =>
  Array.from({ length: id.length }, (_, at) => id.charCodeAt(at)).reduce(
    (sum, code) => sum + code,
    0,
  ) % TONES;

/**
 * The other members' cursors on `page`, each placed on its picture `height`
 * tall in the pixels of the desktop width, with the member's name: the page
 * open, or its frame in the diagram or in a flow. None in a file that is not
 * live, and none of another version than the one the file shows.
 */
export function cursorMarks(
  page: string,
  height: number,
  texts: CustomerTexts,
) {
  const version = cursorVersion.value;
  return liveCursors.value.flatMap(({ id, name, x, y, ...cursor }) =>
    version !== undefined &&
    cursor.version === version &&
    cursor.page === page &&
    x !== undefined &&
    y !== undefined &&
    x <= OVERVIEW_FRAME_WIDTH &&
    y <= height
      ? [
          h(
            "span",
            {
              key: `cursor-${id}`,
              class: "cf-cursor",
              style: {
                left: `${(x / OVERVIEW_FRAME_WIDTH) * 100}%`,
                top: `${(y / height) * 100}%`,
              },
              "data-cursor": id,
              "data-tone": toneOf(id),
              "aria-hidden": "true",
            },
            [
              icon("pointer"),
              h("span", { class: "cf-cursor-name" }, name || texts.member),
            ],
          ),
        ]
      : [],
  );
}
