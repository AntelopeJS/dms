import {
  onMounted,
  onScopeDispose,
  type Ref,
  ref,
  shallowRef,
  watch,
} from "vue";
import { useCopyFeedback } from "../clipboard/useCopyFeedback";
import { mockupEndpoint } from "../../utils/mockup";

/** What the server says of the staging: never the secret or any part of it. */
interface StagingConnection {
  isSet: boolean;
  address?: string;
  secret: "none" | "set" | "short";
  envRisk?: "not_ignored" | "unknown";
  restartNeeded: boolean;
  isDrawing: boolean;
}

/** The screen the window shows: the address and the secret to write, or what to set on the staging and the test of the connection. */
export type StagingScreen = "form" | "staging";

/** Where the test of the connection stands; `failed` holds the reason in words. */
export type StagingTest =
  | { kind: "running" }
  | { kind: "connected" }
  | { kind: "failed"; reason: string };

/** What the project does after a write: restarts on its own, or waits for the person to restart it. */
export type StagingRestart = "restarting" | "restart";

const POLL_MS = 1000;
/**
 * How long the project may answer without loading what was written before the
 * window asks for a restart: under `ajs project dev -w` a change of the
 * configuration or of `.env` restarts it within seconds, and without `-w`
 * nothing does.
 */
const RESTART_AFTER_MS = 20_000;
const FAILED_KEY = "dms.mockup.staging_connect.failed";

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Follows the project's restart after a write: `restarting` while it may
 * reload what was written on its own, `restart` once it waited too long.
 */
function useRestartFollow(
  read: () => Promise<StagingConnection>,
  isOpen: Ref<boolean>,
) {
  const restart = ref<StagingRestart>();
  let wroteAt = 0;
  let run = 0;

  async function follow(current: number): Promise<void> {
    restart.value = "restarting";
    while (current === run && isOpen.value) {
      await wait(POLL_MS);
      if (current !== run) return;
      const answer = await read().catch(() => undefined);
      if (answer && !answer.restartNeeded) {
        restart.value = undefined;
        return;
      }
      if (answer && Date.now() - wroteAt > RESTART_AFTER_MS) {
        restart.value = "restart";
      }
    }
  }
  const stop = () => {
    run += 1;
    restart.value = undefined;
  };
  onScopeDispose(stop);

  return {
    restart,
    stop,
    /** Notes that the window wrote just now, so the wait before `restart` starts over. */
    wrote() {
      wroteAt = Date.now();
    },
    start() {
      stop();
      follow(run).catch(() => undefined);
    },
  };
}

/**
 * The Studio's **Connect a staging…** window and whether a staging is set,
 * which turns the ⋯ menu's entry into **Get the staging comments**. The
 * window writes the staging's address in `antelope.config.ts` and a secret in
 * `.env`, follows the project's restart, says what to set on the staging,
 * copies the secret and tests the connection. The secret only ever goes to
 * the clipboard: no state of the window holds it.
 */
export function useStagingConnect(name: string) {
  const { $authFetch } = useAuthFetch();
  const presenter = useApiErrorPresenter();
  const { copyText, isCopied } = useCopyFeedback();
  const isSet = ref(false);
  const isOpen = ref(false);
  const screen = ref<StagingScreen>("form");
  const status = shallowRef<StagingConnection>();
  const address = ref("");
  const newSecret = ref(false);
  const isSaving = ref(false);
  const problem = ref<string>();
  const test = shallowRef<StagingTest>();

  const endpoint = (path: string) =>
    mockupEndpoint(name, `/staging/connection${path}`);
  const reason = (cause: unknown) =>
    presenter.resolveError(cause, { fallbackKey: FAILED_KEY })?.message ?? "";

  async function read(): Promise<StagingConnection> {
    const read = await $authFetch<StagingConnection>(endpoint(""));
    status.value = read;
    isSet.value = read.isSet;
    return read;
  }

  const restartFollow = useRestartFollow(read, isOpen);
  onMounted(async () => {
    const answer = await $authFetch<{ isSet: boolean }>(
      mockupEndpoint(name, "/staging"),
    ).catch(() => undefined);
    if (answer) isSet.value = answer.isSet === true;
  });
  watch(isOpen, (shown) => {
    if (shown) return;
    restartFollow.stop();
    problem.value = undefined;
    test.value = undefined;
  });

  return {
    isSet,
    isOpen,
    screen,
    status,
    address,
    newSecret,
    isSaving,
    problem,
    test,
    restart: restartFollow.restart,
    /** Opens the window on what is set: the staging's screen once an address is written, the form otherwise. */
    async open(): Promise<void> {
      isOpen.value = true;
      restartFollow.stop();
      try {
        const answer = await read();
        address.value = answer.address ?? "";
        newSecret.value = false;
        screen.value =
          answer.address !== undefined && answer.secret === "set"
            ? "staging"
            : "form";
        if (answer.restartNeeded) restartFollow.start();
      } catch (error) {
        screen.value = "form";
        problem.value = reason(error);
      }
    },
    /** Back to the form, to change the address or make a new secret. */
    change(): void {
      problem.value = undefined;
      test.value = undefined;
      newSecret.value = false;
      screen.value = "form";
    },
    /** Writes the address, and a secret when none is set or `newSecret` asks for one, then follows the project's restart. */
    async save(): Promise<void> {
      if (isSaving.value) return;
      isSaving.value = true;
      problem.value = undefined;
      try {
        const written = await $authFetch<{ restartNeeded: boolean }>(
          endpoint(""),
          {
            method: "PUT",
            body: {
              address: address.value.trim(),
              ...(newSecret.value && { newSecret: true }),
            },
          },
        );
        restartFollow.wrote();
        test.value = undefined;
        screen.value = "staging";
        await read().catch(() => undefined);
        if (written.restartNeeded) restartFollow.start();
      } catch (error) {
        problem.value = reason(error);
      } finally {
        isSaving.value = false;
      }
    },
    /** Fetches the staging's comments without importing them, and says in words what stops it. */
    async testConnection(): Promise<void> {
      if (test.value?.kind === "running") return;
      test.value = { kind: "running" };
      try {
        await $authFetch(mockupEndpoint(name, "/staging/feedback"));
        test.value = { kind: "connected" };
      } catch (error) {
        test.value = { kind: "failed", reason: reason(error) };
      }
    },
    /** Copies the secret for the staging: it goes from the answer to the clipboard and nowhere else. */
    async copySecret(): Promise<void> {
      try {
        const { secret } = await $authFetch<{ secret: string }>(
          endpoint("/secret"),
          { method: "POST" },
        );
        await copyText(secret, true);
      } catch (error) {
        presenter.presentError(error, { fallbackKey: FAILED_KEY });
      }
    },
    isSecretCopied: () => isCopied(true),
  };
}

export type StagingConnect = ReturnType<typeof useStagingConnect>;
