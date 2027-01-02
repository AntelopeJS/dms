import type { AssistantActions } from "../composables/block-preview/useAssistantActions";
import {
  buildMockupPrompt,
  type MockupPromptDatabase,
  type Translate,
} from "./createPrompt";
import { createMockup, type MockupFetch, type MockupReference } from "./manage";
import { readReference } from "./references";

/** What the page collected. */
export interface MockupDraft {
  title: string;
  description: string;
  files: readonly File[];
  database?: MockupPromptDatabase;
}

/** What {@link submitMockup} works with. */
export interface SubmitDeps {
  fetch: MockupFetch;
  /** The assistant that takes the request, or `null` when this tab has none. */
  assistant: AssistantActions | null;
  t: Translate;
}

/** What a create answers. */
export interface SubmittedMockup {
  /** The name its folder got. */
  name: string;
  /**
   * Without an assistant, the request that draws the mockup, for the developer
   * to copy into their own coding agent; absent when the assistant took it.
   */
  ownAgentPrompt?: string;
}

/**
 * Creates the mockup `draft` describes. The files are read and the create call
 * carries them as references, with the database's connection and access when
 * one was chosen. The request to fill the mockup in names them too, with the
 * ticked tables. With an assistant, it is handed the request and sends it.
 * Without one, the answer holds the request for the developer's own agent. A
 * failed create hands the assistant nothing.
 */
export async function submitMockup(
  deps: SubmitDeps,
  draft: MockupDraft,
): Promise<SubmittedMockup> {
  const { fetch, assistant, t } = deps;
  const { title, database } = draft;
  const references: MockupReference[] = await Promise.all(
    draft.files.map(readReference),
  );
  const created = await createMockup(fetch, {
    title,
    ...(database && {
      connection: { id: database.connection, access: database.access },
    }),
    ...(references.length > 0 && { references }),
  });
  const prompt = buildMockupPrompt(t, {
    name: created.name,
    title,
    description: draft.description,
    references: created.references,
    ...(database && { database }),
  });
  if (!assistant) return { name: created.name, ownAgentPrompt: prompt };
  assistant.startConversation(prompt, { send: true });
  return { name: created.name };
}
