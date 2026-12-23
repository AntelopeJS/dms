import { computed, ref, type Ref, type ShallowRef } from "vue";
import type { JsonValue } from "../../../../../dms-core/app/types/json";
import { ConfirmActionError } from "../../../composables/confirm/types";
import {
  mockupEndpoint,
  type MockupPageState,
  type MockupState,
} from "../../utils/mockup";
import type { MockupAnnotation } from "../../utils/mockupAnnotations";
import type { MockupPageBuild } from "../../utils/mockupBuilt";
import {
  buildPlanOf,
  modelsOf,
  modulesToAdd,
  openCommentsOf,
} from "../../utils/mockupBuildPlan";
import {
  isBuildOver,
  isPageOver,
  type MockupBuildRun,
  parseBuildRun,
} from "../../utils/mockupBuildRun";
import type { MockupSpecDocument } from "../../utils/mockupSpec";
import type { MockupCatalog } from "./useMockupCatalog";
import { useMockupBuildList } from "./useMockupBuildList";
import {
  type BuildVisitWorkbench,
  useMockupBuildVisits,
} from "./useMockupBuildVisits";
import type { MockupCommand, MockupHandoff } from "./useMockupHandoff";

const FAILED_KEY = "dms.mockup.build_page.failed";

type AuthFetch = ReturnType<typeof useAuthFetch>["$authFetch"];

interface MockupBuildOptions extends BuildVisitWorkbench {
  name: string;
  authFetch: AuthFetch;
  /** The build, as the stream or the answer of a request last gave it: `null` when there is none, undefined until the stream said so. */
  run: ShallowRef<MockupBuildRun | null | undefined>;
  state: Readonly<Ref<MockupState | undefined>>;
  pages: Readonly<Ref<readonly MockupPageState[]>>;
  builds: Readonly<Ref<ReadonlyMap<string, MockupPageBuild>>>;
  spec: Readonly<Ref<MockupSpecDocument | undefined>>;
  catalog: Pick<MockupCatalog, "byType">;
  annotations: Readonly<Ref<readonly MockupAnnotation[]>>;
  handoff: Pick<MockupHandoff, "request" | "commandOf">;
  /** Opens the build page. */
  open: () => void;
}

type BuildChoiceOptions = Pick<
  MockupBuildOptions,
  "state" | "pages" | "builds" | "spec" | "catalog" | "annotations"
>;

/**
 * What a build does with each page, the pages ticked for it, and the models,
 * modules and open comments that go with them. `buildable` holds the pages it
 * can build now. Each of them is ticked until the user unticks it.
 */
function useBuildChoice(options: BuildChoiceOptions) {
  const unticked = ref<ReadonlySet<string>>(new Set());
  const plan = computed(() =>
    buildPlanOf({
      pages: options.pages.value,
      builds: options.builds.value,
      spec: options.spec.value,
      catalog: options.catalog.byType.value,
    }),
  );
  const buildable = computed(() => [
    ...plan.value.toCreate,
    ...plan.value.toUpdate,
  ]);
  const ticked = computed(
    () =>
      new Set(
        buildable.value
          .map(({ id }) => id)
          .filter((id) => !unticked.value.has(id)),
      ),
  );
  const tickedPages = computed(() =>
    options.pages.value.filter(({ id }) => ticked.value.has(id)),
  );

  function tick(ids: readonly string[], isTicked: boolean): void {
    const next = new Set(unticked.value);
    for (const id of ids) {
      if (isTicked) next.delete(id);
      else next.add(id);
    }
    unticked.value = next;
  }

  return {
    plan,
    buildable,
    ticked,
    tick,
    tickEvery: () => {
      unticked.value = new Set();
    },
    models: computed(() =>
      modelsOf(
        options.state.value?.entities ?? [],
        tickedPages.value,
        options.spec.value,
      ),
    ),
    modules: computed(() =>
      modulesToAdd(options.state.value?.modules ?? [], tickedPages.value),
    ),
    comments: computed(() =>
      openCommentsOf(options.annotations.value, options.pages.value),
    ),
  };
}

/**
 * The request to build the pages of `run` neither built nor failed: the
 * prompt to copy names them, and the assistant gets the live page as its
 * target when one page is left and copies one.
 */
function requestOf(
  run: MockupBuildRun,
  pages: readonly MockupPageState[],
): MockupCommand {
  const left = run.pages.filter((page) => !isPageOver(page));
  const [only, ...others] = left;
  const built = others.length
    ? undefined
    : pages.find(({ id }) => id === only?.id)?.built;
  return {
    source: "build",
    started: left.map(({ title }) => title),
    ...(built?.kind === "copy" &&
      built.ref !== undefined && { target: { pageRef: built.ref } }),
  };
}

/**
 * The build page: the choice of the pages before a build, then the run, as
 * the server keeps it. Starting is the approval: the server keeps the ticked
 * pages, which the agent reads, then the request goes to the assistant, or
 * shows to copy without one. The agent's reports come on the stream. Ending a
 * build goes back to the choice, and asks first while the agent may still be
 * at work. `list` is what the page lists and the entry picked in it, and
 * `visits` the ways out of it into the Studio, and back.
 */
export function useMockupBuild(options: MockupBuildOptions) {
  const presenter = useApiErrorPresenter();
  const { confirm } = useConfirm();
  const { t } = useI18n();
  const { run } = options;
  const { tickEvery, ...choice } = useBuildChoice(options);
  const isSending = ref(false);

  function handOver(): void {
    if (run.value) {
      options.handoff.request(requestOf(run.value, options.pages.value));
    }
  }

  async function send(suffix: string, pages: readonly string[]): Promise<void> {
    if (isSending.value) return;
    isSending.value = true;
    try {
      const started = parseBuildRun(
        await options.authFetch<JsonValue>(
          mockupEndpoint(options.name, suffix),
          { method: "POST", body: { pages } },
        ),
      );
      if (started) run.value = started;
      handOver();
    } catch (error) {
      presenter.presentError(error, { fallbackKey: FAILED_KEY });
    } finally {
      isSending.value = false;
    }
  }

  async function forget(): Promise<void> {
    await options.authFetch(mockupEndpoint(options.name, "/build"), {
      method: "DELETE",
    });
    run.value = null;
    tickEvery();
  }

  async function end(): Promise<void> {
    if (!run.value || isBuildOver(run.value)) {
      try {
        await forget();
      } catch (error) {
        presenter.presentError(error, { fallbackKey: FAILED_KEY });
      }
      return;
    }
    await confirm({
      title: t("dms.mockup.build_page.end_title"),
      description: t("dms.mockup.build_page.end_description"),
      color: "warning",
      confirmLabel: t("dms.mockup.build_page.end"),
      cancelLabel: t("dms.mockup.cancel"),
      initialFocus: "cancel",
      onConfirm: async () => {
        try {
          await forget();
        } catch (error) {
          throw new ConfirmActionError(
            { fallbackKey: FAILED_KEY },
            { cause: error },
          );
        }
      },
    });
  }

  return {
    ...choice,
    list: useMockupBuildList({ ...choice, run }),
    visits: useMockupBuildVisits(options),
    open: options.open,
    run,
    /** Whether a build goes on: started, with a page neither built nor failed. */
    isRunning: computed(() => !!run.value && !isBuildOver(run.value)),
    isSending,
    start: () => send("/build", [...choice.ticked.value]),
    /** Runs pages of the build again alone: one that failed, or one a stopped agent left. */
    retry: (ids: readonly string[]) => send("/build/retry", ids),
    /** Hands the pages left to build to the assistant, whose conversation opens when it builds them already. */
    handOver,
    /** The prompt that has the user's own agent build the pages left. */
    prompt: computed(() =>
      run.value
        ? options.handoff.commandOf(requestOf(run.value, options.pages.value))
        : undefined,
    ),
    end,
  };
}
