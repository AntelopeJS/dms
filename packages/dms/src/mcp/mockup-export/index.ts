import { Logging } from "@antelopejs/interface-core/logging";
import {
  compileSpecWithModules,
  DMS_VERSION,
  type IdentifiedVersion,
  type JsonObject,
  extensionTargets,
  loadForViewer,
  type ModuleContext,
  markSent,
  type MockupName,
  moduleStates,
  type MockupSpec,
  parseSpec,
  parseSpecObject,
  type PictureDigest,
  projectCompile,
  readIdentifiedVersions,
  readSpecText,
  recordDiskText,
  recordOutsideDrawing,
  type SentPicture,
  toJsonObject,
  sealDrawnVersion,
  statePageId,
  unsentReplies,
  versionDigest,
  withSpecLock,
} from "../../mockup";
import { modulesVersion } from "../../store";
import { analyzePages, type PageFacts } from "../mockup-verify/analysis";
import { findOwner } from "../page-verify/accounts";
import type { CaptureControl, CaptureRequest } from "./capture";
import {
  type ExportOutcome,
  type ExportPictures,
  exportJobs,
  type StartedJob,
} from "./jobs";
import { localFrontendDigest } from "./frontend-code";
import { type DrawnWith, pageKeys, servesAsRead } from "./page-keys";
import { drawPictures, type PictureStore } from "./pictures";
import { describeRefusal, planExport } from "./plan";

export * from "./capture";
export * from "./frontend-code";
export * from "./jobs";
export * from "./plan";
export * from "./page-keys";
export * from "./pictures";

/** What an export asks: the mockup, where mockups live, the dashboard to draw it in, and the tenant to draw it as. */
export interface ExportRequest {
  name: MockupName;
  mockupsDir: string;
  /** The dashboard origin, such as `http://localhost:3001`. */
  origin: string;
  /** The id of a tenant of the spec's `fixtures.tenants` to draw every page as, in SaaS mode, which needs a module that provides tenancy, such as saas, installed in the project. Default: the first tenant, when one is. */
  saasTenant?: string;
}

/** What starting an export answers: its job, or why there is none. */
export type ExportStart =
  | ({ ok: true } & StartedJob)
  | {
      ok: false;
      reason: "no_mockup" | "invalid" | "running" | "failed";
      message: string;
    };

type RefusedStart = Extract<ExportStart, { ok: false }>;

interface DrawnExport {
  screens: string[];
  capture: CaptureRequest;
  /** The spec the export draws, which names the version it sends. */
  spec: JsonObject;
  /** The modules the project runs, each as `id@version`, which every page is drawn with. */
  installed: string[];
  /** What the project serves the viewer that draws it, but its frontend code. */
  project: Pick<
    ModuleContext,
    "live" | "settings" | "modulePages" | "moduleComponents"
  >;
  /** The {@link modulesVersion} read before `project` was. */
  modules: number;
  /** The version it draws; absent when no version holds its spec. */
  version?: IdentifiedVersion;
}

/** A state of a page the viewer draws: its name, and whether its tree holds a block. */
interface DrawnState {
  name: string;
  hasBlocks: boolean;
}

/** A page as an export draws it: what it holds, its states, and the space it is in when the spec has spaces. */
type DrawnPage = PageFacts & { states: DrawnState[]; space?: string };

/** What the viewer draws of each page of `spec`, by its id, with its states. */
async function drawnPages(
  { name, mockupsDir }: ExportRequest,
  spec: MockupSpec,
): Promise<ReadonlyMap<string, DrawnPage>> {
  const compiled = await compileSpecWithModules(
    name,
    spec,
    await projectCompile(mockupsDir),
  );
  const byId = new Map(compiled.pages.map((page) => [page.id, page]));
  return new Map(
    analyzePages(spec, compiled).map((page) => {
      const { states = [], space } = byId.get(page.id) ?? {};
      return [
        page.id,
        {
          ...page,
          states: states.map((state) => ({
            name: state.name,
            hasBlocks: state.tree.length > 0,
          })),
          ...(space !== undefined && { space }),
        },
      ];
    }),
  );
}

/**
 * Whether a customer file of the space `space` draws a page: one of that
 * space, or one a flow of that space steps on, so its flows show whole. A
 * flow is in a space when one of its steps is on a page of it or of no space,
 * as the Studio's Flows tab lists it. Every page is drawn without a space.
 */
function inScope(
  pages: ReadonlyMap<string, DrawnPage>,
  flows: MockupSpec["flows"] = [],
  space: string | undefined,
): (page: string) => boolean {
  if (space === undefined) return () => true;
  const isOf = (page: string) => {
    const own = pages.get(page)?.space;
    return own === undefined || own === space;
  };
  const reached = new Set(
    flows.flatMap((flow) => {
      const steps = [
        ...flow.steps,
        ...(flow.branches ?? []).flatMap((branch) => branch.steps),
      ];
      return steps.some((step) => isOf(step.page))
        ? steps.map((step) => step.page)
        : [];
    }),
  );
  return (page) => pages.get(page)?.space === space || reached.has(page);
}

/**
 * `spec.json` of `name` as an export draws it, recorded as a version first
 * when an editor or git changed it, or what draws it did, its design system
 * or a composition it uses, with that version sealed: no write folds into it
 * while the export draws, so the version marked sent once the export ends
 * holds what it drew. Answers that version beside the text, and no text when
 * the mockup has no spec.
 */
function drawnText(
  mockupsDir: string,
  name: MockupName,
): Promise<{ text?: string; version?: IdentifiedVersion }> {
  return withSpecLock(mockupsDir, name, async () => {
    const text = await readSpecText(mockupsDir, name);
    const spec = text === undefined ? undefined : parseSpecObject(text);
    if (text === undefined || !spec) return { text };
    await recordDiskText(mockupsDir, name, text);
    await recordOutsideDrawing(mockupsDir, name, spec);
    const number = await sealDrawnVersion(mockupsDir, name, spec);
    const version = (await readIdentifiedVersions(mockupsDir, name)).find(
      (entry) => entry.version.seq === number,
    );
    return { text, ...(version && { version }) };
  });
}

/**
 * Which pages an export draws, or why it cannot start: each page, then each
 * of its states, under the id {@link statePageId} gives it.
 */
export async function planRequest(
  request: ExportRequest,
  space?: string,
): Promise<({ ok: true } & DrawnExport) | RefusedStart> {
  const { name, mockupsDir } = request;
  const { text, version } = await drawnText(mockupsDir, name);
  if (text === undefined) {
    return {
      ok: false,
      reason: "no_mockup",
      message: `Mockup "${name}" does not exist: no mockups/${name}/spec.json.`,
    };
  }
  const planned = await planCapture(request, text, space);
  return planned.ok && version !== undefined
    ? { ...planned, version }
    : planned;
}

/** Which pages an export of the spec `text` of `request`'s mockup draws, as {@link planRequest} says, or why it cannot. */
export async function planCapture(
  request: ExportRequest,
  text: string,
  space?: string,
): Promise<({ ok: true } & DrawnExport) | RefusedStart> {
  const { name, origin, saasTenant } = request;
  const read = parseSpec(text);
  if (!read.ok) {
    return {
      ok: false,
      reason: "invalid",
      message: `The spec of "${name}" does not parse: ${read.issues.map((issue) => `${issue.path || "/"} ${issue.message}`).join("; ")}`,
    };
  }
  const listed = read.spec.modules ?? [];
  const modulesAt = modulesVersion();
  const context = await loadForViewer(
    listed,
    extensionTargets(read.spec.pages),
  );
  const modules = moduleStates(listed, context);
  const planned = planExport(read.spec, saasTenant, modules);
  if (!planned.ok) {
    return {
      ok: false,
      reason: "invalid",
      message: describeRefusal(planned.refusal),
    };
  }
  const { plan } = planned;
  const drawn = await drawnPages(request, read.spec);
  const screens = plan.pages.filter(inScope(drawn, read.spec.flows, space));
  const targets: CaptureRequest["pages"] = screens.flatMap((pageId) => [
    { id: pageId, hasBlocks: drawn.get(pageId)?.hasBlocks === true },
    ...(drawn.get(pageId)?.states ?? []).map((state) => ({
      id: statePageId(pageId, state.name),
      hasBlocks: state.hasBlocks,
      state: { page: pageId, name: state.name },
    })),
  ]);
  return {
    ok: true,
    spec: parseSpecObject(text) ?? {},
    installed: context.runtime.map(
      (module) => `${module.id}@${module.version ?? ""}`,
    ),
    project: context,
    modules: modulesAt,
    screens: [
      ...screens,
      ...targets.flatMap(({ id, state }) => (state ? [id] : [])),
    ],
    capture: {
      name,
      pages: targets,
      ...(plan.tenant !== undefined && { saasTenant: plan.tenant }),
      origin,
    },
  };
}

/**
 * Marks the version of `request`'s mockup whose spec the export drew as sent
 * to a customer in a customer file, with the pictures of its pages. A
 * failure is logged and the export stands.
 */
async function markSentVersion(
  { mockupsDir, name }: ExportRequest,
  spec: JsonObject,
  { pictures, space }: { pictures: ExportPictures; space?: string },
): Promise<void> {
  const sent = new Map<string, SentPicture>();
  for (const [page, { thumbnail, full, height }] of pictures.pages) {
    const small = pictures.images.get(thumbnail);
    const large = pictures.images.get(full);
    if (small && large) {
      sent.set(page, { thumbnail: small.bytes, full: large.bytes, height });
    }
  }
  try {
    const marked = await markSent(mockupsDir, name, spec, {
      via: "customer-file",
      pictures: sent,
      ...(space !== undefined && { space }),
    });
    if (marked === undefined) {
      Logging.Warn(
        `[DMS] mockup "${name}": no version of its history holds the spec the export drew, so none is marked sent`,
      );
    }
  } catch (error) {
    Logging.Warn(
      `[DMS] mockup "${name}": the version the export drew could not be marked sent`,
      error,
    );
  }
}

async function startJob(
  request: ExportRequest,
  work: (
    drawn: DrawnExport,
    control: Pick<CaptureControl, "onDrawn" | "signal">,
  ) => Promise<ExportOutcome>,
  space?: string,
): Promise<ExportStart> {
  try {
    const planned = await planRequest(request, space);
    if (!planned.ok) return planned;
    const job = exportJobs.start(
      request.name,
      planned.capture.pages.length,
      (onDrawn, signal) => work(planned, { onDrawn, signal }),
    );
    return job
      ? { ok: true, ...job }
      : {
          ok: false,
          reason: "running",
          message: `An export of "${request.name}" already runs. Wait for it to end, then export again.`,
        };
  } catch (error) {
    return {
      ok: false,
      reason: "failed",
      message: `The export could not run: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/** Whether the version `entry` of `name` still shows its number and content, which a merge of another branch's history can change. */
export async function isUnchanged(
  mockupsDir: string,
  name: MockupName,
  { id, version }: IdentifiedVersion,
): Promise<boolean> {
  const now = (await readIdentifiedVersions(mockupsDir, name)).find(
    (entry) => entry.id === id,
  );
  return (
    now?.version.seq === version.seq &&
    versionDigest(now.version) === versionDigest(version)
  );
}

/** What every page of `capture` shows besides its version, as {@link pageKeys} keys it, with what the project serves now and the preferences the owner has now, as the drawing signs in as them, on this machine. */
export async function drawnWith({
  capture,
  installed,
  project: { live, settings, modulePages, moduleComponents },
  modules,
}: Pick<
  DrawnExport,
  "capture" | "installed" | "project" | "modules"
>): Promise<DrawnWith> {
  const { language, timeZone, weekStart, timeFormat, dateFormat } =
    await findOwner();
  return {
    tenant: capture.saasTenant,
    dms: DMS_VERSION,
    installed,
    served: {
      live,
      shown: toJsonObject({
        settings: settings ?? null,
        modulePages: [...(modulePages?.values() ?? [])],
        moduleComponents: moduleComponents ?? [],
      }),
      frontend: await localFrontendDigest(),
      modules,
    },
    owner: { language, timeZone, weekStart, timeFormat, dateFormat },
    zone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

/** What an export draws with: where the pictures drawn ahead are kept, and the drawing ahead, which gives way to it while it draws. */
export interface DrawingAhead {
  store: PictureStore;
  giveWay: () => Promise<() => void>;
}

/** The pictures of `drawn`, each with the bytes of its two images: those drawn now as they were drawn, the others read from `store`; a page whose images are gone has none. */
async function exportPictures(
  store: PictureStore,
  name: MockupName,
  drawn: Awaited<ReturnType<typeof drawPictures>>,
): Promise<ExportPictures> {
  const digests = [...drawn.pictures.values()].flatMap(
    ({ thumbnail, full }) => [thumbnail, full],
  );
  const images = new Map([
    ...(await store.read(
      name,
      digests.filter((digest) => !drawn.images.has(digest)),
    )),
    ...drawn.images,
  ]);
  const pages = new Map(
    [...drawn.pictures].filter(
      ([, { thumbnail, full }]) => images.has(thumbnail) && images.has(full),
    ),
  );
  return { pages, images };
}

/**
 * Starts the pictures of every page of the mockup, with its states, as a job
 * of `exportJobs` that keeps them and writes no file: the viewer makes its
 * customer file of them. With `space`, they are of the pages of that space
 * and those its flows step on. The drawing ahead gives way to the job, which
 * takes each picture ready, whose input key is that of the page as the
 * version drawn shows it ({@link pageKeys}), and draws only the others in
 * the dashboard's `/studio` viewer, at that version, kept for later
 * drawings. The job names the replies to the customer's comments not sent
 * when it starts: the file may carry those alone, so a reply never reaches
 * the customer before the version it speaks of. The drawn version is marked
 * sent, with the pictures, and the route stamps those replies sent, only
 * once the viewer saved the file that holds them; with a staging, whose
 * cleaning reads the same `history/`, the drawing ahead gives way to that
 * marking too, so no cleaning deletes a picture it keeps before its sending
 * names it. Refuses before the job
 * starts a mockup that is missing, a spec or a tenant it cannot draw, a
 * mockup whose export already runs, and a spec it could not read.
 */
export function startDrawing(
  { space, ...request }: ExportRequest & { space?: string },
  ahead: DrawingAhead,
): Promise<ExportStart> {
  return startJob(
    request,
    async (
      { screens, capture, spec, version, installed, project, modules },
      control,
    ) => {
      const replies = await unsentReplies(request.name, request.mockupsDir);
      const giveBack = await ahead.giveWay();
      try {
        const drawing =
          version &&
          (await drawnWith({ capture, installed, project, modules }));
        const keys =
          version &&
          drawing &&
          pageKeys(version.version, capture.pages, drawing);
        const drawnKeys: PictureDigest[] = [];
        const drawn = await drawPictures({
          store: ahead.store,
          request: {
            ...capture,
            name: request.name,
            ...(version && { version: version.version.seq }),
          },
          ...(keys && { keys }),
          ...(drawing && {
            isServedAsKeyed: () => servesAsRead(drawing.served),
          }),
          drawnKeys,
          control,
        });
        control.signal.throwIfAborted();
        if (
          version &&
          !(await isUnchanged(request.mockupsDir, request.name, version))
        ) {
          ahead.store.forget(request.name, drawnKeys);
          throw new Error(
            "the version it drew changed its number as it was drawn. Export again.",
          );
        }
        const pictures = await exportPictures(ahead.store, request.name, drawn);
        return {
          pictures,
          printed: {
            screens,
            undrawn: screens.filter((id) => !pictures.pages.has(id)),
            replies: [...replies],
            ...(version && { version: version.version.seq }),
          },
          async onSaved() {
            const mark = () =>
              markSentVersion(request, spec, {
                pictures,
                ...(space !== undefined && { space }),
              });
            if (!ahead.store.staging) return mark();
            const giveBackSaved = await ahead.giveWay();
            try {
              await mark();
            } finally {
              giveBackSaved();
            }
          },
        };
      } finally {
        giveBack();
      }
    },
    space,
  );
}
