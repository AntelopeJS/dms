import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { expect } from "chai";
import { z } from "zod";
import {
  applyConfig,
  getBuilderConfig,
  getConfig,
  setBuilderConfig,
} from "../../config";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import {
  ownModuleId,
  recordInheritedVariables,
} from "../../implementations/dms-builder/engine";
import type { StagingConnection } from "../../mockup";
import { STUDIO_TOKEN_ENV, startStagingStudio } from "../../mockup/staging";
import { authorizedClient, memberHolding } from "../helpers/auth";
import {
  generateMemberAccessToken,
  verifyMemberToken,
} from "../../implementations/dms-auth";
import { DESK_SPEC } from "../helpers/customer-comments";
import { memberTokenOf } from "../helpers/data-tools";
import { createClient, getBaseUrl } from "../helpers/http";
import { MOCKUP_API, serveMockupRoutes } from "../helpers/mockup-routes";
import { stopStagingStudio } from "../helpers/studio-staging";

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;
const HTTP_BAD_GATEWAY = 502;
const CONNECTION = `${MOCKUP_API}/desk/staging/connection`;
const SECRET = `${CONNECTION}/secret`;
const FETCH = `${MOCKUP_API}/desk/staging/feedback`;
const STAGING = "https://api.staging.example.com";
const STRANGER = "https://stranger.example.com";
/** A secret set by hand before the window opens, long enough to be taken. */
const SET_BY_HAND = "set-by-hand-0123456789abcdefghijklmnop";
const refusal = (reason: string) => `$dms.refusals.mockup.staging_${reason}`;
/** The origin the dashboard's pages send, which a browser puts on every write. */
const dashboardOrigin = () =>
  new URL(getConfig().clientBaseUrl ?? getBaseUrl()).origin;

/** The `antelope.config.ts` of a project that declares the DMS under its own id, with `studio` as written. */
function configText(studio = "") {
  return `import { defineConfig } from "@antelopejs/interface-core/config";

export default defineConfig({
  name: "staging-connect",
  modules: {
    ${JSON.stringify(ownModuleId())}: {
      source: { type: "local", path: "." },
      config: { homepage: "/"${studio} },
    },
  },
});
`;
}

/** The value `.env` gives the secret, as the project reads it, or undefined when it gives none. */
function secretIn(env: string | undefined): string | undefined {
  return env === undefined ? undefined : parseEnv(env)[STUDIO_TOKEN_ENV];
}

/**
 * A project the builder writes, in a git repository, beside the Studio's
 * routes of the mockup `desk`: its configuration and `.env` as each test sets
 * them, and no secret in the running environment.
 */
function useProject() {
  const served = serveMockupRoutes(DESK_SPEC);
  const project = { dir: "" };
  const kept = { builder: getBuilderConfig(), token: "" };
  const file = (name: string) => join(project.dir, name);
  const read = (name: string) =>
    readFile(file(name), "utf8").catch(() => undefined);

  before(async () => {
    project.dir = await mkdtemp(join(tmpdir(), "dms-staging-connect-"));
    spawnSync("git", ["init", "-q"], { cwd: project.dir });
    kept.token = process.env[STUDIO_TOKEN_ENV] ?? "";
    setBuilderConfig({ projectRoot: project.dir });
    served().owner.defaults.headers.common.Origin = dashboardOrigin();
  });

  after(async () => {
    setBuilderConfig(kept.builder);
    if (kept.token) process.env[STUDIO_TOKEN_ENV] = kept.token;
    else delete process.env[STUDIO_TOKEN_ENV];
    applyConfig({ studio: { stagingUrl: "" } });
    await rm(project.dir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    delete process.env[STUDIO_TOKEN_ENV];
    applyConfig({ studio: { stagingUrl: "" } });
    await writeFile(file("antelope.config.ts"), configText());
    await writeFile(file(".gitignore"), ".env\n");
    await rm(file(".env"), { force: true });
  });

  return {
    owner: () => served().owner,
    ownerToken: () => served().ownerToken,
    ownerId: () => served().ownerId,
    write: (name: string, text: string) => writeFile(file(name), text),
    read,
    /** Loads what the files hold, as the project's next start does. */
    restart: async () => {
      const secret = secretIn(await read(".env"));
      if (secret) process.env[STUDIO_TOKEN_ENV] = secret;
      const written = (await read("antelope.config.ts"))?.match(
        /stagingUrl: "([^"]*)"/,
      )?.[1];
      applyConfig({ studio: { stagingUrl: written ?? "" } });
    },
  };
}

/** A server on this machine that answers every request with a redirect to `target`. */
async function redirecting(target: string): Promise<Server> {
  const server = createServer((_, response) => {
    response.writeHead(307, { location: target }).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

const portOf = (server: Server) =>
  z.object({ port: z.number() }).parse(server.address()).port;

describe("[integration] connecting a staging from the Studio", () => {
  const { owner, write, read, restart } = useProject();

  it("writes the address in antelope.config.ts and a new secret in the ignored .env alone, and answers the secret only to copy (fails when the secret reaches the configuration or an answer, or the address is not written)", async () => {
    const before = await owner().get<StagingConnection>(CONNECTION);
    expect(before.data).to.deep.equal({
      isSet: false,
      secret: "none",
      restartNeeded: false,
      isDrawing: false,
    });

    const written = await owner().put(CONNECTION, {
      address: `${STAGING}/`,
    });

    expect(written.status, JSON.stringify(written.data)).to.equal(HTTP_OK);
    expect(written.data).to.deep.equal({ restartNeeded: true });
    const config = await read("antelope.config.ts");
    const secret = secretIn(await read(".env")) ?? "";
    expect(config).to.include(`stagingUrl: "${STAGING}"`);
    expect(secret).to.match(/^[\w-]{43}$/);
    expect(config).not.to.include(secret);
    const after = await owner().get<StagingConnection>(CONNECTION);
    expect(after.data).to.deep.equal({
      isSet: false,
      address: STAGING,
      secret: "set",
      restartNeeded: true,
      isDrawing: false,
    });
    expect(JSON.stringify(after.data)).not.to.include(secret);
    const copied = await owner().post<{ secret: string }>(SECRET);
    expect(copied.data).to.deep.equal({ secret });

    await restart();

    expect(
      (await owner().get<StagingConnection>(CONNECTION)).data,
    ).to.deep.include({ isSet: true, restartNeeded: false });
  });

  it("refuses to write the secret while git does not ignore .env, and writes nothing (fails when the secret goes to a file git may commit)", async () => {
    await write(".gitignore", "");

    const status = await owner().get<StagingConnection>(CONNECTION);
    const written = await owner().put(CONNECTION, { address: STAGING });

    expect(status.data.envRisk).to.equal("not_ignored");
    expect([written.status, written.data.message]).to.deep.equal([
      HTTP_CONFLICT,
      refusal("env_not_ignored"),
    ]);
    expect(await read(".env")).to.equal(undefined);
    expect(await read("antelope.config.ts")).not.to.include("stagingUrl");
  });

  it("keeps a secret already set unless the owner asks for a new one, and never takes a short one without asking (fails when a second connect replaces the secret)", async () => {
    await write(".env", `KEEP=1\n${STUDIO_TOKEN_ENV}=${SET_BY_HAND}\n`);

    await owner().put(CONNECTION, { address: STAGING });
    const kept = secretIn(await read(".env"));
    await owner().put(CONNECTION, { address: STAGING, newSecret: true });
    const replaced = await read(".env");
    await write(".env", `${STUDIO_TOKEN_ENV}=short\n`);
    const short = await owner().put(CONNECTION, { address: STAGING });

    expect(kept).to.equal(SET_BY_HAND);
    expect(replaced?.startsWith("KEEP=1\n")).to.equal(true);
    expect(secretIn(replaced)).to.match(/^[\w-]{43}$/);
    expect([short.status, short.data.message]).to.deep.equal([
      HTTP_CONFLICT,
      refusal("secret_short"),
    ]);
    expect(await read(".env")).to.equal(`${STUDIO_TOKEN_ENV}=short\n`);
  });

  it("takes an https address or one on this machine, and refuses any other before it writes (fails when a secret could travel in clear to another host, or an address holds an account)", async () => {
    const refused = [
      "http://staging.example.com",
      "https://user:pass@api.staging.example.com",
      "https://api.staging.example.com/?key=1",
      "ftp://localhost",
      "not an address",
    ];
    for (const address of refused) {
      const answer = await owner().put(CONNECTION, { address });
      expect([answer.status, answer.data.message], address).to.deep.equal([
        HTTP_CONFLICT,
        refusal("address_invalid"),
      ]);
    }
    expect(await read(".env")).to.equal(undefined);

    const local = await owner().put(CONNECTION, {
      address: "http://localhost:5010/",
    });

    expect(local.status).to.equal(HTTP_OK);
    expect(await read("antelope.config.ts")).to.include(
      `stagingUrl: "http://localhost:5010"`,
    );
  });
});

describe("[integration] connecting a staging over one set up by hand", () => {
  const { owner, write, read } = useProject();

  it("keeps a staging set up by hand as it is, whether the window renews its secret or is asked for another address (fails when the window rewrites code that sets studio.stagingUrl, or leaves a secret in .env for an address it refused)", async () => {
    const byHand = configText(
      ", studio: { stagingUrl: process.env.STAGING_URL }",
    );
    await write("antelope.config.ts", byHand);
    process.env[STUDIO_TOKEN_ENV] = SET_BY_HAND;
    applyConfig({ studio: { stagingUrl: STAGING } });

    const status = await owner().get<StagingConnection>(CONNECTION);
    const same = await owner().put(CONNECTION, { address: STAGING });
    const other = await owner().put(CONNECTION, {
      address: "https://other.example.com",
    });

    expect(status.data).to.deep.equal({
      isSet: true,
      address: STAGING,
      secret: "set",
      restartNeeded: false,
      isDrawing: false,
    });
    expect([same.status, other.status, other.data.message]).to.deep.equal([
      HTTP_OK,
      HTTP_CONFLICT,
      refusal("address_by_hand"),
    ]);
    expect(await read("antelope.config.ts")).to.equal(byHand);
    expect(await read(".env")).to.equal(undefined);
  });

  it("reads an address that envOverrides or code sets as set by hand, written with or without its last slash, and renews the secret there (fails when the window writes a literal envOverrides hides, or refuses the address it shows)", async () => {
    const overridden = configText().replace(
      "modules: {",
      `envOverrides: { STAGING_URL: "modules.${ownModuleId()}.config.studio.stagingUrl" },
  modules: {`,
    );
    await write("antelope.config.ts", overridden);
    applyConfig({ studio: { stagingUrl: `${STAGING}/` } });

    const other = await owner().put(CONNECTION, {
      address: "https://other.example.com",
    });
    const renewed = await owner().put(CONNECTION, {
      address: STAGING,
      newSecret: true,
    });

    expect([other.status, other.data.message]).to.deep.equal([
      HTTP_CONFLICT,
      refusal("address_by_hand"),
    ]);
    expect(renewed.status, JSON.stringify(renewed.data)).to.equal(HTTP_OK);
    expect(await read("antelope.config.ts")).to.equal(overridden);
    expect(secretIn(await read(".env"))).to.match(/^[\w-]{43}$/);
  });

  it("copies the secret the shell that started the project exports, which wins over .env (fails when the window copies a .env secret the project never sends)", async () => {
    const exported = "exported-in-the-shell-0123456789abcdefghij";
    await write(".env", `${STUDIO_TOKEN_ENV}=${SET_BY_HAND}\n`);
    process.env[STUDIO_TOKEN_ENV] = exported;
    recordInheritedVariables(await read(".env"));
    try {
      const copied = await owner().post<{ secret: string }>(SECRET);
      const renewed = await owner().put(CONNECTION, {
        address: STAGING,
        newSecret: true,
      });

      expect(copied.data).to.deep.equal({ secret: exported });
      expect([renewed.status, renewed.data.message]).to.deep.equal([
        HTTP_CONFLICT,
        refusal("secret_outside_env"),
      ]);
      expect(secretIn(await read(".env"))).to.equal(SET_BY_HAND);
    } finally {
      delete process.env[STUDIO_TOKEN_ENV];
      recordInheritedVariables(undefined);
    }
  });

  it("puts .env back as it was when the configuration refuses the address (fails when a secret stays in .env for a staging never written)", async () => {
    const withoutDms = configText().replace(
      JSON.stringify(ownModuleId()),
      '"another-module"',
    );
    await write("antelope.config.ts", withoutDms);
    await write(".env", "KEEP=1\n");

    const answer = await owner().put(CONNECTION, { address: STAGING });

    expect([answer.status, answer.data.message]).to.deep.equal([
      HTTP_CONFLICT,
      refusal("write_refused"),
    ]);
    expect(await read(".env")).to.equal("KEEP=1\n");
  });
});

describe("[integration] who reaches the routes that connect a staging", () => {
  const { ownerToken, ownerId, read } = useProject();

  it("answers the platform owner alone, from the dashboard's own site alone, and never to an agent's token (fails when a member, a signed-out caller, another site's page, a write without an origin or the owner's agent reaches a route)", async () => {
    const member = await memberHolding([]);
    const fromSite = (origin: string | undefined, token = ownerToken()) => {
      const client = authorizedClient(token);
      if (origin !== undefined) client.defaults.headers.common.Origin = origin;
      return client;
    };
    const memberToken = await memberTokenOf(
      {
        accessToken: ownerToken(),
        refreshToken: "",
        userId: ownerId(),
        tenantId: DEFAULT_TENANT_ID,
      },
      "read-write",
    );
    const agentToken = generateMemberAccessToken(
      await verifyMemberToken(memberToken),
    ).token;
    const refusedEverywhere = [
      member,
      fromSite(STRANGER),
      fromSite("null"),
      fromSite(dashboardOrigin(), agentToken),
    ];
    const noOrigin = fromSite(undefined);
    const calls = [
      { method: "get", url: CONNECTION },
      { method: "put", url: CONNECTION, data: { address: STAGING } },
      { method: "post", url: SECRET },
    ] as const;

    for (const call of calls) {
      const where = `${call.method} ${call.url}`;
      expect((await createClient().request(call)).status, where).to.equal(
        HTTP_UNAUTHORIZED,
      );
      for (const caller of refusedEverywhere) {
        expect((await caller.request(call)).status, where).to.equal(
          HTTP_FORBIDDEN,
        );
      }
    }
    expect(
      (await noOrigin.put(CONNECTION, { address: STAGING })).status,
    ).to.equal(HTTP_FORBIDDEN);
    expect((await noOrigin.post(SECRET)).status).to.equal(HTTP_FORBIDDEN);
    expect(await read(".env")).to.equal(undefined);
    expect((await noOrigin.get(CONNECTION)).status).to.equal(HTTP_OK);
    expect((await fromSite(dashboardOrigin()).get(CONNECTION)).status).to.equal(
      HTTP_OK,
    );
  });
});

describe("[integration] testing the connection to a staging", () => {
  const { owner, restart } = useProject();
  const staging = { dir: "", isServed: false };

  before(async () => {
    staging.dir = await mkdtemp(join(tmpdir(), "dms-staging-connect-served-"));
  });

  after(async () => {
    if (staging.isServed) stopStagingStudio();
    await rm(staging.dir, { recursive: true, force: true });
  });

  const serveStaging = (secret: string | undefined) => {
    if (staging.isServed) stopStagingStudio();
    staging.isServed = true;
    const development = process.env[STUDIO_TOKEN_ENV];
    if (secret) process.env[STUDIO_TOKEN_ENV] = secret;
    else delete process.env[STUDIO_TOKEN_ENV];
    startStagingStudio(staging.dir);
    if (development) process.env[STUDIO_TOKEN_ENV] = development;
    else delete process.env[STUDIO_TOKEN_ENV];
  };

  const tested = async () => {
    const answer = await owner().get<{ message?: string }>(FETCH);
    return [answer.status, answer.data.message];
  };

  it("says what the staging lacks in words: no secret there, another secret, then reaches it with the one the window wrote (fails when a staging without DMS_STUDIO_TOKEN reads as a missing mockup, or the written secret is not the one presented)", async () => {
    await owner().put(CONNECTION, { address: getBaseUrl() });
    await restart();
    const secret = process.env[STUDIO_TOKEN_ENV] ?? "";

    serveStaging(undefined);
    const missing = await tested();
    serveStaging("another-secret-0123456789abcdefghijklmnop");
    const other = await tested();
    serveStaging(secret);
    const reached = await tested();

    expect(missing).to.deep.equal([HTTP_BAD_GATEWAY, refusal("missing")]);
    expect(other).to.deep.equal([HTTP_BAD_GATEWAY, refusal("refused")]);
    expect(reached).to.deep.equal([HTTP_BAD_GATEWAY, refusal("no_mockup")]);
  });

  it("sends the secret to the address alone: it follows no redirect, and an address nobody answers reads as unreachable (fails when the secret follows a redirect to another server)", async () => {
    const heard: (string | undefined)[] = [];
    const target = createServer((request, response) => {
      heard.push(request.headers.authorization);
      response.end("{}");
    });
    await new Promise<void>((resolve) =>
      target.listen(0, "127.0.0.1", resolve),
    );
    const redirect = await redirecting(`http://127.0.0.1:${portOf(target)}/`);
    try {
      await owner().put(CONNECTION, {
        address: `http://127.0.0.1:${portOf(redirect)}`,
      });
      await restart();
      const redirected = await tested();
      applyConfig({ studio: { stagingUrl: "http://127.0.0.1:1" } });
      const closed = await tested();

      expect(redirected).to.deep.equal([
        HTTP_BAD_GATEWAY,
        refusal("unreachable"),
      ]);
      expect(heard).to.deep.equal([]);
      expect(closed).to.deep.equal([HTTP_BAD_GATEWAY, refusal("unreachable")]);
    } finally {
      redirect.close();
      target.close();
    }
  });
});
