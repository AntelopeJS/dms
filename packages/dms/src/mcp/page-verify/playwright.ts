import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import type { SessionTicket } from "./accounts";

/**
 * The part of Playwright's API `page_verify` drives. Playwright's own
 * declarations do not compile under the TypeScript the DMS builds with, so
 * the module is loaded by name and checked against this shape at the door.
 */
export interface Chromium {
  launch(options: { headless: boolean }): Promise<Browser>;
}

/** How a browser context draws: its locale, its color scheme and, for a capture, its pixel density. */
export interface ContextOptions {
  locale: string;
  colorScheme: "light";
  deviceScaleFactor?: number;
  /** Emulates `prefers-reduced-motion: reduce`: charts and transitions draw their last frame at once. */
  reducedMotion?: "reduce";
}

export interface Browser {
  newContext(options: ContextOptions): Promise<BrowserContext>;
  close(): Promise<void>;
}

export interface ApiResponse {
  ok(): boolean;
  status(): number;
  json(): Promise<JsonValue>;
  text(): Promise<string>;
}

export interface ApiRequest {
  get(url: string): Promise<ApiResponse>;
  post(
    url: string,
    options: { data: SessionTicket; headers: { origin: string } },
  ): Promise<ApiResponse>;
}

export interface Request {
  method(): string;
  url(): string;
  failure(): { errorText: string } | null;
}

export interface Response {
  status(): number;
  url(): string;
  request(): Request;
}

export interface Route {
  request(): Request;
  continue(): Promise<void>;
  abort(errorCode: string): Promise<void>;
}

export interface BrowserContext {
  request: ApiRequest;
  newPage(): Promise<Page>;
  route(url: string, handler: (route: Route) => Promise<void>): Promise<void>;
}

export interface ConsoleMessage {
  type(): string;
  text(): string;
}

export interface Locator {
  first(): Locator;
  last(): Locator;
  nth(index: number): Locator;
  locator(selector: string): Locator;
  count(): Promise<number>;
  click(options?: { timeout: number }): Promise<void>;
  fill(value: string): Promise<void>;
  getAttribute(name: string): Promise<string | null>;
  innerText(options?: { timeout: number }): Promise<string>;
  isVisible(): Promise<boolean>;
  isEnabled(): Promise<boolean>;
  boundingBox(): Promise<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>;
  evaluateAll<R>(fn: (elements: Element[]) => R): Promise<R>;
  evaluateAll<R, A>(fn: (elements: Element[], arg: A) => R, arg: A): Promise<R>;
  /** A PNG of the element; `style` is a stylesheet applied while it is taken. */
  screenshot(options: { type: "png"; style?: string }): Promise<Buffer>;
  page(): Page;
}

/** An element a frame sits in, which a function can read in the page that holds it. */
export interface ElementHandle {
  evaluate<R>(fn: (element: Element) => R): Promise<R>;
}

/** What a page and a frame both offer: navigation, waiting, locating and evaluating. */
export interface Frame {
  goto(
    url: string,
    options: { waitUntil: "load"; timeout?: number },
  ): Promise<Response | null>;
  waitForFunction(
    expression: string,
    arg: undefined,
    options: { timeout: number },
  ): Promise<object>;
  waitForTimeout(ms: number): Promise<void>;
  locator(selector: string): Locator;
  evaluate<R>(fn: () => R): Promise<R>;
  url(): string;
  childFrames(): Frame[];
  /** The element of the parent document this frame is drawn in. */
  frameElement(): Promise<ElementHandle>;
}

/** What `Page.pdf` takes of Chromium's print options. */
export interface PdfOptions {
  format: "A4";
  printBackground: boolean;
  displayHeaderFooter: boolean;
  headerTemplate: string;
  footerTemplate: string;
  preferCSSPageSize: boolean;
}

export interface Page extends Frame {
  evaluate<R>(fn: () => R): Promise<R>;
  evaluate<R, A>(fn: (arg: A) => R, arg: A): Promise<R>;
  waitForFunction(
    expression: string,
    arg: undefined,
    options: { timeout: number },
  ): Promise<object>;
  waitForFunction<A>(
    fn: (arg: A) => boolean,
    arg: A,
    options: { timeout: number },
  ): Promise<object>;
  setViewportSize(size: { width: number; height: number }): Promise<void>;
  setContent(html: string, options: { waitUntil: "load" }): Promise<void>;
  pdf(options: PdfOptions): Promise<Buffer>;
  frames(): Frame[];
  /** A PNG of the page; `clip` keeps one rectangle of it, in CSS pixels. */
  screenshot(options: {
    type: "png";
    style?: string;
    clip?: { x: number; y: number; width: number; height: number };
  }): Promise<Buffer>;
  context(): BrowserContext;
  getByRole(role: string): Locator;
  keyboard: { press(key: string): Promise<void> };
  close(): Promise<void>;
  on(event: "console", listener: (message: ConsoleMessage) => void): void;
  on(event: "pageerror", listener: (error: Error) => void): void;
  on(event: "response", listener: (response: Response) => void): void;
  on(
    event: "request" | "requestfailed",
    listener: (request: Request) => void,
  ): void;
  off(
    event: "request" | "requestfailed",
    listener: (request: Request) => void,
  ): void;
}

const LaunchableSchema = z.object({ launch: z.function() });

/** Installs browsers into Playwright's cache; `false` when the environment forbids downloads. */
type InstallBrowsers = (browsers: string[]) => Promise<false | undefined>;

/** Playwright's registry module, holding the installer its `install` command runs. */
const BrowserInstallerSchema = z.object({
  installBrowsersForNpmInstall: z.custom<InstallBrowsers>(
    (installer) => z.function().safeParse(installer).success,
  ),
});

/** Playwright's core bundle, parsed down to its browser installer. */
export const CoreBundleSchema = z
  .object({ registry: BrowserInstallerSchema })
  .transform((bundle) => bundle.registry);

/**
 * Reads the Chromium launcher of a loaded Playwright module. The launcher
 * passes through as loaded: a parsed copy of a function would call it on
 * another receiver.
 */
export const PlaywrightModuleSchema = z.object({
  chromium: z.custom<Chromium>(
    (launcher) => LaunchableSchema.safeParse(launcher).success,
  ),
});
