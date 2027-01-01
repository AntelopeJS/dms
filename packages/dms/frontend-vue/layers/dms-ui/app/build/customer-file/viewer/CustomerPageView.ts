import {
  computed,
  defineComponent,
  h,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  type SetupContext,
  watch,
} from "vue";
import { ZOOM_STEP } from "../../../components/flow-canvas/canvasCamera";
import {
  OVERVIEW_FRAME_WIDTH,
  OVERVIEW_MIN_HEIGHT,
} from "../../utils/mockupOverview";
import { detach } from "../../composables/detach";
import type { CustomerComment } from "../customerComments";
import { type CustomerPage, fillText } from "../customerFile";
import type { CustomerTexts } from "../customerTexts";
import { zoomControls } from "./controls";
import { cursorMarks } from "./cursors";
import { FileImage } from "./images";

const FIT_MARGIN_PX = 32;

const PAGE_ZOOM = { min: 0.1, max: 3 } as const;

/** A comment with its number, which its pin, its entry in the list and the mail all show. */
export interface NumberedComment extends CustomerComment {
  number: number;
  /** Who wrote it, when another member did on the staging Studio: it is read only. */
  author?: string;
}

const clamp = (value: number, least: number, most: number) =>
  Math.min(most, Math.max(least, value));

/** Where a click pins a comment on the page. */
export type PinPlace = Pick<CustomerComment, "x" | "y">;

/** What the page view offers besides a click: a comment pinned in the middle of what shows, for a reader who points at nothing. */
export interface PageViewActions {
  pinInView: () => void;
}

interface PageViewProps {
  page: CustomerPage;
  /** The comments on this page. */
  comments: readonly NumberedComment[];
  /** The comment being written or read, whose pin stands out and stays in view. */
  current: string | undefined;
  /** A version sent before is shown: it takes no comment. */
  isReadOnly: boolean;
  texts: CustomerTexts;
}

interface PageViewEvents {
  pin: (place: PinPlace) => void;
  pick: (comment: string) => void;
}

interface PinOptions {
  /** The height of the page. */
  height: number;
  isCurrent: boolean;
  texts: CustomerTexts;
  onPick: () => void;
}

function pinButton(
  { id, number, x, y }: NumberedComment,
  { height, isCurrent, texts, onPick }: PinOptions,
) {
  return h(
    "button",
    {
      key: id,
      type: "button",
      class: "cf-pin",
      style: {
        left: `${(x / OVERVIEW_FRAME_WIDTH) * 100}%`,
        top: `${(y / height) * 100}%`,
      },
      "aria-label": fillText(texts.comment_label, { number }),
      "data-comment": id,
      "data-current": isCurrent ? "" : undefined,
      onClick: (event: MouseEvent) => {
        event.stopPropagation();
        onPick();
      },
    },
    h("span", number),
  );
}

/**
 * One page of the mockup, as wide as the room there is until it is zoomed. A
 * click pins a comment where it lands, and a pin opens its comment, except on
 * a version sent before. A zoom keeps the point in the middle of the room
 * there.
 */
export const CustomerPageView = defineComponent(
  (props: PageViewProps, { emit, expose }: SetupContext<PageViewEvents>) => {
    const scroller = ref<HTMLElement>();
    const sheet = ref<HTMLElement>();
    const room = ref<number>(OVERVIEW_FRAME_WIDTH);
    const chosen = ref<number>();
    const height = computed(
      () => props.page.picture?.height ?? OVERVIEW_MIN_HEIGHT,
    );
    const zoom = computed(
      () =>
        chosen.value ??
        clamp(
          (room.value - FIT_MARGIN_PX) / OVERVIEW_FRAME_WIDTH,
          PAGE_ZOOM.min,
          1,
        ),
    );

    const observer = new ResizeObserver(([entry]) => {
      if (entry?.contentRect.width) room.value = entry.contentRect.width;
    });
    onMounted(() => {
      if (scroller.value) observer.observe(scroller.value);
    });
    onBeforeUnmount(() => observer.disconnect());

    async function zoomTo(next: number | undefined): Promise<void> {
      const view = scroller.value;
      const before = zoom.value;
      const middle = view && {
        x: (view.scrollLeft + view.clientWidth / 2) / before,
        y: (view.scrollTop + view.clientHeight / 2) / before,
      };
      chosen.value = next && clamp(next, PAGE_ZOOM.min, PAGE_ZOOM.max);
      await nextTick();
      if (!view || !middle) return;
      view.scrollLeft = middle.x * zoom.value - view.clientWidth / 2;
      view.scrollTop = middle.y * zoom.value - view.clientHeight / 2;
    }

    function pinAt(client: { x: number; y: number }): void {
      const box = sheet.value?.getBoundingClientRect();
      if (!box?.width || !box.height) return;
      const across = clamp((client.x - box.left) / box.width, 0, 1);
      const down = clamp((client.y - box.top) / box.height, 0, 1);
      emit("pin", {
        x: Math.round(across * OVERVIEW_FRAME_WIDTH),
        y: Math.round(down * height.value),
      });
    }

    const pinInView: PageViewActions["pinInView"] = () => {
      const view = scroller.value?.getBoundingClientRect();
      if (view) {
        pinAt({ x: view.left + view.width / 2, y: view.top + view.height / 2 });
      }
    };
    expose({ pinInView });

    watch(
      () => props.page.id,
      () => {
        chosen.value = undefined;
        scroller.value?.scrollTo(0, 0);
      },
    );
    const showCurrent = () =>
      sheet.value
        ?.querySelector("[data-current]")
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    watch(() => [props.current, props.page.id], showCurrent, { flush: "post" });
    onMounted(showCurrent);

    return () =>
      h("div", { class: "cf-stage" }, [
        h("div", { ref: scroller, class: "cf-page", tabindex: -1 }, [
          h(
            "div",
            {
              ref: sheet,
              class: "cf-sheet",
              style: {
                width: `${OVERVIEW_FRAME_WIDTH * zoom.value}px`,
                height: `${height.value * zoom.value}px`,
              },
              "data-sheet": props.page.id,
              "data-read-only": props.isReadOnly ? "" : undefined,
              onClick: (event: MouseEvent) => {
                if (!props.isReadOnly) {
                  pinAt({ x: event.clientX, y: event.clientY });
                }
              },
            },
            [
              props.page.picture
                ? h(FileImage, {
                    key: props.page.picture.full,
                    image: props.page.picture.full,
                    alt: props.page.title,
                    isEager: true,
                  })
                : h("p", { class: "cf-sheet-blank" }, props.texts.no_picture),
              props.comments.map((comment) =>
                pinButton(comment, {
                  height: height.value,
                  isCurrent: props.current === comment.id,
                  texts: props.texts,
                  onPick: () => emit("pick", comment.id),
                }),
              ),
              cursorMarks(props.page.id, height.value, props.texts),
            ],
          ),
        ]),
        zoomControls({
          zoom: zoom.value,
          texts: props.texts,
          step: (direction) =>
            detach(zoomTo(zoom.value * ZOOM_STEP ** direction)),
          fit: () => detach(zoomTo(undefined)),
        }),
      ]);
  },
  {
    name: "CustomerPageView",
    props: {
      page: { type: Object, required: true },
      comments: { type: Array, required: true },
      current: String,
      isReadOnly: { type: Boolean, required: true },
      texts: { type: Object, required: true },
    },
    emits: ["pin", "pick"],
  },
);
