import { ref, type Ref, watch } from "vue";
import { downloadBlob } from "#dms-core/app/utils/downloadFile";
import { customerConversations } from "../../customer-file/customerConversations";
import type {
  CustomerConversation,
  CustomerFileData,
  CustomerPicture,
  CustomerVersion,
} from "../../customer-file/customerFile";
import { customerFileData } from "../../customer-file/customerFileData";
import { customerHtml } from "../../customer-file/customerHtml";
import { fileNameOf } from "../../customer-file/customerMail";
import {
  type CustomerPictures,
  customerPictures,
} from "../../customer-file/customerPictures";
import { customerTexts } from "../../customer-file/customerTexts";
import { preparedOf } from "../../customer-file/customerStaging";
import { mockupEndpoint, type MockupPageState } from "../../utils/mockup";
import { parseAnnotations } from "../../utils/mockupAnnotations";
import {
  mockupHistoryEndpoint,
  type MockupVersionListEntry,
  parseVersionList,
} from "../../utils/mockupVersions";
import { overviewSectionText } from "../../utils/overviewSectionText";
import {
  type ExportJobView,
  type ExportStartAnswer,
  type FinishedExport,
  useMockupExportJob,
} from "./useMockupExportJob";
import type { MockupSession } from "./useMockupSession";
import type { useMockupViewerPages } from "./useMockupViewerPages";

/** An address a mail client takes: one `@`, and a dot in the domain. */
const ADDRESS = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

const MEGABYTE = 1_000_000;

interface CustomerExportOptions {
  name: string;
  /** The mockup as the viewer shows it. */
  viewed: Pick<
    ReturnType<typeof useMockupViewerPages>,
    "title" | "pages" | "categories" | "modules" | "spaces" | "shown"
  >;
  tenant: Readonly<Ref<string | undefined>>;
  /** The questions the mockup's stream keeps. */
  session: Pick<MockupSession, "questions">;
}

function saveHtml(html: string, fileName: string): number {
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  downloadBlob(blob, fileName);
  return blob.size;
}

/** The pictures of the pages `drawn` holds, each fetched with `png` from its URL, until the viewer is left. */
async function picturesOf(
  { url, screens = [], undrawn = [], isLeft }: FinishedExport,
  png: (url: string) => Promise<Blob>,
  pictures: CustomerPictures,
): Promise<ReadonlyMap<string, CustomerPicture>> {
  const shown = new Map<string, CustomerPicture>();
  for (const page of screens) {
    if (undrawn.includes(page) || isLeft()) continue;
    const shot = await png(`${url}/pages/${encodeURIComponent(page)}`);
    shown.set(page, await pictures.of(shot));
  }
  return shown;
}

interface SentVersionsOptions {
  /** The pages and states of the file, by id. */
  drawn: ReadonlySet<string>;
  /** The space the file shows; undefined for every space. */
  shown: string | undefined;
  /** The number of the version the file shows, which it holds as its own. */
  version: number | undefined;
  /** The image of a page sent, by the digest the history names it with; none once it is gone. */
  image: (digest: string) => Promise<Blob | undefined>;
  pictures: CustomerPictures;
  dateOf: (at: string) => string;
  isLeft: () => boolean;
}

/** Of the sendings of a version to every space or to the space `shown`, each page of the file with the digest it was last sent with, and when the last of them was sent; none when no such sending holds a page of the file. */
function sentPages(
  sent: NonNullable<MockupVersionListEntry["sent"]>,
  drawn: ReadonlySet<string>,
  shown: string | undefined,
) {
  const pages = new Map<string, string>();
  let at: string | undefined;
  const received = sent.filter(
    ({ space }) => space === undefined || space === shown,
  );
  for (const sending of received) {
    const held = Object.entries(sending.pages).filter(([page]) =>
      drawn.has(page),
    );
    for (const [page, digest] of held) pages.set(page, digest);
    if (held.length) at = sending.at;
  }
  return at === undefined ? undefined : { pages, at };
}

/** The versions of `list` sent with a page of the file before the one the file shows, newest first, each with the picture of every page of the file as it was last sent. */
async function sentVersions(
  list: readonly MockupVersionListEntry[],
  options: SentVersionsOptions,
): Promise<CustomerVersion[]> {
  const versions: CustomerVersion[] = [];
  for (const { seq, sent = [] } of list) {
    const held = sentPages(sent, options.drawn, options.shown);
    if (!held || seq === options.version || options.isLeft()) continue;
    const pictures: Record<string, CustomerPicture> = {};
    for (const [page, digest] of held.pages) {
      const known = options.pictures.known(digest);
      const png = known ? undefined : await options.image(digest);
      const picture = known ?? (png && options.pictures.of(png, digest));
      if (picture) pictures[page] = await picture;
    }
    if (!Object.keys(pictures).length) continue;
    versions.push({ number: seq, sentOn: options.dateOf(held.at), pictures });
  }
  return versions;
}

/** The conversations a file holds, of the notes `read` answers, with the replies of `sending` it sends; when it shows one space, only those written in a file of `shown`'s space. */
async function conversationsOf(
  read: Promise<object>,
  pages: readonly MockupPageState[],
  sending: readonly string[],
  shown: { space: string; drawn: ReadonlySet<string> } | undefined,
) {
  return customerConversations(
    parseAnnotations(await read) ?? [],
    pages,
    new Set(sending),
    shown,
  );
}

/** What a file is made of besides the mockup: the pictures of its pages, the space it shows, its version, the versions sent before and the conversations. */
interface FileParts {
  pictures: ReadonlyMap<string, CustomerPicture>;
  drawn: ReadonlySet<string>;
  shown: string | undefined;
  version: number | undefined;
  versions: CustomerVersion[];
  conversations: CustomerConversation[];
}

/** The drawing of the pages of the mockup `name`, as the tenant `tenant` sees them, of the space `shown` or of every space, which hands them to `finish`. */
function drawingOf(
  authFetch: ReturnType<typeof useAuthFetch>["$authFetch"],
  name: string,
  { tenant, shown }: { tenant: string | undefined; shown: string | undefined },
  finish: (made: FinishedExport) => Promise<void>,
) {
  return {
    start: () =>
      authFetch<ExportStartAnswer>(mockupEndpoint(name, "/export/pages"), {
        method: "POST",
        body: {
          ...(tenant !== undefined && { saasTenant: tenant }),
          ...(shown !== undefined && { space: shown }),
        },
      }),
    urlOf: (id: string) =>
      mockupEndpoint(name, `/export/${encodeURIComponent(id)}`),
    finish,
  };
}

/**
 * Writes `data`, the file of the drawing at `url`, for the staging: each
 * of its `images` once by its digest, then the file, which the server marks
 * sent with the `replies` and the questions it holds.
 */
async function writeForStaging(
  authFetch: ReturnType<typeof useAuthFetch>["$authFetch"],
  name: string,
  url: string,
  data: CustomerFileData,
  {
    images,
    replies,
  }: { images: ReadonlyMap<string, string>; replies: readonly string[] },
): Promise<void> {
  const prepared = await preparedOf(data, images);
  for (const [digest, image] of prepared.images) {
    await authFetch(mockupEndpoint(name, `/staging/images/${digest}`), {
      method: "PUT",
      body: image,
      headers: { "Content-Type": image.type },
    });
  }
  await authFetch(`${url}/staging`, {
    method: "POST",
    body: {
      file: prepared.file,
      replies,
      questions: data.questions.map(({ id }) => id),
    },
  });
}

/** Says what was saved, how large it is, and which pages have no picture in it. */
function useExportNotices() {
  const { t, locale } = useI18n();
  const toast = useToast();
  return (data: CustomerFileData, fileName: string, size: number): void => {
    toast.add({
      color: "success",
      title: t("dms.mockup.customer_export.done"),
      description: t("dms.mockup.customer_export.done_file", {
        file: fileName,
        size: new Intl.NumberFormat(locale.value, {
          maximumFractionDigits: 1,
        }).format(size / MEGABYTE),
      }),
    });
    const undrawn = data.pages.filter((page) => !page.picture);
    if (!undrawn.length) return;
    toast.add({
      color: "warning",
      title: t("dms.mockup.customer_export.undrawn"),
      description: undrawn.map((page) => page.title).join(", "),
    });
  };
}

/** The drawing job of the export, which shows why the backend refused it or failed. */
function useCustomerExportJob() {
  const { t } = useI18n();
  const toast = useToast();
  const { $authFetch } = useAuthFetch();
  const presenter = useApiErrorPresenter();
  return useMockupExportJob({
    status: (url) => $authFetch<ExportJobView>(url),
    onRefused: (message) =>
      toast.add({
        color: "warning",
        title: t("dms.mockup.customer_export.failed"),
        description: message,
      }),
    onFailure: (error) =>
      presenter.presentError(error, {
        fallbackKey: "dms.mockup.customer_export.failed",
      }),
  });
}

/** How the file of a drawing is put together: what it holds besides the mockup, then all it holds. */
function useFileParts({ name, viewed, session }: CustomerExportOptions) {
  const { t, locale } = useI18n();
  const { processI18n } = useTranslation();
  const { $authFetch } = useAuthFetch();
  const png = (url: string) =>
    $authFetch<Blob, "blob">(url, { responseType: "blob" });
  const dateOf = (at: Date | string) =>
    new Date(at).toLocaleDateString(locale.value, { dateStyle: "long" });

  return {
    /** The pictures, the versions sent before and the conversations of the file of `made`, for the space `shown`. */
    async partsOf(made: FinishedExport, shown: string | undefined) {
      const pictures = customerPictures();
      const drawn = new Set(made.screens);
      const pages = [...viewed.pages.value];
      const [shots, history, talk] = await Promise.all([
        picturesOf(made, png, pictures),
        $authFetch<object>(mockupHistoryEndpoint(name)),
        conversationsOf(
          $authFetch<object>(mockupEndpoint(name, "/annotations")),
          pages,
          made.replies ?? [],
          shown === undefined ? undefined : { space: shown, drawn },
        ),
      ]);
      const versions = await sentVersions(parseVersionList(history) ?? [], {
        drawn,
        shown,
        version: made.version,
        image: (digest) =>
          png(mockupHistoryEndpoint(name, `/images/${digest}`)).catch(
            () => undefined,
          ),
        pictures,
        dateOf,
        isLeft: made.isLeft,
      });
      const parts: FileParts = {
        pictures: shots,
        drawn,
        shown,
        version: made.version,
        versions,
        conversations: talk.conversations,
      };
      return { images: pictures.urls, parts, replies: talk.replies };
    },
    /** All the file holds, of `parts`, its comments sent to `replyTo`. */
    fileWith(replyTo: string, parts: FileParts): CustomerFileData {
      const shown = viewed.shown.value;
      return customerFileData({
        id: crypto.randomUUID(),
        mockup: name,
        title: viewed.title.value,
        locale: locale.value,
        replyTo,
        exportedOn: dateOf(new Date()),
        ...(parts.version !== undefined && { version: parts.version }),
        texts: customerTexts(t),
        conversations: parts.conversations,
        versions: parts.versions,
        questions: session.questions.value.questions,
        content: {
          pages: viewed.pages.value,
          categories: viewed.categories.value,
          modules: viewed.modules.value,
        },
        drawn: parts.drawn,
        flows: shown?.flows ?? [],
        spaces: viewed.spaces.value,
        ...(parts.shown !== undefined && { space: parts.shown }),
        pictures: parts.pictures,
        sectionText: (title) => overviewSectionText(title, { t, processI18n }),
        localize: processI18n,
      });
    },
  };
}

/**
 * The viewer's Export for a customer: the backend draws the pages of every
 * space, or of the one space picked, then the browser puts the pictures, the
 * flows, the questions, the versions sent before with their pictures and the
 * file's own viewer in one HTML file and saves it. The comments and the
 * answers of that file come back by mail, to `address`. `isWriting` tells
 * that every page is drawn and the browser writes the file. A page that could
 * not be drawn is named, and has no picture in the file. The file holds the
 * conversations on the customer's comments, with the replies sent before and
 * those not sent when the drawing started. Once it is saved, the version it
 * shows, those replies and its questions are marked sent. `prepare` writes
 * the same file for the staging instead, with no address: the server keeps
 * it in the mockup's `staging/` folder, which the team commits and deploys,
 * and the staging serves once deployed to read and comment; its version,
 * replies and questions are marked ready for the staging. `isPreparing`
 * tells which of the two the drawing under way is for.
 */
export function useMockupCustomerExport(options: CustomerExportOptions) {
  const { name } = options;
  const { t } = useI18n();
  const toast = useToast();
  const announce = useExportNotices();
  const { $authFetch } = useAuthFetch();
  const presenter = useApiErrorPresenter();
  const files = useFileParts(options);
  const isOpen = ref(false);
  const address = ref("");
  const space = ref<string>();
  watch(options.viewed.spaces, (spaces) => {
    if (!spaces.some(({ id }) => id === space.value)) space.value = undefined;
  });
  const isWriting = ref(false);
  const isPreparing = ref(false);
  const job = useCustomerExportJob();

  async function write(
    replyTo: string,
    shown: string | undefined,
    made: FinishedExport,
  ): Promise<void> {
    isWriting.value = true;
    try {
      const [{ images, parts, replies }, viewer] = await Promise.all([
        files.partsOf(made, shown),
        import("virtual:dms-customer-file"),
      ]);
      if (made.isLeft()) return;
      const data = files.fileWith(replyTo, parts);
      const fileName = `${fileNameOf(data.title)}.html`;
      announce(
        data,
        fileName,
        saveHtml(customerHtml(data, images, viewer.default), fileName),
      );
      isOpen.value = false;
      await $authFetch(`${made.url}/sent`, {
        method: "POST",
        body: { replies, questions: data.questions.map(({ id }) => id) },
      }).catch((error: unknown) =>
        presenter.presentError(error, {
          fallbackKey: "dms.mockup.customer_export.not_sent",
        }),
      );
    } finally {
      isWriting.value = false;
    }
  }

  async function prepare(
    shown: string | undefined,
    made: FinishedExport,
  ): Promise<void> {
    isWriting.value = true;
    try {
      const drawn = await files.partsOf(made, shown);
      if (made.isLeft()) return;
      const data = files.fileWith("", drawn.parts);
      await writeForStaging($authFetch, name, made.url, data, drawn);
      isOpen.value = false;
      toast.add({
        color: "success",
        title: t("dms.mockup.customer_export.prepared"),
        description: t("dms.mockup.customer_export.prepared_description", {
          folder: `mockups/${name}/staging/`,
        }),
      });
    } catch (error) {
      presenter.presentError(error, {
        fallbackKey: "dms.mockup.customer_export.prepare_failed",
      });
    } finally {
      isWriting.value = false;
    }
  }

  function draw(
    finish: (shown: string | undefined, made: FinishedExport) => Promise<void>,
  ): Promise<void> {
    const shown = space.value;
    return job.run(
      drawingOf(
        $authFetch,
        name,
        { tenant: options.tenant.value, shown },
        (made) => finish(shown, made),
      ),
    );
  }

  const isAddress = () => ADDRESS.test(address.value.trim());

  return {
    isOpen,
    address,
    isAddress,
    space,
    spaces: options.viewed.spaces,
    isExporting: job.isExporting,
    isWriting,
    progress: job.progress,
    isPreparing,
    async run(): Promise<void> {
      if (!isAddress()) return;
      const replyTo = address.value.trim();
      isPreparing.value = false;
      await draw((shown, made) => write(replyTo, shown, made));
    },
    async prepare(): Promise<void> {
      isPreparing.value = true;
      await draw(prepare);
    },
  };
}

export type MockupCustomerExport = ReturnType<typeof useMockupCustomerExport>;
