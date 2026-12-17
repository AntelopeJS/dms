import {
  DESIGN_API,
  type DesignDocument,
} from "../../layers/dms-ui/app/entries/utils/designSystem";
import type { SummaryPhrase } from "../../layers/dms-ui/app/entries/utils/mockupVersions";
import { compiledComponents } from "./mockup-design-values";
import {
  fakeComponentsCss,
  fakeComponentUi,
  fakeValues,
  rolesOf,
  type FakeDesign,
} from "./mockup-design-backend";

/** One version of the fake design system: the document it held, and the logo files its `brand/` folder held. */
export interface FakeDesignVersion {
  seq: number;
  at: string;
  by: "ai" | "you" | "disk";
  summary: string;
  phrases?: SummaryPhrase[];
  parent?: number;
  document: DesignDocument;
  /** The data URL of each file of `brand/`, by the path the document names it by. */
  logos: Record<string, string>;
}

type Init = { method?: string; body?: unknown };

/** The fake history routes of one design system, over the fake `design/` routes it makes the newest version of. */
export interface FakeDesignHistory {
  name: string;
  platform: boolean;
  /** The versions, newest first. */
  versions: FakeDesignVersion[];
  /** Each request the history routes answered, as `METHOD url`. */
  requests: string[];
  /** What `restore` answers instead of making a version, as the builder refuses a version that no longer compiles. */
  refusal?: string;
  /** Records a version of the design system as `design/` holds it, as an edit would. */
  record: (
    by: FakeDesignVersion["by"],
    summary: string,
    phrases?: SummaryPhrase[],
  ) => FakeDesignVersion;
  /** The answer to a history route, or undefined for another URL. */
  answer: (url: string, init?: Init) => Promise<object> | undefined;
}

const RADIUS_OF_PALETTE = new Map([
  ["dms", "sm"],
  ["violet", "md"],
  ["emerald", "lg"],
]);

/** A document that names `brand` and gives `role` the palette `palette`, with a logo file when `logo` is set, and a button radius that tells the palettes apart: `sm` for dms, `md` for violet, `lg` for emerald. */
export function brandDocument(
  brand: string,
  palette: string,
  logo?: string,
): DesignDocument {
  return {
    theme: {
      brand: {
        name: brand,
        ...(logo && { logo: { default: { light: logo } } }),
      },
      roles: { primary: palette },
      components: {
        button: { "*": { radius: RADIUS_OF_PALETTE.get(palette) ?? "none" } },
      },
    },
    tokens: { base: {}, light: {}, dark: {} },
  };
}

/** The logo files of the first and the third version, as data URLs of valid base64; the tests compare the first's. */
export const V1_LOGO = "data:image/svg+xml;base64,djE=";
const SERVED_LOGO = "/@dms-design/systems/omnitec/brand/logo-v3.svg";

/** What the page previews are sent while nothing is previewed and the fake's system `omnitec`, which is not the platform's, is written: no variable, and the files of its own folder, which the dashboard's stylesheet does not draw, and the atoms of its written design. */
export const WRITTEN_VARIABLES = {
  light: {},
  dark: {},
  atoms: compiledComponents({ button: { "*": { radius: "lg" } } }),
  assets: {
    faces: "/@dms-design/systems/omnitec/faces.css?v=v1",
    logo: {
      default: { light: SERVED_LOGO, dark: SERVED_LOGO },
      collapsed: { light: SERVED_LOGO, dark: SERVED_LOGO },
    },
  },
};
const V3_LOGO = "data:image/svg+xml;base64,djM=";

const AT = (day: number, hour: number): string =>
  new Date(2026, 11, day, hour, 0).toISOString();

/** The versions of a fresh history, oldest first: three versions of one brand, each with another primary palette. */
const FIRST_VERSIONS: Omit<FakeDesignVersion, "at">[] = [
  {
    seq: 1,
    by: "disk",
    summary: "First recorded state",
    document: brandDocument("Omnitec", "dms", "brand/logo-v1.svg"),
    logos: { "brand/logo-v1.svg": V1_LOGO },
  },
  {
    seq: 2,
    by: "you",
    summary: "Primary colour to violet",
    document: brandDocument("Omnitec", "violet", "brand/logo-v1.svg"),
    logos: { "brand/logo-v1.svg": V1_LOGO },
  },
  {
    seq: 3,
    by: "ai",
    summary: "Brand renamed",
    document: brandDocument("Omnitec Labs", "emerald", "brand/logo-v3.svg"),
    logos: { "brand/logo-v3.svg": V3_LOGO },
  },
];

/**
 * The history of design system `name`, three versions old: the fake design
 * answers with the newest. A restore makes a new version holding the content
 * of the restored one and writes it to the fake design, as the builder does.
 */
export function fakeDesignHistory(
  design: FakeDesign,
  name: string,
  platform: boolean,
): FakeDesignHistory {
  const versions = FIRST_VERSIONS.map((version, index) => ({
    ...version,
    at: AT(10, 9 + index),
    ...(index > 0 && { parent: version.seq - 1 }),
  })).reverse();
  const [newest] = versions;
  if (newest) design.document = newest.document;
  design.system = { name, platform, seq: versions.length };
  const base = `${DESIGN_API}/systems/${encodeURIComponent(name)}/history`;
  const history: FakeDesignHistory = {
    name,
    platform,
    versions,
    requests: [],
    record: (by, summary, phrases) => {
      const version: FakeDesignVersion = {
        seq: (history.versions[0]?.seq ?? 0) + 1,
        at: AT(11, 10 + history.versions.length),
        by,
        summary,
        ...(phrases && { phrases }),
        parent: history.versions[0]?.seq,
        document: design.document,
        logos: history.versions[0]?.logos ?? {},
      };
      history.versions.unshift(version);
      return version;
    },
    answer: (url, init) => {
      if (!url.startsWith(base)) return undefined;
      history.requests.push(`${init?.method ?? "GET"} ${url}`);
      return Promise.resolve(route(url.slice(base.length), init));
    },
  };

  function summaryOf({
    seq,
    at,
    by,
    summary,
    phrases,
    parent,
  }: FakeDesignVersion) {
    return {
      seq,
      at,
      by,
      summary,
      ...(phrases && { phrases }),
      ...(parent !== undefined && { parent }),
    };
  }

  function route(rest: string, init?: Init) {
    if (rest === "") {
      return { system: { name, platform }, versions: versions.map(summaryOf) };
    }
    const [, seqText, action] = /^\/(\d+)(\/restore)?$/.exec(rest) ?? [];
    const found = versions.find(({ seq }) => seq === Number(seqText));
    if (!found) throw Object.assign(new Error("not found"), { status: 404 });
    if (!action) {
      const document = found.document;
      return {
        ok: true,
        data: {
          ...summaryOf(found),
          current: versions[0]?.seq ?? found.seq,
          preview: {
            values: fakeValues(document),
            increasedContrast: fakeValues(document),
            colors: Object.fromEntries(rolesOf(document)),
            componentsCss: fakeComponentsCss(document),
            ui: fakeComponentUi(document),
          },
          document,
          logos: found.logos,
        },
      };
    }
    if (init?.method !== "POST") throw new Error("a restore is a POST");
    if (history.refusal) {
      return {
        ok: false,
        error: { code: "invalid_config", detail: history.refusal },
      };
    }
    design.document = found.document;
    design.version += 1;
    const made = history.record("you", `Restored version ${found.seq}`);
    made.parent = found.seq;
    made.document = found.document;
    made.logos = found.logos;
    return { ok: true, data: { seq: made.seq } };
  }

  return history;
}
