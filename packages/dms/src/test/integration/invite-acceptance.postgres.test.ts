import { CollaborationSubject } from "@antelopejs/interface-dms/notifications";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import axios, { type AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { parseAuthBody } from "../helpers/auth";
import { parseBody } from "../helpers/parse-body";
import { usePostgres } from "../helpers/postgres-server";
import { ReplicaProcess } from "../helpers/replica-process";
import { INVITED_TWICE_AT_ONCE } from "../replica-host";
import {
  dockerAvailable,
  LIVE_SUITE_NOTE,
  START_TIMEOUT_MS,
} from "../unit/builder/helpers/database-servers";

const BOOT_TIMEOUT_MS = 240_000;
const SETUP_TOKEN = "postgres-invites-setup-token-0123456789";
const ADMIN = {
  email: "admin@postgres-invites.test",
  password: "AdminPassw0rd!",
};
const INVITEE_PASSWORD = "InviteePassw0rd!";
const NO_PROVISIONING_HOLD_MS = 0;
const HTTP_OK = 200;

const ROLES = pageRoutePath("/settings/workspace/roles");
const MEMBERS = pageRoutePath("/settings/workspace/members");
const INVITES = pageRoutePath("/settings/workspace/invites");
const INBOX = pageRoutePath("/settings/user/notifications");

const CreatedBody = z.object({ id: z.string() });
const InvitesBody = z.object({
  results: z.array(z.object({ _id: z.string(), email: z.string() })),
});
const LinkBody = z.object({ url: z.string() });
const MembersBody = z.object({
  results: z.array(z.object({ email: z.string(), isTenantOwner: z.boolean() })),
});

const OverviewBody = z.object({
  roles: z.array(
    z.object({
      _id: z.string(),
      memberCount: z.number(),
      members: z.array(z.object({ name: z.string() })),
      inviteCount: z.number(),
    }),
  ),
});
const FacetsBody = z.object({
  messageKeys: z.array(z.string()),
  subjects: z.array(
    z.object({ categoryId: z.string(), subjectId: z.string() }),
  ),
});

const INVITEES = [
  { kind: "member", email: "member@postgres-invites.test", owner: false },
  { kind: "owner", email: "owner@postgres-invites.test", owner: true },
] as const;

const suite = dockerAvailable ? describe : describe.skip;

function replicaClient(baseURL: string): AxiosInstance {
  return axios.create({
    baseURL,
    validateStatus: () => true,
    headers: { "x-antelopejs-namespace": "default" },
  });
}

async function pendingInvites(admin: AxiosInstance) {
  return parseBody(
    InvitesBody,
    await admin.get("/api/tables/admin-invites/list"),
  ).results;
}

function inviteTwiceAtOnce(admin: AxiosInstance) {
  const invite = () =>
    admin.post(`${MEMBERS}/invite`, {
      emails: [INVITED_TWICE_AT_ONCE],
      roles: [],
      language: "en",
      asTenantOwner: true,
    });
  return Promise.all([invite(), invite()]);
}

suite(
  `[integration] invitations accepted on a real PostgreSQL server${LIVE_SUITE_NOTE}`,
  function () {
    this.timeout(START_TIMEOUT_MS + BOOT_TIMEOUT_MS);

    const postgres = usePostgres();
    let replica: ReplicaProcess | undefined;
    let visitor: AxiosInstance;
    let admin: AxiosInstance;
    let roleId: string;

    before(async () => {
      replica = await ReplicaProcess.start(
        "postgres-invites",
        NO_PROVISIONING_HOLD_MS,
        { postgresUrl: postgres(), env: { DMS_SETUP_TOKEN: SETUP_TOKEN } },
      );
      await replica.started();
      visitor = replicaClient(replica.baseUrl);
      const registered = await visitor.post("/api/onboarding/register", {
        ...ADMIN,
        firstName: "Postgres",
        lastName: "Admin",
        setupToken: SETUP_TOKEN,
      });
      expect(registered.status, JSON.stringify(registered.data)).to.equal(
        HTTP_OK,
      );
      const session = parseAuthBody(
        await visitor.post("/api/auth/login", ADMIN),
      );
      admin = replicaClient(replica.baseUrl);
      admin.defaults.headers.common.Authorization = `Bearer ${session.access_token}`;
      roleId = parseBody(
        CreatedBody,
        await admin.post(`${ROLES}/create`, { name: "Invited" }),
      ).id;
    });

    after(async () => {
      await replica?.remove();
    });

    async function inviteIdOf(email: string): Promise<string> {
      const pending = await pendingInvites(admin);
      const invite = pending.find((row) => row.email === email);
      if (!invite) throw new Error(`${email} has no pending invitation`);
      return invite._id;
    }

    for (const invitee of INVITEES) {
      it(`accepts an invitation as ${invitee.kind} through its copied link, and the invitee joins as ${invitee.kind} (fails when the invitation's decision stores the invite as a class instance, which PostgreSQL refuses with 'Unsupported value of kind opaque', or when a decision read back without its null recipient, as PostgreSQL returns it, counts as a different decision)`, async () => {
        const invited = await admin.post(`${MEMBERS}/invite`, {
          emails: [invitee.email],
          roles: invitee.owner ? [] : [roleId],
          language: "en",
          asTenantOwner: invitee.owner,
        });
        expect(invited.status, JSON.stringify(invited.data)).to.equal(HTTP_OK);

        const link = await admin.post(
          `${INVITES}/${await inviteIdOf(invitee.email)}/link`,
        );
        expect(link.status, JSON.stringify(link.data)).to.equal(HTTP_OK);
        const token = new URL(parseBody(LinkBody, link).url).searchParams.get(
          "token",
        );

        const signup = await visitor.post("/api/auth/signup", {
          name: `Invited ${invitee.kind}`,
          email: invitee.email,
          password: INVITEE_PASSWORD,
          lang: "en",
          token,
        });
        expect(signup.status, JSON.stringify(signup.data)).to.equal(HTTP_OK);

        const members = parseBody(
          MembersBody,
          await admin.get("/api/tables/members/list"),
        );
        expect(
          members.results.filter((member) => member.email === invitee.email),
        ).to.deep.equal([
          { email: invitee.email, isTenantOwner: invitee.owner },
        ]);
      });
    }

    it("keeps one invitation of an address two requests invite at once, and answers both (fails when settling the first one expects a declared column to be missing, which PostgreSQL refuses)", async () => {
      const answers = await inviteTwiceAtOnce(admin);
      expect(
        answers.map(({ status }) => status),
        answers.map(({ data }) => JSON.stringify(data)).join(),
      ).to.deep.equal([HTTP_OK, HTTP_OK]);

      const pending = await pendingInvites(admin);
      expect(
        pending.filter(({ email }) => email === INVITED_TWICE_AT_ONCE),
      ).to.have.length(1);
    });

    it("counts who joined and who may join among the holders of their role, and lists each kind of notification once (fails when PostgreSQL cannot group by a list of roles or compare whole notifications)", async () => {
      await admin.post(`${MEMBERS}/invite`, {
        emails: ["pending@postgres-invites.test"],
        roles: [roleId],
        language: "en",
        asTenantOwner: false,
      });

      const { roles } = parseBody(
        OverviewBody,
        await admin.get(`${ROLES}/overview`),
      );
      expect(roles.filter(({ _id }) => _id === roleId)).to.deep.equal([
        {
          _id: roleId,
          memberCount: 1,
          members: [{ name: "Invited member" }],
          inviteCount: 1,
        },
      ]);

      const facets = parseBody(FacetsBody, await admin.get(`${INBOX}/facets`));
      expect(facets.messageKeys).to.include(
        "dms.notifications.messages.invite_accepted.title",
      );
      expect(
        facets.subjects.filter(
          ({ subjectId }) => subjectId === CollaborationSubject.id,
        ),
      ).to.have.length(1);
    });
  },
);
