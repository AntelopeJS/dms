import { basename, posix } from "node:path";
import {
  Controller,
  Delete,
  HTTPResult,
  JSONBody,
  Parameter,
  Post,
  Route,
} from "@antelopejs/interface-api";
import { z } from "zod";
import { type CreateRefusal, createMockup } from "./create";
import { MOCKUP_API } from "./fixtures";
import { type LivePages } from "./live-page";
import {
  deleteMockup,
  duplicateMockup,
  type ManageRefusal,
  type MockupNamed,
  renameMockup,
} from "./manage";
import { mockupNameSchema, parseMockupName } from "./model";
import { MockupOwnerController } from "./owner-controller";
import type { PageCaptureStore } from "./page-captures";
import { notFound } from "./refusals";
import {
  MAX_CREATE_BODY_BYTES,
  parseReferences,
  REFERENCES_DIRECTORY,
  referenceSchema,
} from "./references";

const HTTP_BAD_REQUEST = 400;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;
const MAX_TITLE_LENGTH = 120;

const renameBodySchema = z
  .object({
    name: mockupNameSchema.optional(),
    title: z.string().trim().min(1).max(MAX_TITLE_LENGTH).optional(),
  })
  .strict()
  .refine(({ name, title }) => name !== undefined || title !== undefined, {
    message: "give a name, a title, or both",
  });

const duplicateBodySchema = z
  .object({ name: mockupNameSchema.optional() })
  .strict();

const createBodySchema = z
  .object({
    title: z.string().trim().min(1).max(MAX_TITLE_LENGTH),
    connection: z
      .object({
        id: z.string().min(1),
        access: z.enum(["read", "read-write"]),
      })
      .strict()
      .optional(),
    references: z.array(referenceSchema).optional(),
  })
  .strict();

/** What a create answers: the new mockup, and where its reference files are, relative to the folder that holds the mockups directory. */
interface MockupCreated extends MockupNamed {
  references: string[];
}

function createRefusal(refused: CreateRefusal): HTTPResult {
  switch (refused.kind) {
    case "no_free_name":
      return new HTTPResult(HTTP_CONFLICT, {
        message: "$dms.refusals.mockup.no_free_title",
      });
  }
}

function refusal(
  refused: ManageRefusal | { kind: "no_free_name" },
): HTTPResult {
  switch (refused.kind) {
    case "no_mockup":
      return notFound("mockup");
    case "exists":
      return new HTTPResult(HTTP_CONFLICT, {
        message: "$dms.refusals.mockup.exists",
      });
    case "no_free_name":
      return new HTTPResult(HTTP_CONFLICT, {
        message: "$dms.refusals.mockup.no_free_name",
      });
    case "unwritable":
      return new HTTPResult(HTTP_UNPROCESSABLE, { message: refused.reason });
  }
}

function badBody(error: z.ZodError): HTTPResult {
  return new HTTPResult(HTTP_BAD_REQUEST, { message: error.message });
}

/**
 * The routes that create, rename, copy and delete a mockup's folder, which
 * the Mockups page's "New mockup" card and card menu call. Development
 * only, and platform owners only, like the rest of the mockup API. A mockup
 * deleted, or renamed to another name, takes the images the Overview drew of
 * its pages with it, so one made later under its name draws its own. A blank
 * mockup starts from the pages `pages` reads.
 */
export function registerManageRoutes(
  mockupsDir: string,
  captures: PageCaptureStore,
  pages: LivePages,
) {
  function nameOf(raw: string) {
    const name = parseMockupName(raw);
    if (!name) throw notFound("mockup");
    return name;
  }

  class MockupManageController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
    @Post("/")
    async create(
      @JSONBody(MAX_CREATE_BODY_BYTES) body: unknown,
    ): Promise<MockupCreated> {
      await this.assertOwner();
      const request = createBodySchema.safeParse(body);
      if (!request.success) throw badBody(request.error);
      const { title, connection, references } = request.data;
      const files = parseReferences(references ?? []);
      if (!files.ok) {
        throw new HTTPResult(HTTP_BAD_REQUEST, {
          message: files.issue.message,
        });
      }
      const created = await createMockup(
        mockupsDir,
        {
          title,
          connection: connection && {
            connection: connection.id,
            access: connection.access,
          },
          references: files.files,
        },
        pages,
      );
      if (created.kind !== "done") throw createRefusal(created);
      return {
        name: created.name,
        references: created.references.map((file) =>
          posix.join(
            basename(mockupsDir),
            created.name,
            REFERENCES_DIRECTORY,
            file,
          ),
        ),
      };
    }

    @Route("handler", "patch", ":name")
    async rename(
      @Parameter("name") rawName: string,
      @JSONBody() body: unknown,
    ): Promise<MockupNamed> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const change = renameBodySchema.safeParse(body);
      if (!change.success) throw badBody(change.error);
      const renamed = await renameMockup(mockupsDir, name, change.data);
      if (renamed.kind !== "done") throw refusal(renamed);
      if (renamed.name !== name) await captures.forget(name);
      return { name: renamed.name };
    }

    @Post(":name/duplicate")
    async duplicate(
      @Parameter("name") rawName: string,
      @JSONBody() body: unknown,
    ): Promise<MockupNamed> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const request = duplicateBodySchema.safeParse(body ?? {});
      if (!request.success) throw badBody(request.error);
      const copied = await duplicateMockup(mockupsDir, name, request.data.name);
      if (copied.kind !== "done") throw refusal(copied);
      return { name: copied.name };
    }

    @Delete(":name")
    async remove(
      @Parameter("name") rawName: string,
    ): Promise<{ name: string }> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const deleted = await deleteMockup(mockupsDir, name);
      if (deleted.kind !== "done") throw refusal(deleted);
      await captures.forget(name);
      return { name };
    }
  }
  return MockupManageController;
}
