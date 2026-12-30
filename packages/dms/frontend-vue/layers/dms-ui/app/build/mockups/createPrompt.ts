import type { ConnectionAccess } from "./database/types";

/** The slash command that starts the `dms-mockup` skill, which every request to the assistant leads with. */
export const MOCKUP_SKILL_COMMAND = "/dms-mockup";

/** The translator the prompt is written with: `useI18n().t`, as far as the builder uses it. */
export type Translate = (key: string, named?: Record<string, string>) => string;

/** The database a new mockup is drawn over. */
export interface MockupPromptDatabase {
  /** The dms-database connection id. */
  connection: string;
  access: ConnectionAccess;
  /** The relations the user ticked as screens of a connection made for this mockup; none for an existing one. */
  screens: readonly string[];
}

/** What the request to the assistant is written from. */
export interface MockupPromptInput {
  /** The mockup's folder name, as the server gave it. */
  name: string;
  title: string;
  /** What the user typed to describe it; may be blank. */
  description: string;
  /** The project-root-relative path of each reference file the server stored. */
  references: readonly string[];
  database?: MockupPromptDatabase;
}

/**
 * The first message a new mockup hands the DMS assistant: the
 * {@link MOCKUP_SKILL_COMMAND} command, then the mockup that was just created
 * by name and title, what the user described, the reference files to read,
 * and, over a database, the connection id with its access and the screens
 * the user ticked. Every sentence comes from the locale; the command and the
 * values do not.
 */
export function buildMockupPrompt(
  t: Translate,
  input: MockupPromptInput,
): string {
  const { name, title, database } = input;
  const description = input.description.trim();
  const lines = [
    `${MOCKUP_SKILL_COMMAND} ${t("dms.mockup.prompt_new", { name, title })}`,
  ];
  if (description !== "") {
    lines.push(t("dms.mockup.prompt_new_description", { description }));
  }
  if (input.references.length > 0) {
    lines.push(
      t("dms.mockup.prompt_new_references"),
      ...input.references.map((path) => `- ${path}`),
    );
  }
  if (database) {
    lines.push(
      t("dms.mockup.prompt_new_database", {
        connection: database.connection,
        access: database.access,
      }),
    );
    if (database.screens.length > 0) {
      lines.push(
        t("dms.mockup.prompt_new_screens", {
          screens: database.screens.join(", "),
        }),
      );
    }
  }
  return lines.join("\n");
}
