// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { App, Component } from "vue";
import type { RoleSummary } from "../layers/dms-layout/app/build/components/pages/settings/roles/role-types";
import { engine } from "./helpers/api-data-runtime";
import { defined } from "./helpers/defined";
import {
  button,
  flush,
  mountRolesPage,
  nameInput,
  stubRolesPageRuntime,
} from "./helpers/roles-page";

interface RoleBody {
  name: string;
  description: string;
  permissions: string[];
  updatedAt?: string;
}
type FetchOptions = { method?: string; body?: RoleBody };
interface ApiRefusal {
  statusCode: number;
  data: string;
}

const TREE = [
  { id: "pages", label: "Pages" },
  { id: "media", label: "Media" },
  { id: "mcp.read", label: "Read through an AI agent" },
];

const role = (
  id: string,
  name: string,
  permissions: string[],
): Omit<RoleSummary, "updatedAt"> & { updatedAt?: string } => ({
  _id: id,
  name,
  description: "",
  memberCount: 0,
  inviteCount: 0,
  members: [],
  permissions,
  permissionCount: permissions.length,
});

let roles: ReturnType<typeof role>[];
let grantable: string[] | null;
let answer: Promise<undefined> | undefined;
const writes: RoleBody[] = [];

/** The roles API: it refuses a new role holding what the actor may not grant. */
const authFetch = vi.fn(async (url: string, options?: FetchOptions) => {
  if (url.endsWith("/overview"))
    return structuredClone({
      roles,
      owners: { memberCount: 0, members: [] },
      totalPermissions: TREE.length,
      grantable,
      capabilities: { canAdd: true, canEdit: true, canDelete: true },
    });
  if (url.endsWith("/editor-tree")) return TREE;
  if (!options?.body) throw new Error(`unexpected call to ${url}`);
  const { body } = options;
  writes.push(body);
  await answer;
  const stored = roles.find(({ _id }) => url.endsWith(`/${_id}`));
  if (stored) return void Object.assign(stored, body);
  if (body.permissions.some((id) => grantable && !grantable.includes(id)))
    throw { statusCode: 403, data: "$page.settings.roles.error.ungrantable" };
  roles.push(role("created", body.name, body.permissions));
  return { id: "created" };
});

const addToast = vi.fn(() => ({ id: "toast" }));
let app: App | undefined;
let host: HTMLDivElement;

async function click(label: string): Promise<void> {
  button(host, label).click();
  await flush();
}

async function typeName(value: string): Promise<void> {
  nameInput(host).value = value;
  nameInput(host).dispatchEvent(new Event("input"));
  await flush();
}

/** Reads the page data again behind the user, as a realtime update does. */
async function readAgain(): Promise<void> {
  await defined(app).runWithContext(() => engine.refreshDmsPageData());
  await flush();
}

async function pick(name: string): Promise<void> {
  const option = [...host.querySelectorAll<HTMLElement>("[role=option]")].find(
    ({ textContent }) => textContent?.includes(name),
  );
  defined(option).click();
  await flush();
}

/** Holds the answer of the next write until the returned callback settles it. */
function holdWrite(): (refusal?: ApiRefusal) => Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<undefined>();
  answer = promise;
  return async (refusal) => {
    if (refusal) reject(refusal);
    else resolve(undefined);
    await flush();
    await flush();
  };
}

beforeEach(() => {
  answer = undefined;
  roles = [role("a", "Alpha", ["pages"]), role("b", "Beta", ["pages"])];
  grantable = null;
  writes.length = 0;
  stubRolesPageRuntime(authFetch, addToast);
  vi.stubGlobal("useOverlay", () => ({
    create: (_component: Component) => ({ open: async () => true }),
  }));
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it.each([
  ["may not grant it", ["pages"], []],
  ["may grant it", ["pages", "mcp.read"], ["mcp.read"]],
  ["may grant everything", null, ["mcp.read"]],
])(
  "creates a role from its name alone, reading through an AI agent ticked by default, when the creator %s",
  async (_held, ids, expected) => {
    grantable = ids;
    app = await mountRolesPage(host);
    await click("page.settings.roles.editor.new_role");
    await typeName("Support");
    await click("dms.save_bar.save");

    expect(writes.map(({ permissions }) => permissions)).toEqual([expected]);
    expect(addToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "page.settings.roles.editor.created" }),
    );
  },
);

it("shows a role as a colleague saved it, and renames it without writing back what they revoked", async () => {
  roles = [role("a", "Alpha", ["pages", "mcp.read"])];
  app = await mountRolesPage(host);
  roles = [role("a", "Alpha team", ["pages"])];
  await readAgain();
  expect(nameInput(host).value).toBe("Alpha team");

  await typeName("Alpha 2");
  await click("dms.save_bar.save");
  expect(writes).toEqual([
    { name: "Alpha 2", description: "", permissions: ["pages"] },
  ]);
});

it("keeps the edits over a role a colleague saved meanwhile, and nothing they revoked", async () => {
  roles = [role("a", "Alpha", ["pages", "mcp.read"])];
  app = await mountRolesPage(host);
  await typeName("Alpha 2");
  roles = [
    { ...role("a", "Alpha", ["pages", "media"]), description: "Theirs" },
  ];
  await readAgain();
  await click("dms.save_bar.save");
  expect(writes).toEqual([
    {
      name: "Alpha 2",
      description: "Theirs",
      permissions: ["pages", "media"],
    },
  ]);
});

it("reloads a role refused as changed meanwhile, keeping the edits over it for the next save (fails on the version the page loaded first being sent again, refused for ever)", async () => {
  roles = [
    { ...role("a", "Alpha", ["pages", "mcp.read"]), updatedAt: "version 1" },
  ];
  app = await mountRolesPage(host);
  await typeName("Alpha 2");
  roles = [{ ...role("a", "Alpha", ["pages"]), updatedAt: "version 2" }];
  const settle = holdWrite();
  await click("dms.save_bar.save");
  await settle({
    statusCode: 409,
    data: "$page.settings.roles.error.stale",
  });
  expect(addToast).toHaveBeenCalledOnce();
  expect(nameInput(host).value).toBe("Alpha 2");

  answer = undefined;
  await click("dms.save_bar.save");
  expect(writes).toEqual([
    {
      name: "Alpha 2",
      description: "",
      permissions: ["pages", "mcp.read"],
      updatedAt: "version 1",
    },
    {
      name: "Alpha 2",
      description: "",
      permissions: ["pages"],
      updatedAt: "version 2",
    },
  ]);
});

it("opens the first role once a colleague deleted the one shown", async () => {
  app = await mountRolesPage(host);
  await pick("Beta");
  roles = [role("a", "Alpha", ["pages"])];
  await readAgain();
  expect(nameInput(host).value).toBe("Alpha");
});

it("keeps what was typed in a role a colleague deleted, and discarding opens the first role", async () => {
  app = await mountRolesPage(host);
  await pick("Beta");
  await typeName("Beta 2");
  roles = [role("a", "Alpha", ["pages"])];
  await readAgain();
  expect(nameInput(host).value).toBe("Beta 2");
  await click("dms.save_bar.discard");
  expect(nameInput(host).value).toBe("Alpha");
});

it("keeps a new role being written over a background read", async () => {
  app = await mountRolesPage(host);
  await click("page.settings.roles.editor.new_role");
  await typeName("Support");
  roles = [role("a", "Alpha team", ["pages"])];
  await readAgain();
  expect(nameInput(host).value).toBe("Support");
});

it("locks a role while it is being saved, so that nothing typed meanwhile is lost", async () => {
  app = await mountRolesPage(host);
  await typeName("Alpha 2");
  const settle = holdWrite();
  await click("dms.save_bar.save");
  expect(nameInput(host).disabled).toBe(true);
  await settle();
  expect(nameInput(host).disabled).toBe(false);
  expect(nameInput(host).value).toBe("Alpha 2");
});

it("leaves the user on the role they moved to while another was being saved", async () => {
  app = await mountRolesPage(host);
  await typeName("Alpha 2");
  const settle = holdWrite();
  await click("dms.save_bar.save");
  await pick("Beta");
  await settle();
  expect(nameInput(host).value).toBe("Beta");
});

it("reports a refused save in a toast once the user moved to another role, not under that role's name", async () => {
  app = await mountRolesPage(host);
  await typeName("Beta");
  const settle = holdWrite();
  await click("dms.save_bar.save");
  await pick("Beta");
  await settle({
    statusCode: 409,
    data: "$page.settings.roles.error.name_taken",
  });
  expect(host.querySelector("[data-field] p")).toBeNull();
  expect(addToast).toHaveBeenCalledOnce();
});
