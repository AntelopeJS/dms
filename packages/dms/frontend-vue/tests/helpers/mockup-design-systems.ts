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

/** The system the mockup reads: the one its spec names when the project lists it, else the ★, else `default`. */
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
