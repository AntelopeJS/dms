import { z } from "zod";
import { DESIGN_API } from "../../layers/dms-ui/app/entries/utils/designSystem";
import type { FakeDesign } from "./mockup-design-backend";

/** A named design system of the fake project, as `GET /systems` lists it. */
export interface FakeSystem {
  name: string;
  platform: boolean;
  seq: number;
}

const systemBody = z.object({ name: z.string(), from: z.string().optional() });
const platformBody = z.object({ system: z.string() });

/** One system the fake project made on request: the name asked for and the system copied, if any. */
export type MadeSystem = z.infer<typeof systemBody>;

const DEFAULT_SYSTEM: FakeSystem = { name: "default", platform: true, seq: 1 };
const DEFAULT_SYSTEMS: readonly FakeSystem[] = [DEFAULT_SYSTEM];

export function readSystem(design: FakeDesign): FakeSystem {
  const systems = design.systems ?? DEFAULT_SYSTEMS;
  const read =
    systems.find(({ name }) => name === design.mockupDesign) ??
    systems.find((system) => system.platform) ??
    systems[0] ??
    DEFAULT_SYSTEM;
  return { ...read, seq: design.version };
}

/** The systems the fake project lists: the ones a test set, else the `default` system alone. */
function listed(design: FakeDesign): FakeSystem[] {
  return design.systems ?? [...DEFAULT_SYSTEMS];
}

function sortedSystems(systems: readonly FakeSystem[]): FakeSystem[] {
  return [...systems].sort((left, right) =>
    left.name === "default"
      ? -1
      : right.name === "default"
        ? 1
        : left.name.localeCompare(right.name),
  );
}

function freeName(systems: readonly FakeSystem[], name: string): string {
  const taken = new Set(systems.map((system) => system.name));
  let candidate = name;
  for (let next = 2; taken.has(candidate); next += 1) {
    candidate = `${name}-${next}`;
  }
  return candidate;
}

/** The mockups other than the one the viewer edits that name a system, and the versions its history keeps. */
export interface FakeUses {
  mockups: string[];
  versions: number;
}

/** The mockup the fake viewer edits, which a deletion of the system it names is refused for. */
const EDITED_MOCKUP = "demo";

/** What `GET /systems/:name/uses` and `DELETE /systems/:name` answer, or undefined for another route. */
function nameRoute(
  design: FakeDesign,
  url: string,
  init: { method?: string; body?: unknown } | undefined,
) {
  const named = /^\/api\/mockup-design\/systems\/([^/]+)(\/uses)?$/u.exec(url);
  if (!named?.[1]) return undefined;
  const name = decodeURIComponent(named[1]);
  if (named[2]) {
    design.usesRead.push(name);
    return design.uses[name] ?? { mockups: [], versions: 1 };
  }
  if (init?.method !== "DELETE") return undefined;
  design.deleted.push(name);
  const system = listed(design).find((each) => each.name === name);
  if (name === "default" || system?.platform) {
    return {
      ok: false,
      error: {
        code: "unsupported",
        detail: name === "default" ? "default" : "platform",
      },
    };
  }
  const blockedBy = design.blockedBy ?? [
    ...(design.uses[name]?.mockups ?? []),
    ...(design.mockupDesign === name ? [EDITED_MOCKUP] : []),
  ];
  if (blockedBy.length > 0) {
    return { ok: false, error: { code: "referential_integrity", blockedBy } };
  }
  design.systems = listed(design).filter((each) => each.name !== name);
  return { ok: true, data: { systems: design.systems } };
}

/** What the routes of the named systems answer, or undefined for another route. */
export function systemsRoute(
  design: FakeDesign,
  url: string,
  init: { method?: string; body?: unknown } | undefined,
) {
  if (url === `${DESIGN_API}/systems` && init?.method === "POST") {
    const asked = systemBody.parse(init.body);
    design.made.push(asked);
    const made = {
      name: freeName(listed(design), asked.name),
      platform: false,
      seq: 1,
    };
    design.systems = sortedSystems([...listed(design), made]);
    return { ok: true, data: made };
  }
  if (url === `${DESIGN_API}/systems`) {
    return { systems: listed(design) };
  }
  const named = nameRoute(design, url, init);
  if (named) return named;
  if (url === `${DESIGN_API}/platform` && init?.method === "PUT") {
    const { system } = platformBody.parse(init.body);
    design.moved.push(system);
    design.systems = listed(design).map((each) => ({
      ...each,
      platform: each.name === system,
    }));
    return { systems: design.systems };
  }
  return undefined;
}
