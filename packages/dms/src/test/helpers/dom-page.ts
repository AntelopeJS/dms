import { JSDOM } from "jsdom";
import type { BrowserContext, Locator, Page } from "../../mcp/page-verify";

const DOM_GLOBALS = [
  "document",
  "Element",
  "getComputedStyle",
  "MutationObserver",
  "PopStateEvent",
] as const;

/** A page of the dashboard as a test writes it: its markup, and the script a load runs on it. */
export interface DomPageSource {
  /** What `[data-dms-page-content]` holds. */
  content: string;
  run?(document: Document): void;
}

function unused(): never {
  throw new Error(
    "The check used a part of Playwright this page does not draw",
  );
}

function isShown(element: Element): boolean {
  return element.closest('[style*="display:none"]') === null;
}

/** Whether an open dialog covers the element, as its overlay does. */
function isCovered(element: Element): boolean {
  const dialog = element.ownerDocument.querySelector("[role=dialog]");
  return dialog !== null && !dialog.contains(element);
}

function locatorOf(page: Page, find: () => Element[]): Locator {
  const one = (): Element => {
    const [element] = find();
    if (element === undefined) throw new Error("Timeout: no such element");
    return element;
  };
  const pick = (index: number): Locator =>
    locatorOf(page, () => find().slice(index).slice(0, 1));
  return {
    first: () => pick(0),
    last: () => pick(-1),
    nth: pick,
    locator: (selector) =>
      locatorOf(page, () =>
        find().flatMap((element) => [...element.querySelectorAll(selector)]),
      ),
    count: async () => find().length,
    async click() {
      const element = one();
      if (!isShown(element) || isCovered(element) || !isEnabled(element)) {
        throw new Error("Timeout: the element takes no click");
      }
      element.dispatchEvent(clickOf(element));
    },
    async fill(value) {
      const element = one();
      if (!isShown(element)) {
        throw new Error(
          `locator.fill: Timeout exceeded.\nCall log:\n  - locator resolved to ${element.outerHTML}`,
        );
      }
      element.setAttribute("value", value);
      element.dispatchEvent(eventOf(element, "input"));
    },
    getAttribute: async (name) => one().getAttribute(name),
    innerText: async () => one().textContent ?? "",
    isVisible: async () => find().some(isShown),
    isEnabled: async () => isEnabled(one()),
    boundingBox: async () => find()[0]?.getBoundingClientRect() ?? null,
    evaluateAll: async <R, A>(
      read: (elements: Element[], ...args: A[]) => R,
      ...args: A[]
    ) => read(find(), ...args),
    screenshot: unused,
    page: () => page,
  };
}

function isEnabled(element: Element): boolean {
  return !element.hasAttribute("disabled");
}

function windowOf(element: Element) {
  const view = element.ownerDocument.defaultView;
  if (view === null) throw new Error("The element is in no window");
  return view;
}

function eventOf(element: Element, type: string): Event {
  return new (windowOf(element).Event)(type, { bubbles: true });
}

function clickOf(element: Element): Event {
  return new (windowOf(element).MouseEvent)("click", {
    bubbles: true,
    cancelable: true,
  });
}

/** Runs `read` with the globals a function sent to the browser finds there. */
export function inWindow<R>(dom: JSDOM, read: () => R): R {
  const names = [...DOM_GLOBALS, "window"] as const;
  const before = names.map(
    (name) =>
      [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
  );
  for (const name of names) {
    Object.defineProperty(globalThis, name, {
      value: name === "window" ? dom.window : dom.window[name],
      configurable: true,
      writable: true,
    });
  }
  try {
    return read();
  } finally {
    for (const [name, descriptor] of before) {
      if (descriptor === undefined) Reflect.deleteProperty(globalThis, name);
      else Object.defineProperty(globalThis, name, descriptor);
    }
  }
}

/**
 * A page `page_verify` can click through without a browser: each load draws
 * `source` afresh in jsdom. An element is hidden by an inline `display:none`
 * on it or around it, and one behind an open dialog takes no click.
 */
export function domPage(source: DomPageSource): Page {
  const draw = (): JSDOM => {
    const dom = new JSDOM(
      `<!doctype html><main data-dms-page-content>${source.content}</main>`,
    );
    source.run?.(dom.window.document);
    return dom;
  };
  let dom = draw();
  const context: BrowserContext = {
    request: { get: unused, post: unused },
    newPage: unused,
    route: unused,
  };
  const all = (selector: string) => () => [
    ...dom.window.document.querySelectorAll(selector),
  ];
  const page: Page = {
    async goto() {
      dom = draw();
      return null;
    },
    waitForFunction: async () => ({}),
    waitForTimeout: () => new Promise((resolve) => setImmediate(resolve)),
    locator: (selector) => locatorOf(page, all(selector)),
    getByRole: (role) => locatorOf(page, all(`[role=${role}]`)),
    evaluate: async <R, A>(read: (...args: A[]) => R, ...args: A[]) =>
      inWindow(dom, () => read(...args)),
    url: () => "http://dms.test/page",
    childFrames: () => [],
    frames: () => [],
    frameElement: unused,
    setViewportSize: async () => undefined,
    setContent: unused,
    pdf: unused,
    screenshot: unused,
    context: () => context,
    keyboard: { press: async () => undefined },
    close: async () => undefined,
    on: () => undefined,
    off: () => undefined,
  };
  return page;
}
