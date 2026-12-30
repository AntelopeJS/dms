import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { DesignOperations } from "../../mockup";
import { ENGINE_DESIGN } from "./design-engine";
import {
  MOCKUP_API,
  type ServedMockups,
  serveMockupRoutes,
} from "./mockup-routes";

export const BASE = `${MOCKUP_API}/desk`;

export const SPEC = {
  version: 1,
  title: "Desk",
  pages: [
    { id: "home", title: "Home", tree: [{ type: "KpiCard", options: {} }] },
    { id: "orders", title: "Orders", tree: [{ type: "KpiCard", options: {} }] },
  ],
};

export const WEBP = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.from([0x1a, 0, 0, 0]),
  Buffer.from("WEBPVP8 "),
  Buffer.from("first"),
]);
export const WEBP_NEXT = Buffer.concat([
  WEBP.subarray(0, 20),
  Buffer.from("second"),
]);
export const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("png"),
]);

export const dataUrl = (bytes: Buffer, type = "image/webp") =>
  `data:${type};base64,${bytes.toString("base64")}`;

export const pagesSpec = (...ids: string[]) =>
  JSON.stringify({
    version: 1,
    title: "Desk",
    pages: ids.map((id) => ({
      id,
      title: id,
      tree: [{ type: "KpiCard", options: {} }],
    })),
  });

const cardImageSchema = z.object({
  capturedAt: z.string(),
  isCurrent: z.boolean(),
  locale: z.string().optional(),
});
const listSchema = z.object({
  results: z.array(
    z.object({
      name: z.string(),
      captures: z.object({
        light: cardImageSchema.optional(),
        dark: cardImageSchema.optional(),
      }),
    }),
  ),
});
export const uploadedSchema = z.object({ capturedAt: z.string() });
export const stateSchema = z.object({
  firstPageDrawing: z.string().optional(),
});

export type Scheme = "light" | "dark";

/** The card image the list shows of `scheme`, or undefined when it shows none. */
export async function listedImage(
  owner: { get: (url: string) => Promise<{ data: unknown }> },
  scheme: Scheme,
) {
  const listed = await owner.get(MOCKUP_API);
  return listSchema.parse(listed.data).results[0]?.captures[scheme];
}

/** The design routes, with the design a test sets. */
function designNamed(running: { design: string }): DesignOperations {
  return {
    ...ENGINE_DESIGN,
    fingerprint: async () => running.design,
  };
}

/** What a test sets of the running DMS and the design the images are judged by. */
export interface Running {
  design: string;
  dms: string;
}

/** Serves the mockup `desk`, whose design and DMS version the test sets through `running`. */
export function serveCaptures(running: Running) {
  return serveMockupRoutes(JSON.stringify(SPEC), {
    design: designNamed(running),
    dmsVersion: () => running.dms,
  });
}

const recordSchema = z.object({
  format: z.number(),
  schemes: z.record(z.string(), z.unknown()),
});
export const refusalSchema = z.object({ message: z.string() });

/** The requests the first-page image tests send, and what they read back. */
export function captureClient(served: () => ServedMockups, running: Running) {
  async function drawing(): Promise<string> {
    const state = await served().owner.get(BASE);
    return String(stateSchema.parse(state.data).firstPageDrawing);
  }

  async function put(
    body: Buffer,
    {
      scheme = "light",
      page = "home",
      type = "image/webp",
      locale = "en",
    }: {
      scheme?: string;
      page?: string;
      type?: string;
      locale?: string;
    } = {},
  ) {
    const query = new URLSearchParams({
      page,
      drawing: await drawing(),
      design: running.design,
      locale,
    });
    if (scheme) query.set("scheme", scheme);
    return served().owner.put(`${BASE}/capture?${query}`, body, {
      headers: { "Content-Type": type },
      validateStatus: () => true,
    });
  }

  const schemeQuery = (scheme: string | null) =>
    scheme === null ? "" : `?scheme=${scheme}`;

  const get = (scheme: string | null = "light") =>
    served().owner.get(`${BASE}/capture${schemeQuery(scheme)}`, {
      responseType: "arraybuffer",
      validateStatus: () => true,
    });

  const remove = (scheme: string | null) =>
    served().owner.delete(`${BASE}/capture${schemeQuery(scheme)}`, {
      validateStatus: () => true,
    });

  const listed = (scheme: Scheme) => listedImage(served().owner, scheme);

  async function files(): Promise<string[]> {
    return (await readdir(join(served().dir, "mockups", "desk")))
      .filter((file) => /^capture(-light|-dark)?\.(webp|png)$/.test(file))
      .sort();
  }

  async function record() {
    const text = await readFile(
      join(served().dir, "mockups", "desk", "capture.json"),
      "utf8",
    );
    return recordSchema.parse(JSON.parse(text));
  }

  return { drawing, put, get, remove, listed, files, record };
}
