import { useDocumentVisibility } from "@vueuse/core";
import {
  effectScope,
  getCurrentInstance,
  inject,
  onScopeDispose,
  shallowReactive,
  watch,
} from "vue";
import { FORM_CONTENT_LANGUAGE_KEY } from "../../../composables/form/types/content-language";
import { FIXTURE_DATA_KEY } from "../../utils/previewFixturesOnly";
import {
  isDefinitiveMetadataFailure,
  resolveMetadataRetryDelay,
} from "../../../utils/metadataRetry";

/** What `/api/files/metadata` answers for a stored file. */
export interface FileMetadata {
  resourceKey: string;
  filename: string;
  size: number;
  mimetype: string;
  url: string;
  /** When `url` stops working, in milliseconds since the epoch. */
  expiresAt?: number;
  /** For how many milliseconds `url` still worked as the server answered. */
  expiresIn?: number;
}

const METADATA_URL = "/api/files/metadata";

const URL_REFRESH_LEAD_MS = 5000;

/** The files of a mockup's fixtures: none is stored, so each is unavailable and none is read. */
const FIXTURE_FILES = {
  resolve: (_key: string, _force?: boolean): Promise<void> => Promise.resolve(),
  metadata: (_key: string): FileMetadata | undefined => undefined,
  lastRead: (_key: string): FileMetadata | undefined => undefined,
  isUnavailable: (_key: string): boolean => true,
};

const isExpired = (metadata: FileMetadata): boolean =>
  metadata.expiresAt !== undefined && metadata.expiresAt <= Date.now();

/** An answer just received, its expiry told by the clock here, which may be ahead of the server's. */
const byOwnClock = (answer: FileMetadata): FileMetadata =>
  answer.expiresIn === undefined
    ? answer
    : { ...answer, expiresAt: Date.now() + answer.expiresIn };

/**
 * The least time before an answer is read again. One that says it lasts is
 * short of time only once it is old, such as one that came with old HTML; any
 * other may come back expired each time, which must not repeat the read.
 */
const shortestDelay = ({ expiresIn = 0 }: FileMetadata): number =>
  expiresIn > URL_REFRESH_LEAD_MS ? 0 : URL_REFRESH_LEAD_MS;

/**
 * The metadata of stored files (name, size, type, read URL), one read per
 * file key, shared by every component showing that file.
 *
 * A key resolved during a component's setup (directly, or from an immediate
 * watcher) is read with the page: a server render waits for it and hands it
 * to the browser, which does not ask again. A key resolved later (a new
 * value, an upload) is read in the browser. While a component shows a file,
 * its URL is read again before it expires, and a failed read that may heal
 * (network, 5xx, rate limiting) is retried with a growing delay; a refused or
 * missing file (another 4xx) is not. In a hidden tab these reads wait until
 * the tab shows again. A refresh of the page reads again only the files
 * without a usable URL that have no such read waiting.
 *
 * `lastRead` answers the last metadata read, its URL possibly expired;
 * `metadata` answers only one still usable. `resolve(key, true)` reads it
 * again, to open a file with a fresh URL.
 *
 * Under a mockup's fixture blocks ({@link FIXTURE_DATA_KEY}), every file is
 * unavailable and nothing is read.
 *
 * @param storage The storage the keys live in (the field's `storage`)
 */
export function useFileMetadata(storage?: string) {
  if (inject(FIXTURE_DATA_KEY, false)) return FIXTURE_FILES;
  const contentLanguage = inject(FORM_CONTENT_LANGUAGE_KEY, undefined);

  const app = getCurrentInstance()?.appContext.app;
  const scope = effectScope();
  const reads = shallowReactive(new Map<string, ApiDataResult<FileMetadata>>());
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const failures = new Map<string, number>();
  const visibility = useDocumentVisibility();
  const overdue = new Set<string>();

  function schedule(key: string, delay: number, read: () => Promise<void>) {
    clearTimeout(timers.get(key));
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key);
        if (visibility.value === "hidden") overdue.add(key);
        else read().catch(() => undefined);
      }, delay),
    );
  }

  watch(visibility, (state) => {
    if (state === "hidden") return;
    for (const key of overdue) resolve(key, true).catch(() => undefined);
  });

  function follow(key: string, result: ApiDataResult<FileMetadata>): void {
    const refresh = () => result.refresh({ dedupe: "defer" });
    watch(
      [result.data, result.error, result.status],
      ([metadata, error, status]) => {
        if (status === "pending" || status === "idle") return;
        clearTimeout(timers.get(key));
        overdue.delete(key);
        if (error) {
          const attempts = (failures.get(key) ?? 0) + 1;
          failures.set(key, attempts);
          const delay = resolveMetadataRetryDelay(error, attempts);
          if (delay !== null) schedule(key, delay, refresh);
          return;
        }
        failures.delete(key);
        if (metadata?.expiresAt === undefined) return;
        const remaining = Math.max(metadata.expiresAt - Date.now(), 0);
        const lead = Math.min(URL_REFRESH_LEAD_MS, remaining / 2);
        const delay = Math.max(remaining - lead, shortestDelay(metadata));
        schedule(key, delay, refresh);
      },
      { immediate: true },
    );
  }

  function readOf(key: string): ApiDataResult<FileMetadata> {
    const known = reads.get(key);
    if (known) return known;
    const read = () =>
      useApiData<FileMetadata>(
        `dms-file-metadata:${storage ?? ""}:${contentLanguage ?? ""}:${key}`,
        ({ $authFetch, signal }) =>
          $authFetch<FileMetadata>(METADATA_URL, {
            query: { resourceKey: key, storage },
            headers: contentLanguage
              ? { [CONTENT_LANGUAGE_HEADER]: contentLanguage }
              : undefined,
            signal,
          }).then(byOwnClock),
        {
          get refreshOnPageRefresh() {
            return metadata(key) === undefined && !overdue.has(key);
          },
        },
      );
    const result = scope.run(() => {
      const started =
        getCurrentInstance() || !app ? read() : app.runWithContext(read);
      if (!import.meta.env.SSR) follow(key, started);
      return started;
    });
    if (!result) throw new Error("The file metadata scope was stopped");
    reads.set(key, result);
    return result;
  }

  async function resolve(key: string, force = false): Promise<void> {
    const result = readOf(key);
    if (force) await result.refresh({ dedupe: "defer" });
    else await result;
  }

  const lastRead = (key: string): FileMetadata | undefined =>
    reads.get(key)?.data.value ?? undefined;

  function isUnavailable(key: string): boolean {
    const result = reads.get(key);

    if (!result?.error.value) return false;
    const known = result.data.value;
    return (
      !known ||
      isExpired(known) ||
      isDefinitiveMetadataFailure(result.error.value)
    );
  }

  function metadata(key: string): FileMetadata | undefined {
    const known = lastRead(key);
    return known && !isExpired(known) && !isUnavailable(key)
      ? known
      : undefined;
  }

  onScopeDispose(() => {
    scope.stop();
    timers.forEach(clearTimeout);
    timers.clear();
  });

  return { resolve, metadata, lastRead, isUnavailable };
}
