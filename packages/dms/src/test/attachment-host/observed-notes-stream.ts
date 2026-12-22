import {
  EventField,
  RegisterEventStream,
  TimeField,
  WorkspaceEvent,
} from "@antelopejs/interface-event-store";

export const OBSERVED_VIEWS_STREAM = "observed_note_views";

/** The log a module other than the DMS keeps for each workspace. */
@RegisterEventStream(OBSERVED_VIEWS_STREAM, { retention: "forever" })
export class ObservedNoteView extends WorkspaceEvent {
  @TimeField() declare at: Date;

  @EventField("string") declare noteId: string;
}
