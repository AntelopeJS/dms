import assert from "node:assert/strict";
import test from "node:test";
import {
  createRole,
  INVITATIONS,
  invite,
  listMembers,
  MEMBERS,
  ON_INVITATIONS,
  PAGES_API,
  ROLES,
  SIGNED_IN,
  SIGNUP_LINK,
  signupLink,
} from "./journeys/settings-members/steps.mjs";
import {
  joinedMember,
  openRoles,
  previewHidden,
} from "./journeys/settings-roles/steps.mjs";

function fakeRun() {
  /** @type {{ kind: string, args: unknown[] }[]} */
  const calls = [];
  const tab = {
    /** @param {string} path */
    async goto(path) {
      calls.push({ kind: "goto", args: [path] });
    },
    /** @param {unknown} target */
    async visible(target) {
      calls.push({ kind: "visible", args: [target] });
    },
    /** @param {unknown} target */
    async click(target) {
      calls.push({ kind: "click", args: [target] });
    },
    /**
     * @param {unknown} target
     * @param {string} value
     */
    async fill(target, value) {
      calls.push({ kind: "fill", args: [target, value] });
    },
    /**
     * @param {string} key
     * @param {unknown} target
     */
    async press(key, target) {
      calls.push({ kind: "press", args: [key, target] });
    },
    /** @param {RegExp} pattern */
    async at(pattern) {
      calls.push({ kind: "at", args: [String(pattern)] });
    },
  };
  const ctx = {
    /** @param {string} name */
    email: (name) => `${name}@example.com`,
    password: () => "Secret#12345",
    /**
     * @param {string} alias
     * @param {unknown} credentials
     */
    addAccount(alias, credentials) {
      calls.push({ kind: "addAccount", args: [alias, credentials] });
    },
    /**
     * @param {string} kind
     * @param {string} label
     */
    async tab(kind, label) {
      calls.push({ kind: "tab", args: [kind, label] });
      return tab;
    },
    /**
     * @param {string} label
     * @param {{ path: string }} options
     */
    async api(label, options) {
      calls.push({ kind: "api", args: [label, options] });
      if (options.path.endsWith("/roles/create"))
        return { status: 200, body: { id: "role-1" } };
      if (options.path.endsWith("/roles/preview"))
        return { status: 200, body: { hiddenEntries: ["a"] } };
      return {
        status: 200,
        body: { results: [{ _id: "m1", email: "ada@example.com" }] },
      };
    },
    /**
     * @param {{ status: number }} answer
     * @param {number} expected
     */
    status(answer, expected) {
      return { ok: answer.status === expected };
    },
    /**
     * @param {string} name
     * @param {unknown} ok
     * @param {string} detail
     */
    holds(name, ok, detail) {
      return { name, ok, detail };
    },
    /**
     * @param {string} name
     * @param {unknown[]} checks
     * @param {unknown} options
     */
    async verify(name, checks, options) {
      calls.push({ kind: "verify", args: [name, checks, options] });
    },
    /**
     * @param {(message: { to: string[], links: string[] }) => boolean} predicate
     */
    async mail(predicate) {
      const messages = [
        {
          to: ["ada@example.com"],
          links: [
            "https://app.test/auth/signup?token=first",
            "https://app.test/auth/signup?token=second",
          ],
        },
      ];
      const match = messages.find(predicate);
      return { match, messages };
    },
  };
  return { calls, ctx, tab };
}

await test("shared settings-members helpers serve both settings-members and settings-roles flows", async () => {
  assert.equal(ROLES, "/settings/workspace/roles");
  assert.equal(MEMBERS, "/settings/workspace/members");
  assert.equal(INVITATIONS, "/settings/workspace/invites");
  assert.equal(PAGES_API, "/dms/pages/settings/workspace");
  assert.equal(SIGNUP_LINK.test("/auth/signup?token=abc"), true);
  assert.equal(SIGNED_IN.test("/settings"), true);
  assert.equal(SIGNED_IN.test("/auth/login"), false);
  assert.equal(ON_INVITATIONS.test(INVITATIONS), true);

  const run = fakeRun();
  assert.equal(await createRole(run.ctx, "Auditor"), "role-1");
  assert.deepEqual(await listMembers(run.ctx, "list"), [
    { _id: "m1", email: "ada@example.com" },
  ]);
  assert.equal(
    await signupLink(run.ctx, "ada@example.com"),
    "https://app.test/auth/signup?token=second",
  );
  await invite(run.tab, "ada@example.com", "Auditor");
  await openRoles(run.tab);
  assert.deepEqual(
    (await previewHidden(run.ctx, "preview", [], "/")).hidden,
    ["a"],
  );
  const member = await joinedMember(run.ctx, run.tab, "Ada", "Auditor");
  assert.equal(member.email, "ada@example.com");
});
