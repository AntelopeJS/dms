import type {
  FeedFollower,
  FeedPayload,
} from "../../../../dms-core/app/entries/utils/realtimeFeeds";
import {
  MOCKUP_ANNOTATIONS_EVENT,
  MOCKUP_PATCH_EVENT,
  MOCKUP_STATE_EVENT,
  parseMockupState,
  type MockupState,
} from "./mockup";
import { parseAnnotations, type MockupAnnotation } from "./mockupAnnotations";
import { type MockupStatePatch, parseStatePatch } from "./mockupStatePatch";
import {
  MOCKUP_BUILD_EVENT,
  type MockupBuildRun,
  parseBuildEvent,
} from "./mockupBuildRun";
import {
  MOCKUP_DRAWING_EVENT,
  type MockupDrawing,
  parseMockupDrawing,
} from "./mockupDrawing";
import {
  MOCKUP_PRESENCE_EVENT,
  parseMockupPresence,
  type MockupPresence,
} from "./mockupPresence";
import {
  MOCKUP_QUESTIONS_EVENT,
  parseQuestionList,
  type MockupQuestionList,
} from "./mockupQuestions";

export interface MockupStreamHandlers {
  /** The state, whole: on connect, and again when the stream reconnects. */
  onState: (state: MockupState) => void;
  /** What changed since the last state or patch the stream sent, which the patch names by its `from`. */
  onPatch: (patch: MockupStatePatch) => void;
  onAnnotations: (annotations: MockupAnnotation[]) => void;
  /** The build started in the Studio, `null` when there is none, on connect and after each change of it. */
  onBuild: (run: MockupBuildRun | null) => void;
  /** Who is on the mockup and which blocks they hold, on connect and after each change. */
  onPresence: (presence: MockupPresence) => void;
  /** The questions for the customer, after each change of them. */
  onQuestions: (questions: MockupQuestionList) => void;
  /** Where the drawing of its versions for the staging stands, on connect and after each change, while the Studio draws them. */
  onDrawing: (drawing: MockupDrawing) => void;
  /** Whether the stream is open: false from the session's end until the feed is attached again. */
  onConnection: (isConnected: boolean) => void;
}

export interface MockupStream {
  close: () => void;
  /** Asks for the events again at once: the server sends the state whole on attach. */
  reopen: () => void;
}

function dispatch(
  type: string,
  payload: FeedPayload,
  handlers: MockupStreamHandlers,
): void {
  switch (type) {
    case MOCKUP_STATE_EVENT: {
      const mockup = parseMockupState(payload);
      if (mockup) handlers.onState(mockup);
      return;
    }
    case MOCKUP_PATCH_EVENT: {
      const patch = parseStatePatch(payload);
      if (patch) handlers.onPatch(patch);
      return;
    }
    case MOCKUP_ANNOTATIONS_EVENT: {
      const annotations = parseAnnotations(payload);
      if (annotations) handlers.onAnnotations(annotations);
      return;
    }
    case MOCKUP_BUILD_EVENT: {
      const build = parseBuildEvent(payload);
      if (build) handlers.onBuild(build.run);
      return;
    }
    case MOCKUP_PRESENCE_EVENT: {
      const presence = parseMockupPresence(payload);
      if (presence) handlers.onPresence(presence);
      return;
    }
    case MOCKUP_QUESTIONS_EVENT: {
      const questions = parseQuestionList(payload);
      if (questions) handlers.onQuestions(questions);
      return;
    }
    case MOCKUP_DRAWING_EVENT: {
      const drawing = parseMockupDrawing(payload);
      if (drawing) handlers.onDrawing(drawing);
      return;
    }
  }
}

/**
 * Follows a mockup's events on a feed of the tab's realtime session, attached
 * by `endpoint` (a mockup's `/events/feed`) with `viewer` naming the browser
 * session: its compiled state on attach and after each save of the spec, its
 * annotations after each change of the notes or of the spec, which moves the
 * notes' blocks, its build on attach and after each change of it, its
 * questions after each change of them, the drawing of its versions for the
 * staging, and who is on it and which blocks they hold after each change of
 * either. The feed rides the
 * connection the browser's tabs share, and is attached again, the state sent
 * whole, on each session the tab opens. Events that are not valid are
 * ignored.
 */
export function openMockupStream(
  realtime: FeedFollower,
  endpoint: string,
  viewer: string,
  handlers: MockupStreamHandlers,
): MockupStream {
  const followed = realtime.follow({
    url: endpoint,
    body: { viewer },
    onEvent: (type, payload) => dispatch(type, payload, handlers),
    onConnection: handlers.onConnection,
  });
  return { reopen: followed.reattach, close: followed.stop };
}
