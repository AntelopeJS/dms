import { useDocumentVisibility } from "@vueuse/core";
import {
  computed,
  onBeforeUnmount,
  shallowRef,
  watch,
  watchEffect,
  type Ref,
} from "vue";
import type { JsonValue } from "../../../../../dms-core/app/types/json";
import { mockupEndpoint, type MockupPageState } from "../../utils/mockup";
import {
  builtPageId,
  type BuiltPageMissing,
  builtPageState,
  MOCKUP_BUILT_SUFFIX,
  parseBuiltPage,
  sourceOfBuiltPage,
} from "../../utils/mockupBuiltPage";
import {
  type CapturedLayout,
  captureKey,
  type PageCapture,
  shownCapture,
} from "../../utils/mockupCaptures";
import { assignSlots, OVERVIEW_MIN_HEIGHT } from "../../utils/mockupOverview";
import { pageDrawing, type PageDrawing } from "../../utils/mockupPageDrawing";
import type { OverviewReport } from "./useMockupOverview";
import type { MockupWorkbench } from "./useMockupWorkbench";

/** How many pages are drawn at once, each in an iframe of its own. */
const LIVE_FRAMES = 4;

/** The image of a page: current when `ready`; else the last one there was, if any, a new one on its way when `pending`. */
export interface BuildPreview {
  status: "ready" | "pending" | "failed" | BuiltPageMissing;
  capture?: PageCapture;
  /** The page the image draws, whose blocks its outlines are found by. */
  page?: MockupPageState;
}

/** What a hidden frame draws to an image. */
export interface BuildDrawing {
  page: MockupPageState;
  drawing: PageDrawing;
  height: number;
}

/** The app's page of a mockup page, read while the page it was built from was at `version`; or why there is none to draw. */
interface BuiltRead {
  version: string | undefined;
  page?: MockupPageState;
  missing?: BuiltPageMissing | "failed";
}

interface BuildPreviewOptions {
  /** Whether the build page is on screen: nothing is drawn while it is not. */
  isShown: Readonly<Ref<boolean>>;
  /** The pages to draw, most wanted first. */
  wanted: Readonly<Ref<readonly string[]>>;
  /** The pages shown beside the app's. */
  compared: Readonly<Ref<ReadonlySet<string>>>;
}

/** A map by page id, replaced on each change, so its readers follow it. */
function usePageMap<Value>() {
  const held = shallowRef<ReadonlyMap<string, Value>>(new Map());
  return {
    get: (id: string): Value | undefined => held.value.get(id),
    entries: () => [...held.value],
    set: (id: string, value: Value): void => {
      held.value = new Map(held.value).set(id, value);
    },
    remove: (id: string): void => {
      if (!held.value.has(id)) return;
      held.value = new Map([...held.value].filter(([key]) => key !== id));
    },
  };
}

/**
 * The app's pages the mockup's are drawn beside, and the image of each. The
 * images show the app's own rows, so they stay in the browser and end with
 * the viewer. A page is read again once the page it was built from changed,
 * but not while a build holds it: its image stays what the app showed before.
 */
function useBuiltPages(workbench: MockupWorkbench) {
  const { name, $authFetch, building, design, previewVariables } = workbench;
  const { canvasScheme: scheme, syncBuild } = workbench;
  const { locale } = useI18n();
  const { processI18n } = useTranslation();
  const reads = usePageMap<BuiltRead>();
  const images = usePageMap<PageCapture>();
  const failures = usePageMap<string>();
  const heights = usePageMap<number>();
  const layouts = new Map<string, Pick<CapturedLayout, "blocks" | "content">>();
  const reading = new Set<string>();
  onBeforeUnmount(() => {
    for (const [, { url }] of images.entries()) URL.revokeObjectURL(url);
  });

  const versionOf = (id: string) =>
    syncBuild.builds.value.get(id)?.relation?.current;
  function isRead(id: string): boolean {
    const read = reads.get(id);
    if (!read) return false;
    return (
      read.version === versionOf(id) ||
      building.run.value?.pages.some((page) => page.id === id) === true
    );
  }

  async function answerOf(
    page: MockupPageState,
  ): Promise<Omit<BuiltRead, "version">> {
    const route = `${MOCKUP_BUILT_SUFFIX}/${encodeURIComponent(page.id)}`;
    const answer = parseBuiltPage(
      await $authFetch<JsonValue>(mockupEndpoint(name, route)),
    );
    if (!answer) return { missing: "failed" };
    return answer.kind === "page"
      ? { page: builtPageState(answer.page, page, processI18n) }
      : { missing: answer.reason };
  }

  function read(page: MockupPageState): void {
    if (isRead(page.id) || reading.has(page.id)) return;
    reading.add(page.id);
    const version = versionOf(page.id);
    const keep = (answer: Omit<BuiltRead, "version">): void => {
      reading.delete(page.id);
      reads.set(page.id, { version, ...answer });
    };
    answerOf(page).then(keep, () => keep({ missing: "failed" }));
  }

  const drawings = computed(() => {
    const written = design.writtenDesign.value;
    if (!written) return new Map<string, PageDrawing>();
    const drawn = { ...written, variables: previewVariables.value };
    return new Map(
      reads.entries().flatMap(([id, { page }]) => {
        if (!page) return [];
        const key = captureKey(page, locale.value, drawn, scheme.value);
        const drawing = pageDrawing({
          scheme: scheme.value,
          key,
          design: written.fingerprint,
          otherKey: undefined,
          isBackground: false,
          needsCapture: images.get(id)?.key !== key && failures.get(id) !== key,
          fixed: written.fixedScheme,
        });
        return [[id, drawing] as const];
      }),
    );
  });

  return {
    read,
    /** Forgets a read or a drawing of the page `id` that failed, so it is tried again. */
    retry: (id: string): void => {
      failures.remove(id);
      if (reads.get(id)?.missing === "failed") reads.remove(id);
    },
    previewOf: (id: string): BuildPreview => {
      const read = reads.get(id);
      if (read?.missing) return { status: read.missing };
      const drawing = drawings.value.get(id);
      const capture = images.get(id);
      const isCurrent = !!drawing && capture?.key === drawing.key;
      const hasFailed = !!drawing && !isCurrent && !drawing.wantsCapture;
      return {
        status: isCurrent ? "ready" : hasFailed ? "failed" : "pending",
        capture,
        page: read?.page,
      };
    },
    drawingOf: (id: string): BuildDrawing | undefined => {
      const page = reads.get(id)?.page;
      const drawing = drawings.value.get(id);
      if (!page || !drawing) return undefined;
      const height = Math.max(heights.get(id) ?? 0, OVERVIEW_MIN_HEIGHT);
      return { page, drawing, height };
    },
    report: (id: string, { height, blocks, content }: OverviewReport): void => {
      if (height !== undefined) heights.set(id, height);
      if (blocks) layouts.set(id, { blocks, content });
    },
    capture: (id: string, key: string, image: Blob): void => {
      const drawing = drawings.value.get(id);
      if (drawing?.key !== key) return;
      const replaced = images.get(id);
      images.set(id, {
        page: id,
        scheme: drawing.scheme,
        key,
        url: URL.createObjectURL(image),
        height: heights.get(id),
        ...layouts.get(id),
      });
      if (replaced) URL.revokeObjectURL(replaced.url);
    },
    captureFailed: failures.set,
  };
}

/**
 * The images of the build page. A page of the mockup shows the capture the
 * Overview keeps of it, or, when it has none that is current, is drawn here
 * in a hidden frame and captured as the Overview would, so no page waits for
 * a visit to the diagram. A page in `compared` also gets the image of the
 * app's page today ({@link useBuiltPages}). The first of `wanted`, the page
 * picked, is drawn before the others, and the app's pages of those others
 * last, read once the last of the mockup's own are in a frame. The hidden
 * frames go once nothing is left to draw.
 */
export function useBuildPreviews(
  workbench: MockupWorkbench,
  { isShown, wanted, compared }: BuildPreviewOptions,
) {
  const { overview, canvasScheme } = workbench;
  const built = useBuiltPages(workbench);
  const visibility = useDocumentVisibility();
  const pages = computed(
    () => new Map(workbench.pages.value.map((page) => [page.id, page])),
  );

  function needsImage(id: string): boolean {
    const key = overview.captureKeys.value.get(id);
    return key !== undefined && overview.needsCapture(id, key);
  }

  const jobs = computed((): string[] => {
    const isDrawing =
      isShown.value &&
      visibility.value !== "hidden" &&
      overview.hasReadCaptures.value;
    if (!isDrawing) return [];
    const own = wanted.value.filter(needsImage);
    const others = wanted.value
      .filter(
        (id) =>
          compared.value.has(id) && built.drawingOf(id)?.drawing.wantsCapture,
      )
      .map(builtPageId);
    const [picked] = wanted.value;
    const isPicked = (id: string) =>
      id === picked || sourceOfBuiltPage(id) === picked;
    const all = [...own, ...others];
    return [...all.filter(isPicked), ...all.filter((id) => !isPicked(id))];
  });

  watchEffect(() => {
    if (!isShown.value) return;
    const [picked, ...others] = wanted.value;
    const hasRoom = others.filter(needsImage).length < LIVE_FRAMES;
    for (const id of wanted.value) {
      const page = pages.value.get(id);
      if (page && compared.value.has(id) && (hasRoom || id === picked)) {
        built.read(page);
      }
    }
  });

  const slots = shallowRef<(string | undefined)[]>([]);
  const booted = shallowRef<ReadonlySet<number>>(new Set());
  watch(
    [jobs, booted],
    () => {
      if (jobs.value.length === 0) {
        slots.value = [];
        if (booted.value.size > 0) booted.value = new Set();
        return;
      }
      const capacity = Math.min(LIVE_FRAMES, booted.value.size + 1);
      slots.value = assignSlots(slots.value, jobs.value, capacity);
    },
    { immediate: true },
  );

  function drawingOf(job: string): BuildDrawing | undefined {
    const source = sourceOfBuiltPage(job);
    if (source !== undefined) return built.drawingOf(source);
    const page = pages.value.get(job);
    return (
      page && {
        page,
        drawing: overview.drawingOf(job, false),
        height: overview.heightOf(job) ?? OVERVIEW_MIN_HEIGHT,
      }
    );
  }

  function route<Rest extends readonly unknown[]>(
    own: (id: string, ...rest: Rest) => void,
    other: (id: string, ...rest: Rest) => void,
  ) {
    return (id: string, ...rest: Rest): void => {
      const source = sourceOfBuiltPage(id);
      if (source === undefined) own(id, ...rest);
      else other(source, ...rest);
    };
  }

  return {
    /** What each hidden frame draws; none for one with nothing to draw. */
    drawings: computed(() =>
      slots.value.map((job) =>
        job === undefined ? undefined : drawingOf(job),
      ),
    ),
    booted: (slot: number): void => {
      if (booted.value.has(slot)) return;
      booted.value = new Set(booted.value).add(slot);
    },
    report: route(overview.report, built.report),
    capture: route(overview.capture, built.capture),
    captureFailed: route(overview.captureFailed, built.captureFailed),
    retry: built.retry,
    /** The image of a page of the mockup. */
    after: (id: string): BuildPreview => {
      const key = overview.captureKeys.value.get(id);
      const capture = shownCapture(
        overview.captures.value,
        id,
        canvasScheme.value,
        key,
      );
      const isCurrent = key !== undefined && capture?.key === key;
      const isPending =
        key === undefined || !overview.hasReadCaptures.value || needsImage(id);
      return {
        status: isCurrent ? "ready" : isPending ? "pending" : "failed",
        capture,
        page: pages.value.get(id),
      };
    },
    /** The image of the app's page the page `id` of the mockup copies or extends. */
    before: built.previewOf,
  };
}

export type BuildPreviews = ReturnType<typeof useBuildPreviews>;
