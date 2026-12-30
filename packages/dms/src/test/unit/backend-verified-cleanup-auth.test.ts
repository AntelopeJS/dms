import { type HTTPResult, IsHTTPResult } from "@antelopejs/interface-api";
import { ImplementInterface } from "@antelopejs/interface-core";
import { SchemaInstance } from "@antelopejs/interface-database";
import { QueryStage } from "@antelopejs/interface-database/common";
import * as authInterface from "@antelopejs/interface-dms/auth";
import {
  SessionModel,
  type User,
  UserModel,
} from "@antelopejs/interface-dms/auth/db";
import {
  isFunction,
  isObject,
} from "@antelopejs/interface-dms/utils/internal/type-check";
import { assert, expect } from "chai";
import { getAuthConfig } from "../../config";
import { SignInAttemptsModel } from "../../db/models";
import { frontendModule } from "../../frontend-module";
import * as authImpl from "../../implementations/dms-auth";
import { proveIdentity } from "../../pages/account";
import { buildSignInTopic, getRealtimeBroker } from "../../realtime";
import { AuthController } from "../../routes";
import {
  redeemSessionHandoff,
  refresh,
  rotateSessionTokens,
} from "../../routes/auth/index";
import {
  assertOAuthRelay,
  assertValidOAuthState,
  signOAuthState,
} from "../../routes/oauth";
import {
  evaluateFailedSignIns,
  FAILED_SIGN_IN_THRESHOLD,
  FAILED_SIGN_IN_WINDOW_MS,
  ownValue,
} from "../../utils";
import antelopeConfig from "../antelope.test";
import { HARNESS_MODULES } from "../helpers/harness-modules";
import { httpRejectionOf } from "../helpers/http-rejection";
import { plainPasswordUserFixture, userFixture } from "../helpers/user-fixture";

const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_INTERNAL_ERROR = 500;
const TEST_JWT_SECRET = "verified-cleanup-auth-test-secret-32-bytes";
const MINUTE_MS = 60 * 1000;

interface StoredAttemptRow {
  _id: string;
  userId: string;
  kind: "failed" | "alerted";
  createdAt: Date;
}

interface QueryField {
  gt: (value: Date) => boolean;
  eq: (value: string) => boolean;
}

type RowPredicate = (row: {
  key: (name: keyof StoredAttemptRow) => QueryField;
}) => boolean;

function createAttemptQuery(rows: StoredAttemptRow[]) {
  const apply = (next: StoredAttemptRow[]) => createAttemptQuery(next);
  return {
    getAll(value: string, index: keyof StoredAttemptRow) {
      return apply(rows.filter((row) => row[index] === value));
    },
    filter(predicate: RowPredicate) {
      return apply(
        rows.filter((row) =>
          predicate({
            key: (name) => ({
              gt: (bound: Date) => {
                const value = row[name];
                return (
                  value instanceof Date && value.getTime() > bound.getTime()
                );
              },
              eq: (target: string) => row[name] === target,
            }),
          }),
        ),
      );
    },
    orderBy(field: keyof StoredAttemptRow) {
      return apply(
        [...rows].sort((left, right) => {
          const a = left[field];
          const b = right[field];
          if (a instanceof Date && b instanceof Date) {
            return a.getTime() - b.getTime();
          }
          return String(a).localeCompare(String(b));
        }),
      );
    },
    slice(start: number, end: number) {
      return apply(rows.slice(start, end));
    },
    async run() {
      return rows;
    },
  };
}

class InMemoryAttemptsModel extends SignInAttemptsModel {
  constructor(rows: StoredAttemptRow[]) {
    super(new SchemaInstance(QueryStage("instance", { id: undefined })));
    Object.defineProperty(this, "table", {
      value: createAttemptQuery(rows),
      configurable: true,
    });
  }
}

class StubUserModel extends UserModel {
  getCalls = 0;

  constructor(private readonly stored: User | undefined) {
    super(new SchemaInstance(QueryStage("instance", { id: undefined })));
  }

  override async get(): Promise<User | undefined> {
    this.getCalls += 1;
    return this.stored;
  }
}

class RotatingSessionModel extends SessionModel {
  rotatedWith: Array<{
    sessionId: string;
    currentToken: string;
    nextToken: string;
  }> = [];

  constructor(private readonly rotatedToken: string | null) {
    super(new SchemaInstance(QueryStage("instance", { id: undefined })));
  }

  override async rotateRefreshToken(
    sessionId: string,
    currentToken: string,
    nextToken: string,
  ): Promise<string | null> {
    this.rotatedWith.push({ sessionId, currentToken, nextToken });
    return this.rotatedToken;
  }
}

function catchSyncHttpResult(run: () => void): HTTPResult {
  try {
    run();
  } catch (error) {
    if (IsHTTPResult(error)) return error;
    throw error;
  }
  throw new Error("expected HTTPResult to be thrown");
}

describe("[unit] verified cleanup — test harness config (s01-r050)", () => {
  it("uses the installed local api and mongodb providers by default", () => {
    if (isFunction(antelopeConfig) || !("modules" in antelopeConfig)) {
      throw new Error("expected static antelope config");
    }
    const modules = antelopeConfig.modules ?? {};
    const sourceOf = (name: string) => {
      const entry = ownValue(modules, name);
      return isObject(entry) && entry !== null && "source" in entry
        ? entry.source
        : undefined;
    };
    expect(sourceOf("mongodb")).to.deep.equal({
      type: "local",
      path: "node_modules/@antelopejs/mongodb",
    });
    expect(sourceOf("api")).to.deep.equal({
      type: "local",
      path: "node_modules/@antelopejs/api",
    });
    if (!process.env.DMS_TEST_STORAGE_PATH) {
      expect(sourceOf("file-storage-local")).to.deep.equal({
        type: "package",
        package: "@antelopejs/file-storage-local",
        version: HARNESS_MODULES["file-storage-local"],
      });
    }
  });
});

describe("[unit] verified cleanup — frontend module registration (s02-r019)", () => {
  it("declares the session handoff endpoint as an authEstablishEndpoint", () => {
    const registration = frontendModule({}, { dev: true });
    assert.isDefined(registration);
    expect(registration.name).to.equal("@antelopejs/dms-frontend-vue");
    expect(registration.renderer).to.deep.equal({ name: "vue", version: "3" });
    expect(registration.authEstablishEndpoints).to.deep.equal([
      "/api/auth/session-handoff",
    ]);
  });
});

describe("[unit] verified cleanup — oauth relay and state guard (s05-r027)", () => {
  let previousSecret = "";

  beforeEach(() => {
    previousSecret = getAuthConfig().jwtSecret;
  });

  afterEach(() => {
    getAuthConfig().jwtSecret = previousSecret;
  });

  it("refuses empty jwtSecret at the relay guard and OAuth controller entry points", async () => {
    getAuthConfig().jwtSecret = "";
    const relayError = catchSyncHttpResult(() =>
      assertOAuthRelay("any-header"),
    );
    expect(relayError.getStatus()).to.equal(HTTP_INTERNAL_ERROR);
    expect(relayError.getBody()).to.equal("error.oauth.jwt_secret_missing");

    const controller = new AuthController();
    controller.oauthRelayHeader = "any-header";
    const authorizeError = catchSyncHttpResult(() => {
      controller.oauthAuthorizeUrl("github");
    });
    expect(authorizeError.getStatus()).to.equal(HTTP_INTERNAL_ERROR);
    expect(authorizeError.getBody()).to.equal("error.oauth.jwt_secret_missing");

    const callbackError = await httpRejectionOf(
      Promise.resolve().then(() => controller.oauthCallback("github", {})),
    );
    expect(callbackError.getStatus()).to.equal(HTTP_INTERNAL_ERROR);
    expect(callbackError.getBody()).to.equal("error.oauth.jwt_secret_missing");
  });

  it("signs, validates once, and rejects replays when jwtSecret is configured", () => {
    getAuthConfig().jwtSecret = TEST_JWT_SECRET;
    const state = signOAuthState("github");
    expect(() => assertValidOAuthState(state, state, "github")).to.not.throw();
    const replay = catchSyncHttpResult(() =>
      assertValidOAuthState(state, state, "github"),
    );
    expect(replay.getStatus()).to.equal(HTTP_BAD_REQUEST);
    expect(replay.getBody()).to.equal("error.oauth.invalid_state");
  });
});

describe("[unit] verified cleanup — failed sign-ins burst query (s05-r006)", () => {
  const now = new Date("2026-10-02T12:00:00.000Z");
  const since = new Date(now.getTime() - FAILED_SIGN_IN_WINDOW_MS);
  const atMinutesAgo = (minutes: number) =>
    new Date(now.getTime() - minutes * MINUTE_MS);

  it("filters to userId and window and sorts failures oldest-first in listBurst", async () => {
    const rows: StoredAttemptRow[] = [
      {
        _id: "other-user",
        userId: "u-other",
        kind: "failed",
        createdAt: atMinutesAgo(1),
      },
      {
        _id: "stale-fail",
        userId: "u1",
        kind: "failed",
        createdAt: atMinutesAgo(20),
      },
      { _id: "boundary", userId: "u1", kind: "failed", createdAt: since },
      { _id: "f3", userId: "u1", kind: "failed", createdAt: atMinutesAgo(2) },
      { _id: "f0", userId: "u1", kind: "failed", createdAt: atMinutesAgo(10) },
      { _id: "f2", userId: "u1", kind: "failed", createdAt: atMinutesAgo(4) },
      { _id: "f4", userId: "u1", kind: "failed", createdAt: atMinutesAgo(1) },
      { _id: "f1", userId: "u1", kind: "failed", createdAt: atMinutesAgo(6) },
      {
        _id: "stale-alert",
        userId: "u1",
        kind: "alerted",
        createdAt: atMinutesAgo(30),
      },
    ];
    const model = new InMemoryAttemptsModel(rows);
    const records = await model.listBurst(
      "u1",
      since,
      FAILED_SIGN_IN_THRESHOLD,
    );

    expect(records.map((row) => row._id)).to.deep.equal([
      "f0",
      "f1",
      "f2",
      "f3",
      "f4",
    ]);
    expect(evaluateFailedSignIns(records)).to.deep.equal({
      failures: FAILED_SIGN_IN_THRESHOLD,
      alertKey: "f0",
    });
  });

  it("suppresses alerts when listBurst returns an in-window alert", async () => {
    const rows: StoredAttemptRow[] = [
      { _id: "f0", userId: "u1", kind: "failed", createdAt: atMinutesAgo(10) },
      { _id: "f1", userId: "u1", kind: "failed", createdAt: atMinutesAgo(8) },
      { _id: "f2", userId: "u1", kind: "failed", createdAt: atMinutesAgo(6) },
      { _id: "f3", userId: "u1", kind: "failed", createdAt: atMinutesAgo(4) },
      { _id: "f4", userId: "u1", kind: "failed", createdAt: atMinutesAgo(2) },
      {
        _id: "alert-1",
        userId: "u1",
        kind: "alerted",
        createdAt: atMinutesAgo(1),
      },
    ];
    const model = new InMemoryAttemptsModel(rows);
    const records = await model.listBurst(
      "u1",
      since,
      FAILED_SIGN_IN_THRESHOLD,
    );

    expect(evaluateFailedSignIns(records)).to.deep.equal({
      failures: FAILED_SIGN_IN_THRESHOLD,
    });
  });
});

describe("[unit] verified cleanup — identity proof password check (s05-r011)", () => {
  it("reads the stored row once when proving identity and refuses a missing password", async () => {
    const staleUser = plainPasswordUserFixture({
      _id: "u-identity-1",
      password: null,
    });
    const storedUser = plainPasswordUserFixture({
      _id: "u-identity-1",
      password: "$scrypt$stored-password-hash",
      testHashAsync: async () => false,
    });
    const model = new StubUserModel(storedUser);

    const error = await httpRejectionOf(proveIdentity(model, staleUser, {}));
    expect(error.getStatus()).to.equal(HTTP_BAD_REQUEST);
    expect(error.getBody()).to.equal("error.invalid_current_password");
    expect(model.getCalls).to.equal(1);
  });

  it("skips the password check when the stored account has no password", async () => {
    const user = plainPasswordUserFixture({
      _id: "u-identity-2",
      password: null,
      twoFactorMethods: [],
    });
    const model = new StubUserModel(user);

    const error = await httpRejectionOf(proveIdentity(model, user, {}));
    expect(error.getStatus()).to.equal(HTTP_BAD_REQUEST);
    expect(error.getBody()).to.equal("error.proof_code_required");
    expect(model.getCalls).to.equal(1);
  });
});

describe("[unit] verified cleanup — shared token rotation (s03-r020)", () => {
  let previousSecret = "";

  before(() => {
    ImplementInterface(authInterface, authImpl);
  });

  beforeEach(() => {
    previousSecret = getAuthConfig().jwtSecret;
    getAuthConfig().jwtSecret = TEST_JWT_SECRET;
  });

  afterEach(() => {
    getAuthConfig().jwtSecret = previousSecret;
  });

  it("refuses malformed tokens on both refresh and redeemSessionHandoff with 401", async () => {
    const sessionModel = new RotatingSessionModel(null);
    const refreshErr = await httpRejectionOf(
      refresh(sessionModel, { token: "not-a-jwt" }),
    );
    const handoffErr = await httpRejectionOf(
      redeemSessionHandoff(sessionModel, { token: "not-a-jwt" }),
    );
    expect(refreshErr.getStatus()).to.equal(HTTP_UNAUTHORIZED);
    expect(handoffErr.getStatus()).to.equal(HTTP_UNAUTHORIZED);
  });

  it("rotates the refresh token and returns a Bearer token pair", async () => {
    const owner = userFixture({
      _id: "vc-rotate-owner",
      owner: true,
      authKey: "rotate-key",
    });
    const sessionModel = new RotatingSessionModel("rotated-refresh-token");

    const response = await rotateSessionTokens(
      sessionModel,
      owner,
      "vc-tenant",
      "vc-session",
      "previous-token",
    );

    expect(response.token_type).to.equal("Bearer");
    expect(response.refresh_token).to.equal("rotated-refresh-token");
    expect(response.access_token).to.be.a("string").and.not.equal("");
    expect(response.expires_in).to.be.greaterThan(0);
    expect(sessionModel.rotatedWith).to.have.lengthOf(1);
    expect(sessionModel.rotatedWith[0]?.sessionId).to.equal("vc-session");
    expect(sessionModel.rotatedWith[0]?.currentToken).to.equal(
      "previous-token",
    );
  });

  it("announces sign-ins ended and throws 401 when rotation returns null", async () => {
    const owner = userFixture({
      _id: "vc-expired-owner",
      owner: true,
      authKey: "expired-key",
    });
    const sessionModel = new RotatingSessionModel(null);
    const events: string[] = [];
    const unsubscribe = getRealtimeBroker().subscribe(
      buildSignInTopic(owner._id),
      (event) => {
        events.push(event.type);
      },
    );
    try {
      const error = await httpRejectionOf(
        rotateSessionTokens(
          sessionModel,
          owner,
          "vc-tenant",
          "vc-session",
          "stale-token",
        ),
      );
      expect(error.getStatus()).to.equal(HTTP_UNAUTHORIZED);
      expect(error.getBody()).to.equal("error.session_expired");
      await new Promise((resolve) => setImmediate(resolve));
      expect(events).to.include("sign-ins-ended");
    } finally {
      unsubscribe();
    }
  });
});
