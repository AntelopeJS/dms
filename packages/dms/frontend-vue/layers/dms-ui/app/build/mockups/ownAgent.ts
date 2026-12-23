import type {
  HandoffMockup,
  MockupCommand,
} from "../composables/block-preview/useMockupHandoff";
import type { MockupPageState } from "../utils/mockup";
import { pagesToBuild } from "../utils/mockupFrame";
import { MOCKUP_SKILL_COMMAND, type Translate } from "./createPrompt";

/** The slash command that starts the `dms-mockup-build` skill. */
export const MOCKUP_BUILD_SKILL_COMMAND = "/dms-mockup-build";

/** The guide that installs the AntelopeJS plugin into Claude Code and Codex. */
export const AGENT_INSTALL_DOCS_URL =
  "https://dms.antelopejs.com/docs/ai-and-claude-code/coding-agent/install";

/** The coding agents the AntelopeJS plugin installs into, and the commands that install it. */
export const AGENT_INSTALLS = [
  {
    agent: "claude",
    label: "Claude Code",
    commands: [
      "claude plugin marketplace add AntelopeJS/agent-skills",
      "claude plugin install antelopejs@antelopejs",
    ],
  },
  {
    agent: "codex",
    label: "Codex",
    commands: [
      "codex plugin marketplace add AntelopeJS/agent-skills",
      "codex plugin add antelopejs@antelopejs",
    ],
  },
] as const;

/** What a prompt of the own-agent panel asks for. */
export type OwnAgentPromptKind =
  "draft" | "create" | "modify" | "build" | "resolve" | "resolve-page";

/** One prompt of the own-agent panel, ready to copy into the developer's coding agent. */
export interface OwnAgentPrompt {
  kind: OwnAgentPromptKind;
  text: string;
}

/** The mockup the panel is opened on, with the commands the viewer's own buttons copy. */
export interface OwnAgentMockup {
  mockup: HandoffMockup;
  /** The command that builds the mockup, as "Build it" copies it. */
  build: string;
  /** The command that resolves its open comments, as "Resolve with AI" copies it. */
  resolve: string;
  /** The page on screen, when one is. */
  page?: { title: string };
  /** The request that draws this mockup from what its author described, listed first. */
  draft?: string;
}

/**
 * How a prompt names a mockup: its folder name in quotes, and its title after
 * it when that differs, since the title is what the user knows it by.
 */
export function mockupReference(t: Translate, mockup: HandoffMockup): string {
  return mockup.title === undefined
    ? t("dms.mockup.prompt_mockup", { name: mockup.name })
    : t("dms.mockup.prompt_mockup_titled", {
        title: mockup.title,
        name: mockup.name,
      });
}

/**
 * The full command that has a coding agent build the mockup, or resolve its
 * open comments: led by the skill's slash command. A build started in the
 * Studio names its pages left to build and says that they are approved.
 * Another names the pages it builds when the mockup is of an existing app,
 * the live page it updates when a converted page names one, and the mockup
 * alone otherwise.
 */
export function mockupCommand(
  t: Translate,
  mockup: HandoffMockup,
  request: MockupCommand,
  pages: readonly Pick<MockupPageState, "title" | "built" | "generated">[],
): string {
  const name = mockupReference(t, mockup);
  if (request.source === "resolve-comments") {
    return `${MOCKUP_SKILL_COMMAND} ${t("dms.mockup.prompt_resolve_comments", { name })}`;
  }
  if (request.started) {
    return `${MOCKUP_BUILD_SKILL_COMMAND} ${t("dms.mockup.prompt_build_started", { name, pages: request.started.map((title) => `"${title}"`).join(", ") })}`;
  }
  const built = pagesToBuild(pages);
  if (built) {
    return `${MOCKUP_BUILD_SKILL_COMMAND} ${t("dms.mockup.prompt_build_pages", { name, pages: built.join(", ") })}`;
  }
  return `${MOCKUP_BUILD_SKILL_COMMAND} ${
    request.target
      ? t("dms.mockup.prompt_build_page", {
          name,
          ref: request.target.pageRef,
        })
      : t("dms.mockup.prompt_build", { name })
  }`;
}

/** The name a general prompt leaves for the developer to fill in: `<name>`, in the UI locale. */
export function namePlaceholder(t: Translate): string {
  return `<${t("dms.mockup.agent_name_placeholder")}>`;
}

function modifyCommand(t: Translate, mockup: HandoffMockup): string {
  return `${MOCKUP_SKILL_COMMAND} ${t("dms.mockup.prompt_modify", {
    name: mockupReference(t, mockup),
    change: `<${t("dms.mockup.agent_change")}>`,
  })}`;
}

/**
 * The prompts the own-agent panel offers. Opened on a mockup, they name it
 * (modify it, build it, resolve its comments, and those of the page on
 * screen); the build and resolve prompts are the ones the viewer's buttons
 * copy. A mockup just created without the assistant also lists its `draft`
 * request first. Opened with no mockup, they are the general ones, which name the
 * placeholder `<name>` and add creating a mockup.
 */
export function ownAgentPrompts(
  t: Translate,
  scope: OwnAgentMockup | undefined,
): OwnAgentPrompt[] {
  if (!scope) {
    const placeholder = { name: namePlaceholder(t) };
    return [
      {
        kind: "create",
        text: `${MOCKUP_SKILL_COMMAND} ${t("dms.mockup.prompt_create", { change: `<${t("dms.mockup.agent_change")}>` })}`,
      },
      { kind: "modify", text: modifyCommand(t, placeholder) },
      {
        kind: "build",
        text: mockupCommand(t, placeholder, { source: "build" }, []),
      },
      {
        kind: "resolve",
        text: mockupCommand(t, placeholder, { source: "resolve-comments" }, []),
      },
    ];
  }
  const { mockup, page, draft } = scope;
  return [
    ...(draft ? [{ kind: "draft" as const, text: draft }] : []),
    { kind: "modify", text: modifyCommand(t, mockup) },
    { kind: "build", text: scope.build },
    { kind: "resolve", text: scope.resolve },
    ...(page
      ? [
          {
            kind: "resolve-page" as const,
            text: `${MOCKUP_SKILL_COMMAND} ${t("dms.mockup.prompt_resolve_comments_page", { name: mockupReference(t, mockup), page: page.title })}`,
          },
        ]
      : []),
  ];
}
