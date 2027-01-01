import type { JsonValue } from "../../../../dms-core/app/types/json";
import {
  isBoolean,
  isNumber,
  isString,
} from "../../../../dms-core/app/utils/type-check";
import type { WorldPoint } from "../../components/flow-canvas/canvasCamera";
import { isObjectValue } from "../utils/json";
import type { OverviewFrame } from "../utils/mockupOverview";
import type {
  CustomerArrow,
  CustomerDiagram,
  CustomerFlow,
  CustomerFlowStep,
  CustomerPage,
  CustomerPicture,
  CustomerSection,
  CustomerSpace,
  CustomerVersionView,
} from "./customerFile";

type Read<Value> = (value: JsonValue | undefined) => Value | undefined;

/** Each entry of `value` as `read` reads it; undefined when `value` is no list or one entry does not read. */
function listOf<Entry>(
  value: JsonValue | undefined,
  read: Read<Entry>,
): Entry[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const entries: Entry[] = [];
  for (const entry of value) {
    const next = read(entry);
    if (next === undefined) return undefined;
    entries.push(next);
  }
  return entries;
}

/** What `read` reads of `value` when it is there: null when it is absent, undefined when it does not read. */
function optional<Value>(
  value: JsonValue | undefined,
  read: Read<Value>,
): Value | null | undefined {
  return value === undefined ? null : read(value);
}

const text: Read<string> = (value) => (isString(value) ? value : undefined);
const texts: Read<string[]> = (value) => listOf(value, text);

const point: Read<WorldPoint> = (value) => {
  if (!isObjectValue(value)) return undefined;
  const { x, y } = value;
  return isNumber(x) && isNumber(y) ? { x, y } : undefined;
};

const picture: Read<CustomerPicture> = (value) => {
  if (!isObjectValue(value)) return undefined;
  const { thumbnail, full, height } = value;
  return isString(thumbnail) && isString(full) && isNumber(height)
    ? { thumbnail, full, height }
    : undefined;
};

const page: Read<CustomerPage> = (value) => {
  if (!isObjectValue(value)) return undefined;
  const { id, title } = value;
  const section = optional(value.section, text);
  const space = optional(value.space, text);
  const shown = optional(value.picture, picture);
  const stateOf = optional(value.stateOf, text);
  const states = optional(value.states, (list) => listOf(list, page));
  const isPage =
    isString(id) &&
    isString(title) &&
    section !== undefined &&
    space !== undefined &&
    shown !== undefined &&
    stateOf !== undefined &&
    states !== undefined;
  if (!isPage) return undefined;
  return {
    id,
    title,
    ...(section !== null && { section }),
    ...(space !== null && { space }),
    ...(shown !== null && { picture: shown }),
    ...(stateOf !== null && { stateOf }),
    ...(states !== null && { states }),
  };
};

const frame: Read<OverviewFrame> = (value) => {
  if (!isObjectValue(value) || !isString(value.id)) return undefined;
  const { rect } = value;
  if (!isObjectValue(rect)) return undefined;
  const { x, y, width, height } = rect;
  return isNumber(x) && isNumber(y) && isNumber(width) && isNumber(height)
    ? { id: value.id, rect: { x, y, width, height } }
    : undefined;
};

const section: Read<CustomerSection> = (value) => {
  if (!isObjectValue(value)) return undefined;
  const { text: words, x, y, width } = value;
  return isString(words) && isNumber(x) && isNumber(y) && isNumber(width)
    ? { text: words, x, y, width }
    : undefined;
};

const arrowLabel: Read<{ text: string; at: WorldPoint }> = (value) => {
  if (!isObjectValue(value) || !isString(value.text)) return undefined;
  const at = point(value.at);
  return at ? { text: value.text, at } : undefined;
};

const arrow: Read<CustomerArrow> = (value) => {
  if (!isObjectValue(value)) return undefined;
  const { from, to, kind, isTwoWay } = value;
  const points = listOf(value.points, point);
  const label = optional(value.label, arrowLabel);
  const isArrow =
    isString(from) &&
    isString(to) &&
    (kind === "link" || kind === "parent") &&
    isBoolean(isTwoWay);
  if (!isArrow || !points || label === undefined) return undefined;
  return { from, to, kind, isTwoWay, points, ...(label !== null && { label }) };
};

const diagram: Read<CustomerDiagram> = (value) => {
  if (!isObjectValue(value)) return undefined;
  const frames = listOf(value.frames, frame);
  const sections = listOf(value.sections, section);
  const arrows = listOf(value.arrows, arrow);
  return frames && sections && arrows
    ? { frames, sections, arrows }
    : undefined;
};

const step: Read<CustomerFlowStep> = (value) => {
  if (!isObjectValue(value)) return undefined;
  const { page: id, text: words } = value;
  return isString(id) && isString(words)
    ? { page: id, text: words }
    : undefined;
};

const branch: Read<NonNullable<CustomerFlow["branches"]>[number]> = (value) => {
  if (!isObjectValue(value)) return undefined;
  const { after, when } = value;
  const steps = listOf(value.steps, step);
  return isNumber(after) && isString(when) && steps
    ? { after, when, steps }
    : undefined;
};

const flow: Read<CustomerFlow> = (value) => {
  if (!isObjectValue(value)) return undefined;
  const { id, role, chapter, title } = value;
  const steps = listOf(value.steps, step);
  const description = optional(value.description, text);
  const rules = optional(value.rules, texts);
  const branches = optional(value.branches, (list) => listOf(list, branch));
  const spaces = optional(value.spaces, texts);
  const isFlow =
    isString(id) &&
    isString(role) &&
    isString(chapter) &&
    isString(title) &&
    steps !== undefined &&
    description !== undefined &&
    rules !== undefined &&
    branches !== undefined &&
    spaces !== undefined;
  if (!isFlow) return undefined;
  return {
    id,
    role,
    chapter,
    title,
    steps,
    ...(description !== null && { description }),
    ...(rules !== null && { rules }),
    ...(branches !== null && { branches }),
    ...(spaces !== null && { spaces }),
  };
};

const space: Read<CustomerSpace> = (value) => {
  if (!isObjectValue(value)) return undefined;
  const { id, title } = value;
  const drawn = diagram(value.diagram);
  return isString(id) && isString(title) && drawn
    ? { id, title, diagram: drawn }
    : undefined;
};

/** The view of an older version `value` holds, as the staging answers it; undefined when any part of it does not read. */
export function parseVersionView(
  value: JsonValue | undefined,
): CustomerVersionView | undefined {
  if (!isObjectValue(value) || !isString(value.title)) return undefined;
  const pages = listOf(value.pages, page);
  const drawn = diagram(value.diagram);
  const spaces = listOf(value.spaces, space);
  const flows = listOf(value.flows, flow);
  return pages && drawn && spaces && flows
    ? { title: value.title, pages, diagram: drawn, spaces, flows }
    : undefined;
}
