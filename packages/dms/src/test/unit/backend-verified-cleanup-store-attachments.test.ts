import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ImplementInterface } from "@antelopejs/interface-core";
import { SchemaInstance } from "@antelopejs/interface-database";
import { QueryStage } from "@antelopejs/interface-database/common";
import {
  type Role,
  RoleModel,
  type TenantMember,
  TenantMemberModel,
} from "@antelopejs/interface-dms/db";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import * as tenantAccessInterface from "@antelopejs/interface-dms/tenant-access";
import {
  FileNotFoundError,
  IsFileNotFoundError,
} from "@antelopejs/interface-file-storage";
import { assert, expect } from "chai";
import { z } from "zod";
import * as permissionsImpl from "../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../implementations/dms/permissions-resolver";
import * as tenantAccessImpl from "../../implementations/dms/tenant-access";
import { ModuleStoreController } from "../../routes";
import {
  currentOperation,
  frontendRequirement,
  onModulesChanged,
  runStoreWork,
} from "../../store";
import {
  AddFrontendModule,
  removeFrontendModulesUnder,
} from "../../store/frontend";
import { httpRejectionOf } from "../helpers/http-rejection";
import { recordNpm, type RecordingNpm } from "../helpers/recording-npm";
import { requestContextFixture } from "../helpers/request-context";
import { userFixture } from "../helpers/user-fixture";

const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const FILE_NOT_FOUND_BRAND = Symbol.for(
  "@antelopejs/interface-file-storage/FileNotFoundError",
);
const PackageManifestSchema = z.object({
  dependencies: z.record(z.string(), z.string()).optional(),
});

class StubStoreMemberModel extends TenantMemberModel {
  constructor(private readonly member: TenantMember) {
    super(new SchemaInstance(QueryStage("instance", { id: undefined })));
  }

  override async getByUser(): Promise<TenantMember> {
    return this.member;
  }
}

class StubStoreRoleModel extends RoleModel {
  constructor() {
    super(new SchemaInstance(QueryStage("instance", { id: undefined })));
  }

  override async getBy(): Promise<Role[]> {
    return [];
  }
}

function makeStoreController(isOwner: boolean): ModuleStoreController {
  const controller = new ModuleStoreController();
  controller.requestContext = requestContextFixture();
  controller.user = userFixture({
    _id: isOwner ? "vc-store-owner" : "vc-store-member",
    owner: isOwner,
  });
  const member = TenantMemberModel.fromPlainData({
    userId: controller.user._id,
    roleIds: [],
    isTenantOwner: false,
  });
  controller.memberModel = new StubStoreMemberModel(member);
  controller.roleModel = new StubStoreRoleModel();
  return controller;
}

describe("[unit] verified cleanup — file-not-found brand guard (s10-r001)", () => {
  it("recognizes FileNotFoundError and cross-copy branded errors and rejects unbranded ones", async () => {
    expect(IsFileNotFoundError(new FileNotFoundError("missing.png"))).to.equal(
      true,
    );
    const crossCopy = new Error("File not found: other.png");
    Object.defineProperty(crossCopy, FILE_NOT_FOUND_BRAND, { value: true });
    expect(IsFileNotFoundError(crossCopy)).to.equal(true);

    const inherited = {};
    Object.setPrototypeOf(inherited, crossCopy);
    expect(IsFileNotFoundError(inherited)).to.equal(false);
    expect(IsFileNotFoundError(new Error("boom"))).to.equal(false);
    expect(IsFileNotFoundError(null)).to.equal(false);

    const manifestPath = path.resolve(__dirname, "../../../package.json");
    const manifest = PackageManifestSchema.parse(
      JSON.parse(await readFile(manifestPath, "utf8")),
    );
    expect(
      manifest.dependencies?.["@antelopejs/interface-file-storage"],
    ).to.match(/^~0\.2\./);
  });
});

describe("[unit] verified cleanup — frontend compatibility replacedFolder check (s03-r013)", () => {
  let root: string;
  let npm: RecordingNpm;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "dms-vc-compat-"));
    npm = await recordNpm();
    await npm.answer({
      "@antelopejs/dms-frontend": ["1.0.0", "2.0.0"],
    });
  });

  afterEach(async () => {
    removeFrontendModulesUnder(root);
    await npm.restore();
    await rm(root, { recursive: true, force: true });
  });

  it("omits loaded layers inside replacedFolder from breaks and keeps layers outside it", async () => {
    const replacedFolder = path.join(root, "replaced-module");
    const replacedLayer = path.join(replacedFolder, "frontend-vue");
    const siblingLayer = path.join(root, "other-module", "frontend-vue");
    await mkdir(replacedLayer, { recursive: true });
    await mkdir(siblingLayer, { recursive: true });
    const oldManifest = JSON.stringify({
      engines: { "@antelopejs/dms-frontend": "^1.0.0" },
    });
    await writeFile(path.join(replacedLayer, "package.json"), oldManifest);
    await writeFile(path.join(siblingLayer, "package.json"), oldManifest);

    AddFrontendModule({
      name: "vc-replaced-layer",
      sourcePath: replacedLayer,
      renderer: { name: "vue", version: "3" },
    });
    AddFrontendModule({
      name: "vc-sibling-layer",
      sourcePath: siblingLayer,
      renderer: { name: "vue", version: "3" },
    });

    const requirement = await frontendRequirement({
      range: "^2.0.0",
      running: "1.0.0",
      projectPath: root,
      replacedFolder,
      freshness: "fresh",
    });

    expect(requirement?.target).to.equal("2.0.0");
    const testBreaks = (requirement?.breaks ?? []).filter((entry) =>
      entry.name.startsWith("vc-"),
    );
    expect(testBreaks).to.deep.equal([
      { name: "vc-sibling-layer", range: "^1.0.0" },
    ]);
  });
});

describe("[unit] verified cleanup — store operation lock without queue (s06-r008)", () => {
  it("enforces one operation at a time, updates focus, and releases after resolve or reject", async () => {
    let changes = 0;
    const stop = onModulesChanged(() => {
      changes += 1;
    });
    try {
      const gate = Promise.withResolvers<void>();
      const started = Promise.withResolvers<void>();
      const first = runStoreWork("install", "vc-first", async (focus) => {
        started.resolve();
        expect(currentOperation()?.moduleId).to.equal("vc-first");
        focus("vc-focused");
        expect(currentOperation()?.moduleId).to.equal("vc-focused");
        await gate.promise;
        return "done";
      });
      await started.promise;

      const concurrent = await runStoreWork("update", "vc-second", async () => {
        expect.fail("concurrent store work must not execute");
      });
      expect(concurrent.ran).to.equal(false);
      if (!concurrent.ran) {
        expect(concurrent.busy.moduleId).to.equal("vc-focused");
      }

      gate.resolve();
      expect(await first).to.deep.equal({ ran: true, value: "done" });
      expect(currentOperation()).to.equal(undefined);
      expect(changes).to.equal(1);

      let rejected: unknown;
      try {
        await runStoreWork("enable", "vc-failing", async () => {
          throw new Error("boom");
        });
      } catch (error) {
        rejected = error;
      }
      assert.instanceOf(rejected, Error);
      expect(currentOperation()).to.equal(undefined);
      expect(changes).to.equal(2);

      const afterFailure = await runStoreWork(
        "disable",
        "vc-after",
        async () => 42,
      );
      expect(afterFailure).to.deep.equal({ ran: true, value: 42 });
      expect(changes).to.equal(3);
    } finally {
      stop();
    }
  });
});

describe("[unit] verified cleanup — store controller owner check before validation (s03-r044)", () => {
  before(() => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(tenantAccessInterface, tenantAccessImpl);
  });

  const handlers = [
    "update",
    "enable",
    "disable",
    "uninstall",
    "apply",
  ] as const;

  for (const name of handlers) {
    it(`checks owner before schema validation on ${name}`, async () => {
      const nonOwner = makeStoreController(false);
      const forbidden = await httpRejectionOf(nonOwner[name]({}));
      expect(forbidden.getStatus()).to.equal(HTTP_FORBIDDEN);
      expect(forbidden.getBody()).to.equal("error.unauthorized");

      const owner = makeStoreController(true);
      const badRequest = await httpRejectionOf(owner[name]({}));
      expect(badRequest.getStatus()).to.equal(HTTP_BAD_REQUEST);
    });
  }
});
