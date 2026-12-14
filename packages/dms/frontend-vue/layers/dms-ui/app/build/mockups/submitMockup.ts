import type { AssistantActions } from "../composables/block-preview/useAssistantActions";
import { buildMockupPrompt, type Translate } from "./createPrompt";
import {
  createMockup,
  type MockupAccess,
  type MockupFetch,
  type MockupReference,
} from "./manage";
import { readReference } from "./references";

/** The database the form drew a new mockup over: a connection, its access, and the screens ticked for it. */
export interface MockupDatabaseChoice {
  connection: string;
  access: MockupAccess;
  /** The relations ticked as screens; empty for a connection that already existed. */
  screens: string[];
}

/** What the page collected. The database is only asked of, and sent to, an assistant. */
export interface MockupDraft {
  title: string;
  description: string;
  files: readonly File[];
  database?: MockupDatabaseChoice;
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
 * carries them as references. With an assistant, the call carries the database
 * too, and the assistant is handed the request to fill the mockup in and sends
 * it. Without one, the call carries the title and the references alone, and
 * the answer holds the request for the developer's own agent. A failed create
 * hands the assistant nothing.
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
  const attached = references.length > 0 && { references };
  if (!assistant) {
    const created = await createMockup(fetch, { title, ...attached });
    return {
      name: created.name,
      ownAgentPrompt: buildMockupPrompt(t, {
        name: created.name,
        title,
        description: draft.description,
        references: created.references,
      }),
    };
  }
  const created = await createMockup(fetch, {
    title,
    ...(database && {
      connection: { id: database.connection, access: database.access },
    }),
    ...attached,
  });
  assistant.startConversation(
    buildMockupPrompt(t, {
      name: created.name,
      title,
      description: draft.description,
      references: created.references,
      ...(database && { database }),
    }),
    { send: true },
  );
  return { name: created.name };
}
