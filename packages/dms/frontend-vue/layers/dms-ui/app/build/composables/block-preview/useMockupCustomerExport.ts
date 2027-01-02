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
import { readAsDataUrl } from "./previewCaptureAssets";
import { customerTexts } from "../../customer-file/customerTexts";
import { mockupEndpoint, type MockupPageState } from "../../utils/mockup";
import { parseAnnotations } from "../../utils/mockupAnnotations";
import {
  mockupHistoryEndpoint,
  type MockupSentPicture,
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
import { offerVersionDrawing } from "./useVersionDrawing";

/** An address a mail client takes: one `@`, and a dot in the domain. */
const ADDRESS = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

const MEGABYTE = 1_000_000;

interface CustomerExportOptions {
  name: string;
  /** The mockup as the viewer shows it. */
  viewed: Pick<
    ReturnType<typeof useMockupViewerPages>,
    "title" | "pages" | "categories" | "modules" | "spaces" | "shown" | "asked"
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

/** What the pictures of a finished export answer: the picture of each page and state, by its id, and each of their images as a data URL, by digest. */
interface ExportPicturesAnswer {
  pages: Record<string, MockupSentPicture>;
  images: Record<string, string>;
}

/** The pictures of the pages `made` holds, fetched with `read` in one answer, unless the viewer was left. */
async function picturesOf(
  { url, screens = [], isLeft }: FinishedExport,
  read: (url: string) => Promise<ExportPicturesAnswer>,
  pictures: CustomerPictures,
): Promise<ReadonlyMap<string, CustomerPicture>> {
  const shown = new Map<string, CustomerPicture>();
  if (isLeft()) return shown;
  const answer = await read(`${url}/pictures`);
  const images = new Map(Object.entries(answer.images));
  const kept = new Map(Object.entries(answer.pages));
  const imageOf = (digest: string) => Promise.resolve(images.get(digest));
  for (const page of screens) {
    const picture = kept.get(page);
    const adopted = picture && (await pictures.adopt(picture, imageOf));
    if (adopted) shown.set(page, adopted);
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
  /** An image of a page sent, by the digest the history names it with; none once it is gone. */
  image: (digest: string) => Promise<Blob | undefined>;
  pictures: CustomerPictures;
  dateOf: (at: string) => string;
  isLeft: () => boolean;
}

/** How a page was last sent: the digest of its PNG, or its picture. */
type SentPage = { png: string } | { picture: MockupSentPicture };

/** Of the sendings of a version to every space or to the space `shown`, each page of the file as it was last sent, and when the last of them was sent; none when no such sending holds a page of the file. */
function sentPages(
  sent: NonNullable<MockupVersionListEntry["sent"]>,
  drawn: ReadonlySet<string>,
  shown: string | undefined,
) {
  const pages = new Map<string, SentPage>();
  let at: string | undefined;
  const received = sent.filter(
    ({ space }) => space === undefined || space === shown,
  );
  for (const sending of received) {
    const held = Object.entries(sending.pages).filter(([page]) =>
      drawn.has(page),
    );
    const kept = new Map(Object.entries(sending.pictures ?? {}));
    for (const [page, png] of held) {
      const picture = kept.get(page);
      pages.set(page, picture ? { picture } : { png });
    }
    if (held.length) at = sending.at;
  }
  return at === undefined ? undefined : { pages, at };
}

/** The picture of a page as it was sent, read with `options.image`, each image once. */
async function sentPicture(
  sent: SentPage,
  options: SentVersionsOptions,
): Promise<CustomerPicture | undefined> {
  if ("picture" in sent) {
    return options.pictures.adopt(sent.picture, async (digest) => {
      const image = await options.image(digest);
      return image && readAsDataUrl(image);
    });
  }
  const known = options.pictures.known(sent.png);
  const png = known ? undefined : await options.image(sent.png);
  return known ?? (png && options.pictures.of(png, sent.png));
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
    for (const [page, sent] of held.pages) {
      const picture = await sentPicture(sent, options);
      if (picture) pictures[page] = picture;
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

/** How the file of a drawing is put together: what it holds besides the mockup, then all it holds. */
function useFileParts({ name, viewed, session }: CustomerExportOptions) {
  const { t, locale } = useI18n();
  const { processI18n } = useTranslation();
  const { $authFetch } = useAuthFetch();
  const blobOf = (url: string) =>
    $authFetch<Blob, "blob">(url, { responseType: "blob" });
  const exportPictures = (url: string) => $authFetch<ExportPicturesAnswer>(url);
  const dateOf = (at: Date | string) =>
    new Date(at).toLocaleDateString(locale.value, { dateStyle: "long" });

  return {
    /** The pictures, the versions sent before and the conversations of the file of `made`, for the space `shown`. */
    async partsOf(made: FinishedExport, shown: string | undefined) {
      const pictures = customerPictures();
      const drawn = new Set(made.screens);
      const pages = [...viewed.pages.value];
      const [shots, history, talk] = await Promise.all([
        picturesOf(made, exportPictures, pictures),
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
          blobOf(mockupHistoryEndpoint(name, `/images/${digest}`)).catch(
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
 * The viewer's Export the customer file, of the `⋯` menu: the backend draws
 * the pages of every space, or of the one space picked, then the browser
 * puts the pictures, the flows, the questions, the versions sent before with
 * their pictures and the file's own viewer in one HTML file and saves it.
 * The comments and the answers of that file come back by mail, to `address`.
 * `isWriting` tells that every page is drawn and the browser writes the
 * file. A page that could not be drawn is named, and has no picture in the
 * file. The file holds the conversations on the customer's comments, with
 * the replies sent before and those not sent when the drawing started. Once
 * it is saved, the version it shows, those replies and its questions are
 * marked sent.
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
  const job = useMockupExportJob({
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

  const isAddress = () => ADDRESS.test(address.value.trim());
  offerVersionDrawing(options.viewed.asked, (drawn, pictures) =>
    files.fileWith("", {
      pictures,
      drawn,
      shown: undefined,
      version: undefined,
      versions: [],
      conversations: [],
    }),
  );

  return {
    isOpen,
    address,
    isAddress,
    space,
    spaces: options.viewed.spaces,
    isExporting: job.isExporting,
    isWriting,
    progress: job.progress,
    async run(): Promise<void> {
      if (!isAddress()) return;
      const replyTo = address.value.trim();
      const tenant = options.tenant.value;
      const shown = space.value;
      await job.run({
        start: () =>
          $authFetch<ExportStartAnswer>(mockupEndpoint(name, "/export/pages"), {
            method: "POST",
            body: {
              ...(tenant !== undefined && { saasTenant: tenant }),
              ...(shown !== undefined && { space: shown }),
            },
          }),
        urlOf: (id) =>
          mockupEndpoint(name, `/export/${encodeURIComponent(id)}`),
        finish: (made) => write(replyTo, shown, made),
      });
    },
  };
}

export type MockupCustomerExport = ReturnType<typeof useMockupCustomerExport>;
