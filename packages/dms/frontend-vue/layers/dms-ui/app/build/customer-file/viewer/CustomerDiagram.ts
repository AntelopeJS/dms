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
import { zoomControls } from "./controls";
import { cursorMarks } from "./cursors";
import { pageStates, thumbnail } from "./CustomerPageStates";
import { icon } from "./icons";
import { IMAGE_SCREEN } from "./images";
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

interface DiagramProps {
  diagram: Diagram;
  pages: ReadonlyMap<string, CustomerPage>;
  /** How many comments each page has, by its id. */
  counts: ReadonlyMap<string, number>;
  texts: CustomerTexts;
}

interface DiagramEvents {
  open: (page: string) => void;
}

/**
 * Every page of the mockup side by side, with the arrows between them, as the
 * Studio's Overview lays them out. A click on a page, or
 * Enter on the one the Tab key reached, opens it. Under a page with states, a
 * badge with their count unfolds them below the page, over the diagram and
 * without moving it; from far away the badges hide, since a row's would
 * overlap.
 */
export const CustomerDiagram = defineComponent(
  (props: DiagramProps, { emit }: SetupContext<DiagramEvents>) => {
    const viewport = ref<HTMLElement>();
    provide(IMAGE_SCREEN, viewport);
    const opened = ref<string>();
    const { camera, isDragging, fit, step, reveal, listeners } =
      useDiagramCamera(viewport, () => framesBounds(props.diagram.frames));

    const world = computed(() => {
      const { x, y, zoom } = camera.value;
      return {
        transform: `translate(${x}px, ${y}px) scale(${zoom})`,
        "--cf-line": `${1 / zoom}px`,
        "--cf-label-scale": String(Math.min(1 / zoom, ARROW_LABEL_MAX_SCALE)),
        "--cf-title-scale": String(frameTitleScale(zoom)),
        "--cf-badge-scale": String(1 / zoom),
      };
    });

    const sectionStyle = ({ x, y, width }: CustomerSection) => {
      const scale = sectionLabelScale(camera.value.zoom);
      return {
        left: `${x}px`,
        top: `${y}px`,
        width: `${width / scale}px`,
        transform: `scale(${scale}) translateY(-100%)`,
      };
    };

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
      const isTooSmall =
        props.diagram.frames.length > PICTURES_AT_ANY_SIZE &&
        camera.value.zoom * OVERVIEW_FRAME_WIDTH < PICTURE_MIN_PX;
      return h("div", { class: "cf-stage" }, [
        h(
          "div",
          {
            ref: viewport,
            class: ["cf-diagram", isDragging.value && "cf-diagram-dragged"],
            role: "group",
            "aria-label": props.texts.diagram,
            ...listeners,
          },
          h("div", { class: "cf-world", style: world.value }, [
            arrowLines(props.diagram.arrows),
            props.diagram.frames.map((each) => frame(each, isTooSmall)),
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
                    texts: props.texts,
                    toggle: () => {
                      opened.value =
                        opened.value === frame.id ? undefined : frame.id;
                    },
                    open: (state) => emit("open", state),
                  })
                );
              }),
            props.diagram.sections.map((section) =>
              h(
                "h2",
                { class: "cf-section", style: sectionStyle(section) },
                section.text,
              ),
            ),
            arrowLabels(props.diagram.arrows),
          ]),
        ),
        zoomControls({
          zoom: camera.value.zoom,
          texts: props.texts,
          step,
          fit,
        }),
      ]);
    };
  },
  {
    name: "CustomerDiagram",
    props: {
      diagram: { type: Object, required: true },
      pages: { type: Map, required: true },
      counts: { type: Map, required: true },
      texts: { type: Object, required: true },
    },
    emits: ["open"],
  },
);
