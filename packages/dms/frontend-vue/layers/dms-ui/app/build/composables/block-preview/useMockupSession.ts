import {
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  type Ref,
  type ShallowRef,
} from "vue";
import { mockupEndpoint, type MockupState } from "../../utils/mockup";
import type { MockupBuildRun } from "../../utils/mockupBuildRun";
import type { MockupDrawing } from "../../utils/mockupDrawing";
import {
  parseAnnotation,
  parseAnnotations,
  upsertAnnotation,
  type MockupAnnotation,
  type MockupAnnotationDraft,
  type MockupAnnotationPatch,
} from "../../utils/mockupAnnotations";
import {
  newViewerId,
  NO_PRESENCE,
  type MockupPresence,
} from "../../utils/mockupPresence";
import {
  parseQuestionList,
  type MockupQuestionList,
} from "../../utils/mockupQuestions";
import { applyStatePatch } from "../../utils/mockupStatePatch";
import { openMockupStream, type MockupStream } from "../../utils/mockupStream";

type AuthFetch = ReturnType<typeof useAuthFetch>["$authFetch"];

interface MockupSessionOptions {
  name: string;
  /** Where the backend lives, for the feed: `$authFetch` already knows it. */
  baseURL: string;
  authFetch: AuthFetch;
}

/** One mockup, live: what its spec compiles to and the notes left on it. */
export interface MockupSession {
  /**
   * The last compiled state the stream sent, undefined until the first one.
   * Shallow, so its tree stays plain data `postMessage` can clone.
   */
  state: Readonly<ShallowRef<MockupState | undefined>>;
  annotations: Ref<MockupAnnotation[]>;
  /** The questions for the customer, and the files of them this DMS cannot read. */
  questions: ShallowRef<MockupQuestionList>;
  /** The build started in the Studio: `null` when there is none, undefined until the stream said so. */
  build: ShallowRef<MockupBuildRun | null | undefined>;
  /** The id this browser session goes by on the stream, which its locks and spec writes name. */
  viewer: string;
  /** Who is on the mockup and which blocks they hold. */
  presence: Readonly<ShallowRef<MockupPresence>>;
  /** Where the drawing of its versions for the staging stands; undefined while the Studio draws none. */
  drawing: Readonly<ShallowRef<MockupDrawing | undefined>>;
  isConnected: Ref<boolean>;
  /** Whether the last annotation request failed. */
  hasRequestFailed: Ref<boolean>;
  addAnnotation: (draft: MockupAnnotationDraft) => Promise<void>;
  /** Changes a note's status or text, or moves its pin. */
  updateAnnotation: (id: string, patch: MockupAnnotationPatch) => Promise<void>;
  deleteAnnotation: (id: string) => Promise<void>;
}

/**
 * Follows a mockup: follows its events while the component lives, naming
 * this browser session `viewer`, so each save of the spec lands in `state`,
 * each change of the notes in `annotations`, each change of its questions
 * in `questions`, each change of its build in `build`, each change of the
 * drawing of its versions for the staging in `drawing` and each change of
 * who is on the mockup in `presence`, and sends the viewer's annotation
 * requests. The notes and the questions are read again each time the stream
 * opens, since it sends them only when they change.
 */
export function useMockupSession(options: MockupSessionOptions): MockupSession {
  const state = shallowRef<MockupState>();
  const annotations = ref<MockupAnnotation[]>([]);
  const questions = shallowRef<MockupQuestionList>({
    questions: [],
    unreadable: [],
  });
  const build = shallowRef<MockupBuildRun | null>();
  const viewer = newViewerId();
  const presence = shallowRef<MockupPresence>(NO_PRESENCE);
  const drawing = shallowRef<MockupDrawing>();
  const isConnected = ref(false);
  const hasRequestFailed = ref(false);
  const annotationsEndpoint = mockupEndpoint(options.name, "/annotations");
  let stream: MockupStream | undefined;
  let notesRead = 0;
  let questionsRead = 0;

  async function loadQuestions(): Promise<void> {
    const mine = ++questionsRead;
    try {
      const answer: unknown = await options.authFetch(
        mockupEndpoint(options.name, "/questions"),
      );
      const read = parseQuestionList(answer);
      if (mine === questionsRead && read) questions.value = read;
    } catch {
      if (mine === questionsRead) hasRequestFailed.value = true;
    }
  }

  async function loadAnnotations(): Promise<void> {
    const mine = ++notesRead;
    try {
      const answer: unknown = await options.authFetch(annotationsEndpoint);
      if (mine !== notesRead) return;
      annotations.value = parseAnnotations(answer) ?? annotations.value;
    } catch {
      if (mine === notesRead) hasRequestFailed.value = true;
    }
  }

  async function sendAnnotation(
    endpoint: string,
    init: { method: "POST" | "PATCH"; body: object },
  ): Promise<void> {
    hasRequestFailed.value = false;
    try {
      const saved = parseAnnotation(await options.authFetch(endpoint, init));
      if (saved) annotations.value = upsertAnnotation(annotations.value, saved);
    } catch {
      hasRequestFailed.value = true;
    }
  }

  async function deleteAnnotation(id: string): Promise<void> {
    hasRequestFailed.value = false;
    try {
      await options.authFetch(noteEndpoint(id), { method: "DELETE" });
      annotations.value = annotations.value.filter((note) => note.id !== id);
    } catch {
      hasRequestFailed.value = true;
    }
  }

  function noteEndpoint(id: string): string {
    return `${annotationsEndpoint}/${encodeURIComponent(id)}`;
  }

  onMounted(() => {
    stream = openMockupStream(
      useUserRealtime(),
      `${options.baseURL}${mockupEndpoint(options.name, "/events/feed")}`,
      viewer,
      {
        onState: (next) => (state.value = next),
        onPatch: (patch) => {
          const next = state.value && applyStatePatch(state.value, patch);
          if (next) state.value = next;
          else stream?.reopen();
        },
        onAnnotations: (next) => {
          notesRead += 1;
          annotations.value = next;
        },
        onBuild: (next) => (build.value = next),
        onPresence: (next) => (presence.value = next),
        onQuestions: (next) => {
          questionsRead += 1;
          questions.value = next;
        },
        onDrawing: (next) => (drawing.value = next),
        onConnection: (connected) => {
          isConnected.value = connected;
          if (!connected) return;
          loadAnnotations().catch(() => undefined);
          loadQuestions().catch(() => undefined);
        },
      },
    );
    loadAnnotations().catch(() => undefined);
    loadQuestions().catch(() => undefined);
  });
  onBeforeUnmount(() => stream?.close());

  return {
    state,
    annotations,
    questions,
    build,
    viewer,
    presence,
    drawing,
    isConnected,
    hasRequestFailed,
    addAnnotation: (draft) =>
      sendAnnotation(annotationsEndpoint, { method: "POST", body: draft }),
    updateAnnotation: (id, patch) =>
      sendAnnotation(noteEndpoint(id), { method: "PATCH", body: patch }),
    deleteAnnotation,
  };
}
