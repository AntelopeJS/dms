import { vi } from "vitest";
import { createI18n } from "vue-i18n";
import DmsDropZone from "../../layers/dms-ui/app/components/drop-zone/DropZone.vue";
import en from "../../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import fr from "../../layers/dms-ui/app/entries/i18n/locales/ui-fr-FR.json";
import type { MockupState } from "../../layers/dms-ui/app/entries/utils/mockup";
import type { MockupVersionListEntry } from "../../layers/dms-ui/app/entries/utils/mockupVersions";
import { OVERVIEW_FRAME_WIDTH } from "../../layers/dms-ui/app/entries/utils/mockupOverview";
import type { ImportAnswer } from "../../layers/dms-ui/app/entries/customer-file/customerImport";
import type { JsonValue } from "../../layers/dms-core/app/types/json";
import { textDigest } from "../../layers/dms-core/app/utils/textDigest";
import { defined } from "./defined";
import { FakeResizeObserver } from "./preview-frame";
import type { FakePageCapturesOptions } from "./mockup-page-captures-backend";
import type { FakeRequest } from "./mockup-notes-backend";
import {
  flush,
  mockupState,
  type MockupRuntime,
  type MountedViewer,
  mountViewer,
  stubMockupRuntime,
  UIcon,
} from "./mockup-runtime";

const EXPORT_URL = "/api/mockup/demo/export";
const IMPORT_URL = "/api/mockup/demo/annotations/import";
const QUESTIONS_URL = "/api/mockup/demo/questions";
const HISTORY_URL = "/api/mockup/demo/history";
const STAGING_URL = "/api/mockup/demo/staging";

const PNG = { width: 2560, height: 1800 };

/** Where the file draws the page open, on the customer's screen: at half its size, off the corner. */
export const SHEET = { left: 100, top: 60, width: 640, height: 450 };
const SHEET_SCALE = SHEET.width / 1280;

const type = (field: HTMLInputElement | HTMLTextAreaElement, text: string) => {
  field.value = text;
  field.dispatchEvent(new Event("input", { bubbles: true }));
};

const EXPORT_TIMEOUT_MS = 30_000;

async function settled(): Promise<void> {
  for (let round = 0; round < 8; round += 1) {
    await flush();
    await new Promise((resolve) => setTimeout(resolve));
  }
}

/** What the fake backend answers to a request of the export or the import; undefined for any other. */
interface CustomerBackend {
  /** The pages and states the drawing drew: every page and state of the mockup by default. */
  screens?: string[];
  /** The pages the export has no picture of. */
  undrawn?: string[];
  /** The replies the drawing names: those not sent when it started. */
  replies?: string[];
  /** What an import answers. */
  imported?: Partial<ImportAnswer>;
  /** The questions of the mockup, as its folder keeps them. */
  questions?: readonly object[];
  /** What an import of answers to the questions answers, by question id. */
  answeredQuestions?: Partial<
    Record<"answered" | "unchanged" | "missing", number[]>
  >;
  /** The versions the history lists, newest first. */
  history?: MockupVersionListEntry[];
  /** The number the history shows for the version drawn. */
  version?: number;
  /** Whether the server says `studio.stagingUrl` is set. */
  staging?: boolean;
}

interface StudioOptions extends CustomerBackend {
  state: Partial<MockupState>;
  locale?: "en-GB" | "fr-FR";
  captures?: FakePageCapturesOptions;
}

/** The Studio on a mockup, in the words the dashboard has, with what its `…` menu exports for a customer and imports back. */
export interface CustomerStudio {
  viewer: MountedViewer;
  runtime: MockupRuntime;
  find: (selector: string) => HTMLElement | null;
  /** Exports the mockup to `address`, of the one space `space` when it is set, and answers the file saved: none when the address is refused. */
  exportTo: (address: string, space?: string) => Promise<string | undefined>;
  /** Opens the import and pastes `mail`. */
  paste: (mail: string) => Promise<void>;
  /** Opens the import and chooses the file `text` was attached as. */
  attach: (text: string) => Promise<void>;
  /** Imports what was pasted, and answers what it sent: nothing when the import is disabled. */
  runImport: () => Promise<FakeRequest["body"]>;
  /** What the import says is wrong with the text. */
  problem: () => string | null | undefined;
}

function answerCustomer(
  runtime: MockupRuntime,
  pages: readonly { id: string; states?: readonly { name: string }[] }[],
  backend: CustomerBackend,
): void {
  const {
    undrawn = [],
    replies,
    imported = {},
    version,
    staging = false,
  } = backend;
  const screens =
    backend.screens ??
    pages.flatMap(({ id, states = [] }) => [
      id,
      ...states.map(({ name }) => `${id}~${name}`),
    ]);
  runtime.intercept((url) => {
    if (url === STAGING_URL) return Promise.resolve({ isSet: staging });
    if (url === `${EXPORT_URL}/pages`) {
      return Promise.resolve({ ok: true, id: "job-1" });
    }
    if (url === `${EXPORT_URL}/job-1`) {
      return Promise.resolve({
        status: "done",
        screens,
        undrawn,
        replies,
        ...(version !== undefined && { version }),
      });
    }
    if (url === `${EXPORT_URL}/job-1/sent`) {
      return Promise.resolve({ sent: [], questions: [] });
    }
    if (url === `${EXPORT_URL}/job-1/pictures`) {
      return Promise.resolve(drawnPictures(screens, undrawn));
    }
    if (url === IMPORT_URL) {
      return Promise.resolve({
        added: [],
        updated: [],
        answered: [],
        unchanged: [],
        missing: [],
        withdrawn: [],
        ...imported,
      });
    }
    return answerQuestionsAndHistory(url, backend);
  });
}

/** The pictures an export drew of `screens` but `undrawn`, each image a data URL that names its width and the page, as `picture <width> of png of <page>`, as the browser encodes a PNG in {@link stubPictures}. */
function drawnPictures(screens: readonly string[], undrawn: readonly string[]) {
  const images: Record<string, string> = {};
  const image = (width: number, page: string) => {
    const digest = `${width}-${page}`;
    images[digest] =
      `data:image/webp;base64,${btoa(`picture ${width} of png of ${page}`)}`;
    return digest;
  };
  const drawn = screens.filter((page) => !undrawn.includes(page));
  const pages = Object.fromEntries(
    drawn.map((page) => [
      page,
      {
        thumbnail: image(640, page),
        full: image(PNG.width, page),
        height: Math.round((PNG.height * OVERVIEW_FRAME_WIDTH) / PNG.width),
      },
    ]),
  );
  return { pages, images };
}

/** What the fake backend answers to the questions and the history the export reads, and to the answers an import brings; undefined for any other request. */
function answerQuestionsAndHistory(
  url: string,
  { questions, answeredQuestions = {}, history = [] }: CustomerBackend,
): Promise<object> | undefined {
  if (url === `${QUESTIONS_URL}/answers`) {
    return Promise.resolve({
      answered: [],
      unchanged: [],
      missing: [],
      ...answeredQuestions,
    });
  }
  if (url === QUESTIONS_URL && questions) {
    return Promise.resolve({ questions, unreadable: [] });
  }
  if (url === HISTORY_URL) {
    return Promise.resolve({ versions: history });
  }
  if (url.startsWith(`${HISTORY_URL}/images/`)) {
    const digest = url.split("/").at(-1) ?? "";
    return Promise.resolve(new Blob([`png ${digest}`], { type: "image/png" }));
  }
  return undefined;
}

/** Has the browser encode each PNG into a picture that names the PNG it was drawn from, as `picture <width> of <png>`. */
function stubPictures(): void {
  vi.stubGlobal("createImageBitmap", async (png: Blob) => ({
    ...PNG,
    drawn: await png.text(),
    close: () => undefined,
  }));
  Reflect.set(
    HTMLCanvasElement.prototype,
    "getContext",
    function context(this: HTMLCanvasElement) {
      return {
        drawImage: ({ drawn }: { drawn: string }) => {
          this.dataset.drawn = drawn;
        },
        imageSmoothingQuality: "low",
      };
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
    function drawn(this: HTMLCanvasElement, done, mime) {
      done(
        new Blob([`picture ${this.width} of ${this.dataset.drawn}`], {
          type: mime,
        }),
      );
    },
  );
}

/** Mounts the Studio on the Overview of a mockup, whose exports and imports a fake backend answers. */
export async function mountCustomerStudio({
  state,
  locale = "en-GB",
  captures,
  ...backend
}: StudioOptions): Promise<CustomerStudio> {
  const runtime = stubMockupRuntime({ query: {}, captures });
  const i18n = createI18n({
    legacy: false,
    locale,
    messages: { "en-GB": en, "fr-FR": fr },
    missingWarn: false,
    fallbackWarn: false,
  });
  vi.stubGlobal("useI18n", () => i18n.global);
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  stubPictures();
  const files: Blob[] = [];
  Reflect.set(URL, "createObjectURL", (file: Blob) => {
    files.push(file);
    return `blob:studio-${files.length}`;
  });
  Reflect.set(URL, "revokeObjectURL", () => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
    () => undefined,
  );
  answerCustomer(runtime, state.pages ?? [], backend);
  const viewer = await mountViewer({ DmsDropZone, UProgress: UIcon });
  await viewer.publish("state", mockupState(state));
  await settled();

  const find = (selector: string) =>
    viewer.host.querySelector<HTMLElement>(selector);
  const item = (key: string) =>
    defined(find(`[data-menu-item="${i18n.global.t(key)}"]`));
  const closeDialog = () => find('[role="dialog"] button')?.click();
  const openImport = async () => {
    closeDialog();
    await flush();
    item("dms.mockup.customer_import.menu").click();
    await flush();
  };

  return {
    viewer,
    runtime,
    find,
    exportTo: async (address, space) => {
      item("dms.mockup.customer_export.menu").click();
      await flush();
      const field = find("[data-dms-mockup-customer-export-address]");
      if (field instanceof HTMLInputElement) type(field, address);
      const spaces = find("[data-dms-mockup-customer-export-space]");
      if (space !== undefined && spaces instanceof HTMLSelectElement) {
        spaces.value = space;
        spaces.dispatchEvent(new Event("change", { bubbles: true }));
      }
      await flush();
      files.length = 0;
      defined(find("[data-dms-mockup-customer-export-run]")).click();
      await flush();
      await vi.waitFor(
        () => {
          if (find("[data-dms-mockup-customer-export-progress]")) {
            throw new Error("the export goes on");
          }
        },
        { timeout: EXPORT_TIMEOUT_MS },
      );
      return files[0]?.text();
    },
    paste: async (mail) => {
      await openImport();
      const field = find("[data-dms-mockup-customer-import-text]");
      if (field instanceof HTMLTextAreaElement) type(field, mail);
      await flush();
    },
    attach: async (text) => {
      await openImport();
      const picker = defined(
        find("[data-dms-mockup-customer-import-drop] input"),
      );
      Object.defineProperty(picker, "files", {
        value: [new File([text], "comments.txt")],
      });
      picker.dispatchEvent(new Event("change", { bubbles: true }));
      await settled();
    },
    runImport: async () => {
      defined(find("[data-dms-mockup-customer-import-run]")).click();
      await settled();
      return runtime.authFetch.mock.calls.findLast(
        ([url]) => url === IMPORT_URL,
      )?.[1]?.body;
    },
    problem: () => find('[role="dialog"] [error]')?.getAttribute("error"),
  };
}

/** The exported file, open on the customer's machine. */
export interface CustomerFileWindow {
  window: Window;
  find: (selector: string) => HTMLElement | null;
  findAll: (selector: string) => HTMLElement[];
  /** Clicks the button whose words, or whose name when it shows an icon alone, are `label`. */
  press: (label: string) => Promise<void>;
  /** Opens a page from the diagram. */
  open: (page: string) => Promise<void>;
  /** Clicks the element `selector` finds. */
  click: (selector: string) => Promise<void>;
  /** Picks the option `value` of the menu `selector` finds. */
  choose: (selector: string, value: string) => Promise<void>;
  /** Clicks a point of the page open, in the pixels of the page. */
  clickAt: (x: number, y: number) => Promise<void>;
  /** Types in the field that has the focus. */
  write: (text: string) => Promise<void>;
  /** The texts of the comments, in the order of their numbers. */
  comments: () => string[];
  /** The answers written to the questions, in the order of the questions. */
  answers: () => string[];
  /** The replies written to the comments of others, in the order of the comments. */
  replies: () => string[];
  /** The mail the open dialog shows. */
  mail: () => string | undefined;
  /** The text files the file saved, oldest first. */
  saved: () => Promise<string[]>;
  close: () => void;
}

/**
 * Opens `html` in a frame that runs its script, as a browser does from the
 * disk, with what jsdom lacks. Every frame shares one storage, so opening the
 * same file again is a reload.
 */
export async function openCustomerFile(
  html: string,
  screen: "computer" | "phone" = "computer",
): Promise<CustomerFileWindow> {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const window = defined(frame.contentWindow);
  const files: Blob[] = [];
  const scope = window.window;
  Object.assign(scope, { ResizeObserver: FakeResizeObserver });
  scope.matchMedia = (media) => ({
    media,
    matches: screen === "phone" && media.includes("max-width"),
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  });
  Object.assign(scope.URL, {
    createObjectURL: (file: Blob) => `blob:file-${files.push(file)}`,
    revokeObjectURL: () => undefined,
  });
  Object.assign(scope.Element.prototype, {
    scrollIntoView: () => undefined,
    scrollTo: () => undefined,
    getBoundingClientRect(this: Element) {
      const isSheet = this.matches("[data-sheet]");
      const { left, top, width, height } = isSheet
        ? SHEET
        : { left: 0, top: 0, width: 1200, height: 800 };
      return new DOMRect(left, top, width, height);
    },
  });
  Object.assign(scope.HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.open = true;
    },
  });
  const { document: page } = window;
  page.open();
  page.write(html);
  page.close();
  await settled();

  const findAll = (selector: string) => [
    ...page.querySelectorAll<HTMLElement>(selector),
  ];
  const find = (selector: string) => findAll(selector)[0] ?? null;
  const fields = (selector: string) =>
    Array.from(
      page.querySelectorAll<HTMLTextAreaElement>(selector),
      (field) => field.value,
    );
  const send = (target: HTMLElement, init: MouseEventInit = {}) =>
    target.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, ...init }),
    );
  return {
    window,
    find,
    findAll,
    press: async (label) => {
      const button = findAll("button, a").find((entry) =>
        [entry.textContent.trim(), entry.getAttribute("aria-label")].includes(
          label,
        ),
      );
      send(defined(button));
      await settled();
    },
    open: async (id) => {
      send(defined(find(`[data-page="${id}"]`)));
      await settled();
    },
    click: async (selector) => {
      send(defined(find(selector)));
      await settled();
    },
    choose: async (selector, value) => {
      const menu = defined(find(selector));
      if (!(menu instanceof scope.HTMLSelectElement)) {
        throw new TypeError(`${selector} is a ${menu.tagName}, not a menu`);
      }
      menu.value = value;
      menu.dispatchEvent(new Event("change", { bubbles: true }));
      await settled();
    },
    clickAt: async (x, y) => {
      send(defined(find("[data-sheet]")), {
        clientX: SHEET.left + x * SHEET_SCALE,
        clientY: SHEET.top + y * SHEET_SCALE,
      });
      await settled();
    },
    write: async (text) => {
      const field = page.activeElement;
      if (!(field instanceof scope.HTMLTextAreaElement)) {
        throw new TypeError(
          `the focus is on ${field?.tagName}, not on a comment`,
        );
      }
      field.value = text;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      await flush();
    },
    comments: () => fields("textarea[data-comment]"),
    answers: () => fields("textarea[data-question-answer]"),
    replies: () => fields("textarea[data-answer]"),
    mail: () => fields("textarea.cf-mail")[0],
    saved: () => Promise.all(files.map((file) => file.text())),
    close: () => frame.remove(),
  };
}

/** The code of a mail that holds `payload`, whatever it is, with the digest that makes it look whole. */
export function forgedCode(payload: JsonValue): string {
  const json = new TextEncoder().encode(JSON.stringify(payload));
  const encoded = btoa(String.fromCharCode(...json))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
  return `[DMS-STUDIO-1.${encoded}.${textDigest(encoded)}]`;
}
