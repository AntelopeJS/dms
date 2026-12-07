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
  format: AgendaFormat;
  t: (key: string, params?: NamedValue) => string;
}

/** The configuration a placement reads, from the resolved options. */
export function dragConfig(
  options: ResolvedAgendaOptions,
  hiddenDays: number[],
): AgendaDragConfig {
  return {
    timeZone: options.timeZone,
    hiddenDays,
    snapMinutes: AGENDA_SNAP_MINUTES,
    defaultDurationMinutes: AGENDA_DEFAULT_DURATION_MINUTES,
    minDurationMinutes: AGENDA_SNAP_MINUTES,
  };
}

/** The drag configuration of the view drawn. */
export const viewDragConfig = (deps: AgendaDragDeps): AgendaDragConfig =>
  dragConfig(deps.options.value, deps.view.value.hiddenDays);

/** What a key's move reads of the view. */
export function viewNudgeContext(deps: AgendaDragDeps): AgendaNudgeContext {
  const config = viewDragConfig(deps);
  return {
    snapMinutes: config.snapMinutes,
    hiddenDays: config.hiddenDays,
    timeZone: config.timeZone,
  };
}

/** The preview of a drag over a target: where it lands. */
export function buildPreview(
  deps: AgendaDragDeps,
  source: AgendaDragSource,
  target: AgendaDropTarget,
): AgendaDragPreview {
  return {
    kind: source.kind,
    ...(source.kind !== "create" && { occurrenceKey: source.occurrence.key }),
    ...placeDrag(source, target, viewDragConfig(deps)),
  };
}

/** Both previews draw the same: the views need no update. */
export function samePreview(
  a: AgendaDragPreview | null,
  b: AgendaDragPreview | null,
): boolean {
  if (!a || !b) return a === b;
  return samePlacement(a, b) && a.kind === b.kind;
}
