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

/** What the form collected. Without an assistant, only `title` is asked and sent. */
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

/**
 * Creates the mockup `draft` describes and answers the name its folder got.
 * With an assistant, the files are read, the create call carries them and the
 * database, and the assistant is handed the request to fill the mockup in and
 * sends it. Without one, the call carries the title alone. A failed create
 * hands the assistant nothing.
 */
export async function submitMockup(
  deps: SubmitDeps,
  draft: MockupDraft,
): Promise<string> {
  const { fetch, assistant, t } = deps;
  const { title, database } = draft;
  if (!assistant) return (await createMockup(fetch, { title })).name;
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
  return created.name;
}
