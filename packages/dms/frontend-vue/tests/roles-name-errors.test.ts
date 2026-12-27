// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { App, Component } from "vue";
import {
  button,
  flush,
  mountRolesPage,
  nameInput,
  ROLES_API,
  stubRolesPageRuntime,
} from "./helpers/roles-page";

const ROLE = {
  _id: "role-1",
  name: "Editors",
  memberCount: 0,
  inviteCount: 0,
  members: [],
  permissions: [],
};
let overviewRole = { ...ROLE };
const addToast = vi.fn(() => ({ id: "failure" }));
type FetchOptions = { method?: string };
const write = vi.fn<(url: string, options?: FetchOptions) => Promise<number>>();
const authFetch = vi.fn(async (url: string, options?: FetchOptions) => {
  if (url.endsWith("/overview"))
    return {
      roles: [overviewRole],
      owners: { memberCount: 0, members: [] },
      totalPermissions: 0,
      capabilities: { canAdd: true, canEdit: true, canDelete: true },
    };
  if (url.endsWith("/editor-tree")) return [];
  if (url.endsWith("/delete-confirm"))
    return {
      title: "$page.settings.roles.editor.delete_title",
      params: { name: ROLE.name, count: 0 },
      fields: [],
    };
  return write(url, options);
});
let app: App | undefined;
let host: HTMLDivElement;

const nameError = () =>
  host.querySelector('[data-field="page.settings.roles.editor.field_name"] p');
async function typeName(value: string) {
  nameInput(host).value = value;
  nameInput(host).dispatchEvent(new Event("input"));
  await flush();
}
async function save() {
  button(host, "dms.save_bar.save").click();
  await flush();
}

beforeEach(() => {
  overviewRole = { ...ROLE };
  stubRolesPageRuntime(authFetch, addToast);
  vi.stubGlobal("useOverlay", () => ({
    create: (
      _component: Component,
      options: {
        props: {
          onConfirm?: (values: { reassignTo: string }) => Promise<void>;
        };
      },
    ) => ({
      open: async () => {
        await options.props.onConfirm?.({ reassignTo: "role-2" });
        return true;
      },
    }),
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

it("shows a name already taken under the name, focused, without a toast", async () => {
  write.mockRejectedValue({
    statusCode: 409,
    data: "$page.settings.roles.error.name_taken",
  });
  app = await mountRolesPage(host);
  await typeName("Editors 2");
  await save();
  expect(nameError()?.textContent).toBe("page.settings.roles.error.name_taken");
  expect(document.activeElement).toBe(nameInput(host));
  expect(addToast).not.toHaveBeenCalled();
  await typeName("Editors 3");
  expect(nameError()).toBeNull();
});

it("refuses an empty name inline before calling the API", async () => {
  app = await mountRolesPage(host);
  await typeName("  ");
  await save();
  expect(write).not.toHaveBeenCalled();
  expect(nameError()?.textContent).toBe("dms.field_errors.required");
  expect(addToast).not.toHaveBeenCalled();
});

it("duplicates a role under a name the API takes, however long the original's is", async () => {
  vi.stubGlobal("useI18n", () => ({
    t: (key: string, named?: { name?: string }) =>
      named?.name === undefined ? key : `${named.name} (copy)`,
  }));
  overviewRole.name = "R".repeat(78);
  write.mockResolvedValue(1);
  app = await mountRolesPage(host);
  button(host, "page.settings.roles.editor.duplicate").click();
  await flush();
  expect(write).toHaveBeenCalledWith(
    expect.stringContaining("/duplicate"),
    expect.objectContaining({ body: { name: `${"R".repeat(73)} (copy)` } }),
  );
});

it("keeps a failure tied to no field as a toast", async () => {
  write.mockRejectedValue({ statusCode: 403, data: "error.forbidden" });
  app = await mountRolesPage(host);
  await typeName("Editors 2");
  await save();
  expect(nameError()).toBeNull();
  expect(addToast).toHaveBeenCalledWith(
    expect.objectContaining({ color: "warning" }),
  );
});

it("asks the delete dialog the server words, then deletes with the picked role", async () => {
  write.mockResolvedValue(1);
  app = await mountRolesPage(host);
  button(host, "page.settings.roles.editor.delete").click();
  await flush();
  expect(authFetch).toHaveBeenCalledWith(`${ROLES_API}/role-1/delete-confirm`);
  expect(write).toHaveBeenCalledWith(expect.stringContaining("/delete"), {
    method: "DELETE",
    query: { id: "role-1" },
    body: { reassignTo: "role-2" },
  });
  expect(addToast).toHaveBeenCalledWith({
    title: "page.settings.roles.editor.deleted",
    color: "success",
  });
});
