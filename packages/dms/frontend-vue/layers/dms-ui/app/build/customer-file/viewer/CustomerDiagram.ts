import {
  computed,
  defineComponent,
  h,
  provide,
  ref,
  type SetupContext,
} from "vue";
import { rectStyle } from "../../utils/blockPreviewRects";
import {
  framesBounds,
  frameTitleScale,
  OVERVIEW_FRAME_WIDTH,
  OVERVIEW_MIN_HEIGHT,
  sectionLabelScale,
  showsStateBadges,
} from "../../utils/mockupOverview";
import {
  ARROW_LABEL_MAX_SCALE,
  arrowPath,
} from "../../utils/mockupOverviewArrows";
import type {
  CustomerDiagram as Diagram,
  CustomerPage,
  CustomerArrow,
  CustomerSection,
} from "../customerFile";
import { fillText } from "../customerFile";
import type { CustomerTexts } from "../customerTexts";
import { canvasStage } from "./canvasChrome";
import { canvasListeners, type FileTool, useZoomKeys } from "./canvasTool";
import { cursorMarks } from "./cursors";
import { pageStates, thumbnail } from "./CustomerPageStates";
import { type NumberedComment, pinLayer, pinsByPage } from "./CustomerPageView";
import { icon } from "./icons";
import { IMAGE_SCREEN } from "./images";
import type { PagePoint } from "./pagePoint";
import { useDiagramCamera } from "./useDiagramCamera";

const HEAD_ID = "cf-arrow-head";

/** The least width a page of a large diagram is drawn on the screen with its picture: smaller, nothing on it reads, and hundreds of pages zoomed out read none of their pictures. */
const PICTURE_MIN_PX = 120;

/** The most pages a diagram draws with their pictures however small: a phone holds that many decoded. */
const PICTURES_AT_ANY_SIZE = 60;

function arrowLines(arrows: readonly CustomerArrow[]) {
  return h("svg", { class: "cf-arrows", "aria-hidden": "true" }, [
    h("defs", [
      h(
        "marker",
        {
          id: HEAD_ID,
          viewBox: "0 0 10 10",
          refX: 9,
          refY: 5,
          markerWidth: 6,
          markerHeight: 6,
          orient: "auto-start-reverse",
        },
        h("path", { d: "M 0 0 L 10 5 L 0 10 z" }),
      ),
    ]),
    arrows.map((arrow) =>
      h("path", {
        class: ["cf-arrow", `cf-arrow-${arrow.kind}`],
        d: arrowPath(arrow.points),
        "marker-end": `url(#${HEAD_ID})`,
        "marker-start": arrow.isTwoWay ? `url(#${HEAD_ID})` : undefined,
        "data-arrow": `${arrow.from}>${arrow.to}`,
      }),
    ),
  ]);
}

function sectionStyle({ x, y, width }: CustomerSection, zoom: number) {
  const scale = sectionLabelScale(zoom);
  return {
    left: `${x}px`,
    top: `${y}px`,
    width: `${width / scale}px`,
    transform: `scale(${scale}) translateY(-100%)`,
  };
}

function arrowLabels(arrows: readonly CustomerArrow[]) {
  return arrows.map(
    ({ label }) =>
      label &&
      h(
        "span",
        {
          class: "cf-arrow-label",
          style: { left: `${label.at.x}px`, top: `${label.at.y}px` },
          "aria-hidden": "true",
        },
        label.text,
      ),
  );
}

/** What a canvas of the file draws besides its pages, and how it is driven. */
export interface CanvasProps {
  /** Every page and state of the file, by id, in the version shown. */
  pages: ReadonlyMap<string, CustomerPage>;
  /** How many comments each page or state has, by its id. */
  counts: ReadonlyMap<string, number>;
  /** The comments whose pins the pages show: none on a version sent before. */
  comments: readonly NumberedComment[];
  /** The comment being written or read, whose pin stands out. */
  currentComment: string | undefined;
  tool: FileTool;
  /** Whether the Comment tool places comments: not on an older version. */
  canComment: boolean;
  texts: CustomerTexts;
}

/** What a canvas of the file tells: a page to open, a comment placed on a page with the Comment tool, a pin picked. */
export interface CanvasEvents {
  open: (page: string) => void;
  pin: (point: PagePoint) => void;
  pick: (comment: string) => void;
}

/** The props every canvas of the file declares. */
export const CANVAS_PROPS = {
  pages: { type: Map, required: true },
  counts: { type: Map, required: true },
  comments: { type: Array, required: true },
  currentComment: String,
  tool: { type: Object, required: true },
  canComment: { type: Boolean, required: true },
  texts: { type: Object, required: true },
} as const;

/** The height of a page or state of `pages`, drawn at the desktop width. */
export const heightIn =
  (pages: ReadonlyMap<string, CustomerPage>) => (page: string) =>
    pages.get(page)?.picture?.height ?? OVERVIEW_MIN_HEIGHT;

interface DiagramProps extends CanvasProps {
  diagram: Diagram;
  /** Whether All pages shows: the diagram stays drawn under a page open or another tab, and takes no key then. */
  isShown: boolean;
}

/**
 * Every page of the mockup side by side, with the arrows between them, as the
 * Studio's Overview lays them out, on its dot grid, with the Studio's toolbar
 * and minimap. With Select, a click on a page, or Enter on the one the Tab
 * key reached, opens it; with Hand, a click opens nothing; with Comment, a
 * click places a comment at that point. Each page shows the pins of its
 * comments. Under a page with states, a badge with their count unfolds them
 * below the page, over the diagram and without moving it; from far away the
 * badges hide, since a row's would overlap.
 */
export const CustomerDiagram = defineComponent(
  (props: DiagramProps, { emit }: SetupContext<CanvasEvents>) => {
    const viewport = ref<HTMLElement>();
    provide(IMAGE_SCREEN, viewport);
    const opened = ref<string>();
    const view = useDiagramCamera(viewport, () =>
      framesBounds(props.diagram.frames),
    );
    const { camera, reveal } = view;
    const heightOf = computed(() => heightIn(props.pages));
    const listeners = canvasListeners(view, props.tool, heightOf, (point) =>
      emit("pin", point),
    );
    useZoomKeys(view, () => props.isShown);

    const scales = computed(() => {
      const { zoom } = camera.value;
      return {
        "--cf-label-scale": String(Math.min(1 / zoom, ARROW_LABEL_MAX_SCALE)),
        "--cf-title-scale": String(frameTitleScale(zoom)),
      };
    });

    const frame = (
      { id, rect }: Diagram["frames"][number],
      isTooSmall: boolean,
    ) => {
      const page = props.pages.get(id);
      if (!page) return undefined;
      const count = props.counts.get(id);
      return h(
        "button",
        {
          key: id,
          type: "button",
          class: "cf-frame",
          style: rectStyle(rect),
          "aria-label": fillText(props.texts.open_page, { title: page.title }),
          "data-page": id,
          onClick: () => emit("open", id),
          onFocus: (event: FocusEvent) => {
            const { target } = event;
            if (target instanceof Element && target.matches(":focus-visible")) {
              reveal(rect);
            }
          },
        },
        [
          h("span", { class: "cf-frame-title" }, [
            h("span", { class: "cf-frame-name" }, page.title),
            count && h("span", { class: "cf-count" }, [icon("comment"), count]),
          ]),
          thumbnail(page, props.texts, isTooSmall),
          cursorMarks(id, rect.height, props.texts),
        ],
      );
    };

    return () => {
      const { tool, texts } = props;
      const isTooSmall =
        props.diagram.frames.length > PICTURES_AT_ANY_SIZE &&
        camera.value.zoom * OVERVIEW_FRAME_WIDTH < PICTURE_MIN_PX;
      const pinsOn = props.isShown
        ? pinsByPage(props.comments, props.currentComment, texts, (id) =>
            emit("pick", id),
          )
        : () => [];
      return canvasStage(
        {
          viewport,
          view,
          listeners,
          tool,
          canComment: props.canComment,
          texts,
          label: texts.diagram,
          frames: props.diagram.frames,
          scales: scales.value,
          isHidden: !props.isShown,
        },
        [
          arrowLines(props.diagram.arrows),
          props.diagram.frames.map((each) => frame(each, isTooSmall)),
          props.diagram.frames.map(({ id, rect }) =>
            pinLayer(id, rect, pinsOn(id, heightOf.value(id))),
          ),
          showsStateBadges(camera.value.zoom) &&
            props.diagram.frames.map((frame) => {
              const page = props.pages.get(frame.id);
              return (
                page &&
                pageStates({
                  frame,
                  page,
                  isOpen: opened.value === frame.id,
                  counts: props.counts,
                  texts,
                  toggle: () => {
                    opened.value =
                      opened.value === frame.id ? undefined : frame.id;
                  },
                  open: (state) => emit("open", state),
                  pinsOn,
                })
              );
            }),
          props.diagram.sections.map((section) =>
            h(
              "h2",
              {
                class: "cf-section",
                style: sectionStyle(section, camera.value.zoom),
              },
              section.text,
            ),
          ),
          arrowLabels(props.diagram.arrows),
        ],
      );
    };
  },
  {
    name: "CustomerDiagram",
    props: {
      ...CANVAS_PROPS,
      diagram: { type: Object, required: true },
      isShown: { type: Boolean, required: true },
    },
    emits: ["open", "pin", "pick"],
  },
);
