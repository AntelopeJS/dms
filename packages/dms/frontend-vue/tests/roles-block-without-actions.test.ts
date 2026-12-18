// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { nextTick, type App } from "vue";
import { defined } from "./helpers/defined";
import {
  button,
  flush,
  mountRolesPage,
  ROLES_API,
  stubRolesPageRuntime,
} from "./helpers/roles-page";

const PAGE = "pages.roster";
const BLOCK = `${PAGE}.grid`;
const EDIT = `${BLOCK}.edit`;

/** A page holding a block with a single action, as `editor-tree` serves it. */
const TREE = [
  {
    id: "pages",
    label: "Pages",
    children: [
      {
        id: PAGE,
        label: "Roster",
        children: [
          {
            id: BLOCK,
            label: "Grid",
            standalone: true,
            children: [{ id: EDIT, label: "Edit" }],
          },
        ],
      },
    ],
  },
];

/** The permissions the server holds for the role. */
let stored: string[] = [];
type FetchOptions = { method?: string; body?: { permissions: string[] } };
const authFetch = vi.fn(async (url: string, options?: FetchOptions) => {
  if (url.endsWith("/overview"))
    return {
      roles: [
        {
          _id: "role-1",
          name: "Editors",
          description: "",
          memberCount: 0,
          inviteCount: 0,
          members: [],
          permissions: stored,
          permissionCount: stored.length,
        },
      ],
      owners: { memberCount: 0, members: [] },
      totalPermissions: 4,
      grantable: null,
      capabilities: { canAdd: true, canEdit: true, canDelete: true },
    };
  if (url.endsWith("/editor-tree")) return TREE;
  if (url === `${ROLES_API}/role-1` && options?.method === "PUT") {
    stored = defined(options.body).permissions;
    return undefined;
  }
  throw new Error(`unexpected call to ${url}`);
});
let app: App | undefined;
let host: HTMLDivElement;

function rowOf(id: string): HTMLElement {
  return defined(
    host.querySelector<HTMLElement>(`[data-permission-id="${id}"]`),
  );
}

async function open(id: string): Promise<void> {
  const caret = defined(
    rowOf(id).querySelector<HTMLButtonElement>("button[aria-expanded]"),
  );
  if (caret.getAttribute("aria-expanded") === "false") caret.click();
  await nextTick();
}

const checkboxOf = (id: string) =>
  defined(rowOf(id).querySelector<HTMLButtonElement>('[role="checkbox"]'));

beforeEach(() => {
  stored = [];
  stubRolesPageRuntime(
    authFetch,
    vi.fn(() => ({ id: "toast" })),
  );
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("saves a block without its only action, and reads the role back that way", async () => {
  app = await mountRolesPage(host);
  await open(PAGE);
  checkboxOf(BLOCK).click();
  await open(BLOCK);
  expect(checkboxOf(EDIT).getAttribute("aria-checked")).toBe("true");
  checkboxOf(EDIT).click();
  await nextTick();

  button(host, "dms.save_bar.save").click();
  await flush();

  expect([...stored].sort()).toEqual(["pages", PAGE, BLOCK]);
  await open(PAGE);
  await open(BLOCK);
  expect(checkboxOf(BLOCK).getAttribute("aria-checked")).toBe("true");
  expect(checkboxOf(EDIT).getAttribute("aria-checked")).toBe("false");
});
