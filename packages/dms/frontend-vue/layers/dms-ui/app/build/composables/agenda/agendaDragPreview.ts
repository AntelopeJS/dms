import type { NamedValue } from "vue-i18n";

import type { Ref } from "vue";
import type {
  AgendaContext,
  AgendaFormat,
  AgendaRange,
  ResolvedAgendaOptions,
  ResolvedAgendaView,
} from "./agendaModel";
import type { AgendaDragPreview, AgendaDropTarget } from "./agendaDragModel";
import { placeDrag } from "./agendaDragMath";
import { samePlacement } from "./agendaDragBasics";
import type { AgendaDragConfig, AgendaDragSource } from "./agendaDragBasics";
import {
  AGENDA_DEFAULT_DURATION_MINUTES,
  AGENDA_SNAP_MINUTES,
} from "./agendaOptions";
import type { AgendaNudgeContext } from "./agendaDragKeys";

/** What the drag engine needs of the agenda (`useAgenda` passes its context's parts). */
export interface AgendaDragDeps {
  options: Readonly<Ref<ResolvedAgendaOptions>>;
  /** The view drawn: its hidden days. */
  view: Readonly<Ref<ResolvedAgendaView>>;
  /** The range shown: a drag in progress ends when it moves. */
  range: Readonly<Ref<AgendaRange>>;
  apply: AgendaContext["apply"];
  createAt: AgendaContext["createAt"];
  /** Whether events can be dropped, or created, on the resource (`editable: false` refuses). */
  isResourceEditable: (resourceId: string) => boolean;
  format: AgendaFormat;
  t: (key: string, params?: NamedValue) => string;
}

/**
 * The step a drag snaps its times to in a view: a timeline by hour snaps to
 * its `slotMinutes`, by slot to the minute (the target is already a slot
 * start or end); every other view to the agenda's snap.
 */
export function viewSnapMinutes(view: ResolvedAgendaView): number {
  if (view.type !== "timeline") return AGENDA_SNAP_MINUTES;
  if (view.scale === "hour") return view.slotMinutes;
  return view.scale === "slot" ? 1 : AGENDA_SNAP_MINUTES;
}

/** The configuration a placement reads, from the resolved options. */
export function dragConfig(
  options: ResolvedAgendaOptions,
  hiddenDays: number[],
  snapMinutes = AGENDA_SNAP_MINUTES,
): AgendaDragConfig {
  return {
    timeZone: options.timeZone,
    hiddenDays,
    snapMinutes,
    defaultDurationMinutes: AGENDA_DEFAULT_DURATION_MINUTES,
    minDurationMinutes: AGENDA_SNAP_MINUTES,
  };
}

/** The drag configuration of the view drawn. */
export const viewDragConfig = (deps: AgendaDragDeps): AgendaDragConfig =>
  dragConfig(
    deps.options.value,
    deps.view.value.hiddenDays,
    viewSnapMinutes(deps.view.value),
  );

/** What a key's move reads of the view: a key moves a timeline by hour by its step, every other view by the agenda's snap. */
export function viewNudgeContext(deps: AgendaDragDeps): AgendaNudgeContext {
  const config = viewDragConfig(deps);
  const { view } = deps;
  const isByHour =
    view.value.type === "timeline" && view.value.scale === "hour";
  return {
    snapMinutes: isByHour ? config.snapMinutes : AGENDA_SNAP_MINUTES,
    hiddenDays: config.hiddenDays,
    timeZone: config.timeZone,
  };
}

/**
 * The resource a drag is drawn in: a move goes where it drops, a resize stays
 * in the resource of the chip it began on, a created range in the resource it
 * began in.
 */
function previewResource(
  source: AgendaDragSource,
  target: AgendaDropTarget,
): string | undefined {
  if (source.kind === "move") return target.resourceId;
  if (source.kind === "create")
    return source.origin?.resourceId ?? target.resourceId;
  return source.resourceId;
}

/** Whether a drag may land over `target`: a move or a created range is refused on a resource that is not editable. */
export function isDropAllowed(
  deps: AgendaDragDeps,
  source: AgendaDragSource,
  target: AgendaDropTarget,
): boolean {
  const resourceId = previewResource(source, target);
  if (resourceId === undefined) return true;
  if (source.kind !== "move" && source.kind !== "create") return true;
  return deps.isResourceEditable(resourceId);
}

/** The preview of a drag over a target: where it lands. */
export function buildPreview(
  deps: AgendaDragDeps,
  source: AgendaDragSource,
  target: AgendaDropTarget,
): AgendaDragPreview {
  const resourceId = previewResource(source, target);
  return {
    kind: source.kind,
    ...(source.kind !== "create" && { occurrenceKey: source.occurrence.key }),
    ...placeDrag(source, target, viewDragConfig(deps)),
    ...(resourceId !== undefined && { resourceId }),
  };
}

/** Both previews draw the same: the views need no update. */
export function samePreview(
  a: AgendaDragPreview | null,
  b: AgendaDragPreview | null,
): boolean {
  if (!a || !b) return a === b;
  return (
    samePlacement(a, b) && a.kind === b.kind && a.resourceId === b.resourceId
  );
}
