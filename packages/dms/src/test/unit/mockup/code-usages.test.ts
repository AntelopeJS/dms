import {
  chmod,
  mkdir,
  mkdtemp,
  rm,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
import {
  getBuilderConfig,
  resolveProjectPath,
  setBuilderConfig,
} from "../../../config";
import {
  type CodeUsages,
  CodeUsageScanner,
  MAX_FILE_BYTES,
  templateUsages,
} from "../../../implementations/dms-builder/engine/code-usages";
import {
  BUILDER_SYSTEMS,
  designHistoryOperations,
  MOCKUP_DESIGN_API,
} from "../../../mockup";
import { serveMockupRoutes } from "../../helpers/mockup-routes";
import { itOnPosix } from "../../helpers/posix";

const CARD = `<script setup lang="ts">
const label = "<UButton>";
</script>

<template>
  <DmsCardPanel>
    <UButton label="Save" />
    <u-button color="neutral" variant="ghost" icon="i-ph-x" />
    <UButton :color="tone" variant="soft" />
    <UButton v-bind="action" />
    <template v-if="open">
      <UInput icon="i-ph-magnifying-glass" />
    </template>
    <UInput v-model="name" />
    <DmsStatusPill tone="success" label="Paid" />
    <DmsStatusPill :tone="status" />
    <UIcon name="i-ph-house" />
  </DmsCardPanel>
</template>
`;

const brief = (usages: CodeUsages["usages"]) =>
  usages.map(({ atom, variant, line }) => `${line} ${atom} ${variant}`);

describe("[unit] code usages of the public atoms", () => {
  it("names each atom of a template with its variant and line, and nothing in the script (fails when a script string, a non-atom tag or a bound prop is read as a variant)", () => {
    expect(brief(templateUsages(CARD, "app/Card.vue"))).to.deep.equal([
      "6 card default",
      "7 button primary-default",
      "8 button neutral-ghost",
      "9 button ?-soft",
      "10 button ?-?",
      "12 input search",
      "14 input default",
      "15 status success",
      "16 status ?",
    ]);
  });

  it("reads no usage from a file without a template (fails when the script is parsed as markup)", () => {
    expect(
      templateUsages('<script>const a = "<UButton />";</script>', "a.vue"),
    ).to.deep.equal([]);
  });

  describe("a scan of a directory", () => {
    let root: string;
    let layer: string;

    beforeEach(async () => {
      root = await mkdtemp(join(tmpdir(), "dms-code-usages-"));
      layer = join(root, "frontend-vue");
      await mkdir(join(layer, "app", "components"), { recursive: true });
      await writeFile(join(layer, "app", "components", "Card.vue"), CARD);
    });

    afterEach(async () => {
      await rm(root, { recursive: true, force: true });
    });

    it("reads the layer's Vue files and leaves dependencies, hidden and built folders and links out (fails when the walk follows them)", async () => {
      const outside = await mkdtemp(join(tmpdir(), "dms-code-outside-"));
      try {
        await writeFile(
          join(outside, "Leak.vue"),
          "<template><UButton /></template>",
        );
        for (const folder of ["node_modules/pkg", ".nuxt", "dist"]) {
          await mkdir(join(layer, folder), { recursive: true });
          await writeFile(
            join(layer, folder, "Other.vue"),
            "<template><UButton /></template>",
          );
        }
        await symlink(outside, join(layer, "app", "linked"));
        await symlink(
          join(outside, "Leak.vue"),
          join(layer, "app", "Leak.vue"),
        );

        const scan = await new CodeUsageScanner().scan(root, layer);

        expect(scan).to.include({ files: 1, skipped: 0, truncated: false });
        expect(new Set(scan.usages.map((usage) => usage.file))).to.deep.equal(
          new Set(["frontend-vue/app/components/Card.vue"]),
        );
      } finally {
        await rm(outside, { recursive: true, force: true });
      }
    });

    it("counts an edit on the next scan and drops a removed file (fails when a stale count is served)", async () => {
      const scanner = new CodeUsageScanner();
      const file = join(layer, "app", "components", "Card.vue");
      expect((await scanner.scan(root, layer)).usages).to.have.length(9);

      await writeFile(file, "<template><UBadge color='error' /></template>");
      const later = new Date(Date.now() + 5000);
      await utimes(file, later, later);
      expect(brief((await scanner.scan(root, layer)).usages)).to.deep.equal([
        "1 badge error-default",
      ]);

      await rm(file);
      expect((await scanner.scan(root, layer)).usages).to.deep.equal([]);
    });

    it("leaves dependency and built folders out whatever their case (fails when Node_Modules or DIST is walked)", async () => {
      for (const folder of ["Node_Modules/pkg", "DIST"]) {
        await mkdir(join(layer, folder), { recursive: true });
        await writeFile(
          join(layer, folder, "Other.vue"),
          "<template><UButton /></template>",
        );
      }

      const scan = await new CodeUsageScanner().scan(root, layer);

      expect(scan).to.include({ files: 1 });
    });

    itOnPosix(
      "skips a folder and a file it cannot read and counts the rest (fails when one unreadable entry fails the whole scan)",
      async () => {
        const closed = join(layer, "app", "closed");
        await mkdir(closed);
        await writeFile(
          join(closed, "Hidden.vue"),
          "<template><UButton /></template>",
        );
        const unreadable = join(layer, "app", "Unreadable.vue");
        await writeFile(unreadable, "<template><UButton /></template>");
        await chmod(closed, 0o000);
        await chmod(unreadable, 0o000);
        try {
          const scan = await new CodeUsageScanner().scan(root, layer);

          expect(scan).to.include({ files: 1, skipped: 1 });
          expect(scan.usages).to.have.length(9);
        } finally {
          await chmod(closed, 0o755);
          await chmod(unreadable, 0o644);
        }
      },
    );

    it("leaves a file over the size bound unread (fails when any size is parsed)", async () => {
      await writeFile(
        join(layer, "app", "Huge.vue"),
        `<template><UButton /></template><!--${"x".repeat(MAX_FILE_BYTES)}-->`,
      );

      const scan = await new CodeUsageScanner().scan(root, layer);

      expect(scan).to.include({ files: 1, skipped: 1 });
      expect(
        scan.usages.every((usage) => !usage.file.endsWith("Huge.vue")),
      ).to.equal(true);
    });
  });
});

const usagesAnswer = z.object({
  usages: z.array(z.object({ atom: z.string(), file: z.string() })),
  files: z.number(),
});

const FOUND: CodeUsages = {
  usages: [
    { atom: "button", variant: "primary-default", file: "a.vue", line: 1 },
  ],
  files: 1,
  skipped: 0,
  truncated: false,
};

describe("[unit] mockup design routes, code usages", () => {
  const served = serveMockupRoutes(
    JSON.stringify({ version: 1, pages: [] }),
    undefined,
    undefined,
    {
      get: () => Promise.reject(new Error("unused")),
      update: () => Promise.reject(new Error("unused")),
      preview: () => Promise.reject(new Error("unused")),
      usages: () => Promise.resolve(FOUND),
      compile: () => Promise.reject(new Error("unused")),
      export: () => Promise.reject(new Error("unused")),
      apply: () => Promise.reject(new Error("unused")),
      discard: () => Promise.reject(new Error("unused")),
      restore: () => Promise.reject(new Error("unused")),
      setEdits: () => Promise.reject(new Error("unused")),
      fingerprint: () => Promise.reject(new Error("unused")),
      history: designHistoryOperations(resolveProjectPath),
      systems: BUILDER_SYSTEMS,
    },
  );

  it("answers the scan to the owner (fails when the route is not wired to the scan)", async () => {
    const answer = await served().owner.get(`${MOCKUP_DESIGN_API}/usages`);

    expect(usagesAnswer.parse(answer.data)).to.deep.include({ files: 1 });
  });

  it("refuses where the builder is not enabled (fails when the scan runs outside development)", async () => {
    const builder = getBuilderConfig();
    setBuilderConfig({ ...builder, enabled: false });
    try {
      const answer = await served().owner.get(`${MOCKUP_DESIGN_API}/usages`);
      expect(answer.status).to.be.greaterThanOrEqual(400);
    } finally {
      setBuilderConfig(builder);
    }
  });
});
