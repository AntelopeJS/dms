import {
  computed,
  defineComponent,
  h,
  ref,
  type SetupContext,
  watch,
} from "vue";
import type { PreviewRect } from "../../utils/blockPreviewMessages";
import {
  framesBounds,
  frameTitleScale,
  SECTION_LABEL_SCREEN_HEIGHT,
  sectionLabelScale,
  ZONE_LABEL_INSET,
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
import { icon } from "./icons";
import { useDiagramCamera } from "./useDiagramCamera";

const HEAD_ID = "cf-arrow-head";

const boxStyle = ({ x, y, width, height }: PreviewRect) => ({
  left: `${x}px`,
  top: `${y}px`,
  width: `${width}px`,
  height: `${height}px`,
});

/** The box around everything drawn: the zones reach past their pages. */
function drawnBounds({ frames, sections }: Diagram): PreviewRect | undefined {
  const zones = sections.flatMap(({ text, zone }) =>
    zone ? [{ id: text, rect: zone }] : [],
  );
  return framesBounds([...frames, ...zones]);
}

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
 * Studio's Overview lays them out for one grouping. A click on a page, or
 * Enter on the one the Tab key reached, opens it.
 */
export const CustomerDiagram = defineComponent(
  (props: DiagramProps, { emit }: SetupContext<DiagramEvents>) => {
    const viewport = ref<HTMLElement>();
    const { camera, isDragging, fit, step, reveal, listeners } =
      useDiagramCamera(viewport, () => drawnBounds(props.diagram));
    watch(() => props.diagram, fit);

    const world = computed(() => {
      const { x, y, zoom } = camera.value;
      return {
        transform: `translate(${x}px, ${y}px) scale(${zoom})`,
        "--cf-line": `${1 / zoom}px`,
        "--cf-label-scale": String(Math.min(1 / zoom, ARROW_LABEL_MAX_SCALE)),
        "--cf-title-scale": String(frameTitleScale(zoom)),
      };
    });

    const sectionStyle = ({ x, y, width, zone }: CustomerSection) => {
      const most = zone
        ? (y - zone.y) / (SECTION_LABEL_SCREEN_HEIGHT + ZONE_LABEL_INSET)
        : Number.POSITIVE_INFINITY;
      const scale = Math.min(sectionLabelScale(camera.value.zoom), most);
      return {
        left: `${x}px`,
        top: `${y}px`,
        width: `${width / scale}px`,
        transform: `scale(${scale}) translateY(-100%)`,
      };
    };

    const frame = ({ id, rect }: Diagram["frames"][number]) => {
      const page = props.pages.get(id);
      if (!page) return undefined;
      const count = props.counts.get(id);
      return h(
        "button",
        {
          key: id,
          type: "button",
          class: "cf-frame",
          style: boxStyle(rect),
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
          page.picture
            ? h("img", {
                src: page.picture.thumbnail,
                alt: "",
                draggable: false,
                decoding: "async",
              })
            : h("span", { class: "cf-frame-blank" }, props.texts.no_picture),
        ],
      );
    };

    return () =>
      h("div", { class: "cf-stage" }, [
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
            props.diagram.sections.map(
              ({ zone }) =>
                zone && h("div", { class: "cf-zone", style: boxStyle(zone) }),
            ),
            arrowLines(props.diagram.arrows),
            props.diagram.frames.map(frame),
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
