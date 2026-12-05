import type { DesignUpdate, OpResult } from "@antelopejs/interface-dms-builder";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "./design-harness";

export const WOFF2 = Buffer.concat([Buffer.from("wOF2"), Buffer.alloc(12)]);
export const OFL =
  "Copyright 2018 The Fraunces Project Authors\n\nThis Font Software is licensed under the SIL Open Font License, Version 1.1.\n";
export const GSTATIC = "https://fonts.gstatic.com/s";

export interface Face {
  subset: string;
  weight: number;
  url: string;
  family?: string;
  style?: string;
}

export function stylesheet(family: string, faces: Face[]): string {
  return faces
    .map(
      (face) => `/* ${face.subset} */
@font-face {
  font-family: '${face.family ?? family}';
  font-style: ${face.style ?? "normal"};
  font-weight: ${face.weight};
  font-display: swap;
  src: url(${face.url}) format('woff2');
  unicode-range: U+0000-00FF;
}
`,
    )
    .join("");
}

export function variableFaces(slug: string): Face[] {
  return [400, 500, 600, 700].flatMap((weight) =>
    ["vietnamese", "latin-ext", "latin"].map((subset) => ({
      subset,
      weight,
      url: `${GSTATIC}/${slug}/v38/${subset}.woff2`,
    })),
  );
}

interface Fetched {
  url: string;
  userAgent: string | null;
}

const realFetch = globalThis.fetch;
let requests: Fetched[] = [];

/** The requests the fake answered since `serveGoogle`, in order. */
export function googleRequests(): readonly Fetched[] {
  return requests;
}

/** The category Google Fonts gives a family, as its metadata answers it; others are Sans Serif. */
export const CATEGORIES = new Map([
  ["Fraunces", "Serif"],
  ["JetBrains Mono", "Monospace"],
  ["Abril Fatface", "Display"],
]);

export function serveGoogle(
  stylesheets: ReadonlyMap<string, string>,
  respond: (url: string) => Response | undefined = () => undefined,
): void {
  requests = [];
  globalThis.fetch = async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const url = input instanceof Request ? input.url : String(input);
    requests.push({
      url,
      userAgent: new Headers(init?.headers).get("user-agent"),
    });
    const answer = respond(url);
    if (answer !== undefined) return answer;
    const { hostname, pathname, searchParams } = new URL(url);
    if (hostname === "fonts.googleapis.com") {
      const family = (searchParams.get("family") ?? "").split(":")[0] ?? "";
      const css = stylesheets.get(family);
      return css === undefined
        ? new Response("Font family not found", { status: 400 })
        : new Response(css);
    }
    if (hostname === "fonts.google.com") {
      const family = decodeURIComponent(pathname.split("/").at(-1) ?? "");
      return stylesheets.has(family)
        ? new Response(
            `)]}'\n${JSON.stringify({ family, category: CATEGORIES.get(family) ?? "Sans Serif" })}`,
          )
        : new Response("Not found", { status: 404 });
    }
    if (hostname === "raw.githubusercontent.com") {
      return pathname.endsWith("/OFL.txt")
        ? new Response(OFL)
        : new Response("", { status: 404 });
    }
    return pathname.endsWith("/LICENSE")
      ? new Response(OFL)
      : new Response(new Uint8Array(WOFF2));
  };
}

export const FRAUNCES = new Map([
  ["Fraunces", stylesheet("Fraunces", variableFaces("fraunces"))],
]);

export function headingFont(stack: string[] | null): DesignUpdate {
  return {
    action: "Set the heading font",
    tokens: {
      base: {
        font: {
          heading:
            stack === null ? null : { $type: "fontFamily", $value: stack },
        },
      },
    },
  };
}

export function refusalOf<T>(result: OpResult<T>): string {
  return !result.ok && "detail" in result.error ? result.error.detail : "";
}

export function withDesignFixture(this: Mocha.Suite): void {
  this.timeout(OP_TIMEOUT);
  beforeEach(() => {
    createDesignFixture();
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    destroyDesignFixture();
  });
}
