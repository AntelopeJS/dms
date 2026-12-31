import { ref, type Ref } from "vue";
import { downloadBlob } from "#dms-core/app/utils/downloadFile";
import { customerConversations } from "../../customer-file/customerConversations";
import type {
  CustomerConversation,
  CustomerFileData,
  CustomerPicture,
} from "../../customer-file/customerFile";
import { customerFileData } from "../../customer-file/customerFileData";
import { customerHtml } from "../../customer-file/customerHtml";
import { fileNameOf } from "../../customer-file/customerMail";
import { customerPicture } from "../../customer-file/customerPictures";
import { customerTexts } from "../../customer-file/customerTexts";
import {
  mockupEndpoint,
  type MockupCategory,
  type MockupModule,
  type MockupPageState,
} from "../../utils/mockup";
import { parseAnnotations } from "../../utils/mockupAnnotations";
import { overviewSectionText } from "../../utils/overviewSectionText";
import {
  type ExportJobView,
  type ExportStartAnswer,
  type FinishedExport,
  useMockupExportJob,
} from "./useMockupExportJob";

/** An address a mail client takes: one `@`, and a dot in the domain. */
const ADDRESS = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

const MEGABYTE = 1_000_000;

interface CustomerExportOptions {
  name: string;
  title: Readonly<Ref<string>>;
  tenant: Readonly<Ref<string | undefined>>;
  pages: Readonly<Ref<readonly MockupPageState[]>>;
  categories: Readonly<Ref<readonly MockupCategory[]>>;
  modules: Readonly<Ref<readonly MockupModule[]>>;
}

function saveHtml(html: string, fileName: string): number {
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  downloadBlob(blob, fileName);
  return blob.size;
}

/** The conversations a file holds, of the notes `read` answers once the drawing stamped the replies it sends. */
async function conversationsOf(
  read: Promise<object>,
  pages: readonly MockupPageState[],
): Promise<CustomerConversation[]> {
  return customerConversations(parseAnnotations(await read) ?? [], pages);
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

/**
 * The viewer's Export for a customer: the backend draws every page, then the
 * browser puts the pictures, the diagram and the file's own viewer in one
 * HTML file and saves it. The comments of that file come back by mail, to
 * `address`. `isWriting` tells that every page is drawn and the browser
 * writes the file. A page that could not be drawn is named, and has no picture
 * in the file. The file holds the conversations on the customer's comments
 * with the replies the drawing stamped sent.
 */
export function useMockupCustomerExport(options: CustomerExportOptions) {
  const { name } = options;
  const { t, locale } = useI18n();
  const { processI18n } = useTranslation();
  const toast = useToast();
  const announce = useExportNotices();
  const { $authFetch } = useAuthFetch();
  const presenter = useApiErrorPresenter();
  const isOpen = ref(false);
  const address = ref("");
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

  async function picturesOf({
    url,
    screens = [],
    undrawn = [],
    isLeft,
  }: FinishedExport): Promise<ReadonlyMap<string, CustomerPicture>> {
    const pictures = new Map<string, CustomerPicture>();
    for (const page of screens) {
      if (undrawn.includes(page) || isLeft()) continue;
      const png = await $authFetch<Blob, "blob">(
        `${url}/pages/${encodeURIComponent(page)}`,
        { responseType: "blob" },
      );
      pictures.set(page, await customerPicture(png));
    }
    return pictures;
  }

  function fileWith(
    pictures: ReadonlyMap<string, CustomerPicture>,
    replyTo: string,
    conversations: CustomerConversation[],
  ): CustomerFileData {
    return customerFileData({
      id: crypto.randomUUID(),
      mockup: name,
      title: options.title.value,
      locale: locale.value,
      replyTo,
      exportedOn: new Date().toLocaleDateString(locale.value, {
        dateStyle: "long",
      }),
      texts: customerTexts(t),
      conversations,
      content: {
        pages: options.pages.value,
        categories: options.categories.value,
        modules: options.modules.value,
      },
      pictures,
      sectionText: (title) => overviewSectionText(title, { t, processI18n }),
      localize: processI18n,
    });
  }

  async function write(replyTo: string, drawn: FinishedExport): Promise<void> {
    isWriting.value = true;
    try {
      const [pictures, viewer, conversations] = await Promise.all([
        picturesOf(drawn),
        import("virtual:dms-customer-file"),
        conversationsOf($authFetch(mockupEndpoint(name, "/annotations")), [
          ...options.pages.value,
        ]),
      ]);
      if (drawn.isLeft()) return;
      const data = fileWith(pictures, replyTo, conversations);
      const fileName = `${fileNameOf(data.title)}.html`;
      announce(
        data,
        fileName,
        saveHtml(customerHtml(data, viewer.default), fileName),
      );
      isOpen.value = false;
    } finally {
      isWriting.value = false;
    }
  }

  const isAddress = () => ADDRESS.test(address.value.trim());

  return {
    isOpen,
    address,
    isAddress,
    isExporting: job.isExporting,
    isWriting,
    progress: job.progress,
    async run(): Promise<void> {
      if (!isAddress()) return;
      const replyTo = address.value.trim();
      const tenant = options.tenant.value;
      await job.run({
        start: () =>
          $authFetch<ExportStartAnswer>(mockupEndpoint(name, "/export/pages"), {
            method: "POST",
            body: { ...(tenant !== undefined && { saasTenant: tenant }) },
          }),
        urlOf: (id) =>
          mockupEndpoint(name, `/export/${encodeURIComponent(id)}`),
        finish: (drawn) => write(replyTo, drawn),
      });
    },
  };
}

export type MockupCustomerExport = ReturnType<typeof useMockupCustomerExport>;
