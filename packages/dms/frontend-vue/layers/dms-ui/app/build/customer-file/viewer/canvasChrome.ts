import {
  computed,
  defineComponent,
  h,
  type Ref,
  ref,
  shallowRef,
  type SetupContext,
  type VNode,
  type VNodeArrayChildren,
  withMemo,
} from "vue";
import {
  type CanvasView,
  type ViewportSize,
  zoomPercent,
} from "../../../components/flow-canvas/canvasCamera";
import {
  CANVAS_KEYS,
  COMMENT_KEYS,
} from "../../../components/flow-canvas/canvasKeys";
import {
  MINIMAP_SIZE,
  type MinimapFrame,
  minimapLayout,
  minimapToWorld,
  panToCenter,
} from "../../../components/flow-canvas/canvasMinimap";
import { CANVAS_COVER_ATTRIBUTE } from "../../utils/canvasRoom";
import { dotGridStyle } from "../../utils/dotGrid";
import type { CustomerTexts } from "../customerTexts";
import type { canvasListeners, FileTool } from "./canvasTool";
import { button } from "./controls";
import type { DiagramCamera } from "./useDiagramCamera";

/** What the zoom controls read and drive: the zoom, in steps, back to 100%, and fitted. */
interface ZoomControls {
  zoom: number;
  step: (direction: 1 | -1) => void;
  reset: () => void;
  fit: () => void;
}

/** The chrome is not the canvas: a Ctrl or ⌘ wheel over it zooms neither the canvas nor the browser's page. */
const holdWheel = (event: WheelEvent) => event.preventDefault();

const separator = () =>
  h("span", {
    class: "cf-toolbar-line",
    role: "separator",
    "aria-orientation": "vertical",
  });

/** The zoom out, its level, which goes back to 100%, the zoom in, then the fit, as the Studio's toolbar ends. */
function zoomGroup(zoom: ZoomControls, texts: CustomerTexts) {
  return [
    h("div", { class: "cf-tools", role: "group", "aria-label": texts.zoom }, [
      button({
        label: texts.zoom_out,
        icon: "minus",
        isIconOnly: true,
        tip: {},
        onClick: () => zoom.step(-1),
      }),
      button({
        label: texts.zoom_reset,
        value: `${zoomPercent(zoom.zoom)}%`,
        tip: { keys: CANVAS_KEYS.reset_zoom[0] },
        class: "cf-zoom-level",
        onClick: zoom.reset,
      }),
      button({
        label: texts.zoom_in,
        icon: "plus",
        isIconOnly: true,
        tip: {},
        onClick: () => zoom.step(1),
      }),
    ]),
    separator(),
    button({
      label: texts.fit,
      icon: "fit",
      isIconOnly: true,
      tip: { keys: CANVAS_KEYS.fit_all[0] },
      onClick: zoom.fit,
    }),
  ];
}

const pill = (label: string, children: VNodeArrayChildren) =>
  h(
    "div",
    {
      class: "cf-toolbar",
      role: "toolbar",
      "aria-label": label,
      [CANVAS_COVER_ATTRIBUTE]: "",
      onWheel: holdWheel,
    },
    children,
  );

/** The zoom of a page open, in the look of the canvases' toolbar. */
export function pageToolbar(zoom: ZoomControls, texts: CustomerTexts) {
  return pill(texts.zoom, zoomGroup(zoom, texts));
}

/** What a tool button does: the keys its tip names, its click, and whether it is off. */
interface ChoiceAction {
  keys:
    (typeof CANVAS_KEYS)["pointer_tool" | "hand_tool"] | typeof COMMENT_KEYS;
  onClick: () => void;
  isDisabled?: boolean;
}

interface ToolbarOptions {
  tool: FileTool;
  zoom: ZoomControls;
  /** Whether the version shown takes comments: an older one does not. */
  canComment: boolean;
  texts: CustomerTexts;
}

/**
 * The toolbar of a canvas of the file, at its bottom centre as the Studio's:
 * Select and Hand, the Comment tool, then the zoom out, its level, the zoom in
 * and the fit. The Hand shows on while Space is held. Each tip names the key
 * that does the same.
 */
export function canvasToolbar({
  tool,
  zoom,
  canComment,
  texts,
}: ToolbarOptions) {
  const isHand = tool.isHand.value;
  const isPlacing = tool.isPlacing.value;
  const choice = (
    label: string,
    icon: "select" | "hand" | "comment",
    isOn: boolean,
    { keys, onClick, isDisabled = false }: ChoiceAction,
  ) =>
    button({
      label,
      icon,
      isIconOnly: true,
      isPressed: isOn,
      isDisabled,
      tip: { keys: keys[0] },
      onClick,
    });
  return pill(texts.canvas_tools, [
    h("div", { class: "cf-tools" }, [
      choice(texts.tool_select, "select", !isHand && !isPlacing, {
        keys: CANVAS_KEYS.pointer_tool,
        onClick: () => tool.choose("pointer"),
      }),
      choice(texts.tool_hand, "hand", isHand, {
        keys: CANVAS_KEYS.hand_tool,
        onClick: () => tool.choose("hand"),
      }),
    ]),
    separator(),
    choice(texts.tool_comment, "comment", isPlacing, {
      keys: COMMENT_KEYS,
      onClick: tool.togglePlacing,
      isDisabled: !canComment,
    }),
    separator(),
    ...zoomGroup(zoom, texts),
  ]);
}

interface MinimapProps {
  frames: readonly MinimapFrame[];
  /** Where the canvas looks from. */
  view: CanvasView;
  /** The size of the canvas's viewport. */
  viewport: ViewportSize;
  label: string;
}

/**
 * The Studio's minimap, in the bottom right corner of a canvas: a rectangle
 * for each page or step, and the one of what the canvas shows. A click or a
 * drag on it brings the canvas's middle to the point under the pointer, and
 * it keeps the extent of the view the drag began from until the pointer is
 * up. It hides on a narrow canvas. The rectangles of the pages are drawn
 * once, where they are on the canvas, under one transform that the camera
 * moves: a pan of hundreds of pages rewrites one attribute.
 */
export const CanvasMinimap = defineComponent(
  (
    props: MinimapProps,
    { emit }: SetupContext<{ pan: (dx: number, dy: number) => void }>,
  ) => {
    const surface = ref<SVGSVGElement>();
    const dragging = shallowRef<number>();
    const dragStart = shallowRef<CanvasView>();
    const layout = computed(() =>
      minimapLayout(
        props.frames,
        props.view,
        props.viewport,
        MINIMAP_SIZE,
        dragStart.value,
      ),
    );

    function centerOn(event: PointerEvent): void {
      const box = surface.value?.getBoundingClientRect();
      const at = {
        x: event.clientX - (box?.left ?? 0),
        y: event.clientY - (box?.top ?? 0),
      };
      const move = panToCenter(
        props.view,
        props.viewport,
        minimapToWorld(layout.value, at),
      );
      emit("pan", move.x, move.y);
    }

    function onPointerdown(event: PointerEvent): void {
      if (event.button !== 0) return;
      event.preventDefault();
      surface.value?.setPointerCapture?.(event.pointerId);
      dragging.value = event.pointerId;
      dragStart.value = props.view;
      centerOn(event);
    }

    function onPointerEnd(event: PointerEvent): void {
      if (dragging.value !== event.pointerId) return;
      dragging.value = undefined;
      dragStart.value = undefined;
    }

    const box = ({ x, y, width, height }: MinimapFrame["rect"]) => ({
      x,
      y,
      width,
      height,
    });

    const framesDrawn: VNode[] = [];

    return () => {
      const { scale, origin, extent } = layout.value;
      return h(
        "div",
        {
          class: "cf-minimap",
          style: {
            width: `${MINIMAP_SIZE.width}px`,
            height: `${MINIMAP_SIZE.height}px`,
          },
          [CANVAS_COVER_ATTRIBUTE]: "corner",
          onWheel: holdWheel,
        },
        h(
          "svg",
          {
            ref: surface,
            role: "img",
            "aria-label": props.label,
            width: MINIMAP_SIZE.width,
            height: MINIMAP_SIZE.height,
            onPointerdown,
            onPointermove: (event: PointerEvent) => {
              if (dragging.value === event.pointerId) centerOn(event);
            },
            onPointerup: onPointerEnd,
            onPointercancel: onPointerEnd,
          },
          [
            h(
              "g",
              {
                transform: `translate(${origin.x} ${origin.y}) scale(${scale}) translate(${-extent.x} ${-extent.y})`,
              },
              withMemo(
                [props.frames],
                () =>
                  h(
                    "g",
                    props.frames.map(({ id, rect }) =>
                      h("rect", {
                        key: id,
                        class: "cf-minimap-frame",
                        ...box(rect),
                      }),
                    ),
                  ),
                framesDrawn,
                0,
              ),
            ),
            h("rect", { class: "cf-minimap-view", ...box(layout.value.view) }),
          ],
        ),
      );
    };
  },
  {
    name: "CanvasMinimap",
    props: {
      frames: { type: Array, required: true },
      view: { type: Object, required: true },
      viewport: { type: Object, required: true },
      label: { type: String, required: true },
    },
    emits: ["pan"],
  },
);

interface StageOptions {
  viewport: Ref<HTMLElement | undefined>;
  view: DiagramCamera;
  listeners: ReturnType<typeof canvasListeners>;
  tool: FileTool;
  /** Whether the version shown takes comments: an older one does not. */
  canComment: boolean;
  texts: CustomerTexts;
  label: string;
  /** The pages or steps the minimap draws. */
  frames: readonly MinimapFrame[];
  /** The scales of the world's texts and badges at the camera's zoom, as custom properties. */
  scales: Record<string, string>;
  isHidden?: boolean;
}

/**
 * A canvas of the file: `world` under the camera on the dot grid, the layer
 * the Hand pans with over it, the toolbar and the minimap.
 */
export function canvasStage(options: StageOptions, world: VNodeArrayChildren) {
  const { view, tool, texts } = options;
  const { zoom, x, y } = view.camera.value;
  return h("div", { class: "cf-stage", hidden: options.isHidden }, [
    h(
      "div",
      {
        ref: options.viewport,
        class: [
          "cf-diagram",
          view.isDragging.value && "cf-diagram-dragged",
          tool.isPlacing.value && "cf-diagram-placing",
        ],
        style: dotGridStyle(view.camera.value),
        role: "group",
        "aria-label": options.label,
        ...options.listeners,
      },
      [
        h(
          "div",
          {
            class: "cf-world",
            style: {
              transform: `translate(${x}px, ${y}px) scale(${zoom})`,
              "--cf-line": `${1 / zoom}px`,
              "--cf-badge-scale": String(1 / zoom),
              ...options.scales,
            },
          },
          world,
        ),
        tool.isHand.value && h("div", { class: "cf-pan" }),
      ],
    ),
    canvasToolbar({
      tool,
      zoom: { zoom, step: view.step, reset: view.reset, fit: view.fit },
      canComment: options.canComment,
      texts,
    }),
    h(CanvasMinimap, {
      frames: options.frames,
      view: view.camera.value,
      viewport: view.size.value,
      label: texts.minimap,
      onPan: view.panBy,
    }),
  ]);
}
