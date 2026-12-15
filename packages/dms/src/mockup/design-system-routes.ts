import {
  Controller,
  Delete,
  Get,
  Parameter,
  Post,
  Put,
  RawBody,
} from "@antelopejs/interface-api";
import type { OpResult } from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import {
  BUILDER_DESIGN,
  type DesignOperations,
  MOCKUP_DESIGN_API,
  parsed,
} from "./design-routes";
import { deletionRefusal, refusalResult } from "./design-system-deletion";
import type { DesignSystemEntry } from "./design-systems";
import { designSystemNameSchema } from "../implementations/dms-builder/engine/design-systems";
import { MockupOwnerController } from "./owner-controller";
import { notFound } from "./refusals";
import { BACKEND_PHRASES } from "./summary-phrases";

/** What `GET /api/mockup-design/systems` and `PUT /api/mockup-design/platform` answer. */
export interface DesignSystemList {
  /** `default` first, then by name. */
  systems: DesignSystemEntry[];
}

/** What `GET /api/mockup-design/systems/:name/uses` answers: what deleting the system would take or block. */
export interface DesignSystemUses {
  /** The mockups whose spec names the system, by name. */
  mockups: string[];
  /** How many versions its history keeps. */
  versions: number;
}

const createInput = z.strictObject({
  name: designSystemNameSchema,
  from: z.string().optional(),
});

const platformInput = z.strictObject({ system: z.string() });

/** The systems the project lists, each with its newest version number after the files on disk are kept. */
async function entriesOf(
  design: DesignOperations,
): Promise<DesignSystemEntry[]> {
  return Promise.all(
    (await design.systems.list()).map(async ({ name, platform }) => ({
      name,
      platform,
      seq: await design.history.newest(name),
    })),
  );
}

/**
 * The routes of the project's design systems: the list, a new system made
 * blank or as a copy of a listed one, and the move of the platform flag the
 * live dashboard is built from, what uses a system, and its deletion.
 * Development only, and platform owners only,
 * like the rest of the mockup API.
 */
export function registerDesignSystemRoutes(
  design: DesignOperations = BUILDER_DESIGN,
) {
  function listed(raw: string) {
    const system = design.history.system(raw);
    if (system === undefined) throw notFound("designSystem");
    return system;
  }

  class MockupDesignSystemController extends Controller(
    MOCKUP_DESIGN_API,
    MockupOwnerController,
  ) {
    @Get("systems")
    async list(): Promise<DesignSystemList> {
      await this.assertOwner();
      return { systems: await entriesOf(design) };
    }

    @Post("systems")
    async create(
      @RawBody() body: Buffer,
    ): Promise<OpResult<DesignSystemEntry>> {
      await this.assertOwner();
      const { name, from } = parsed(createInput, body);
      const source =
        from === undefined ? undefined : design.history.system(from);
      if (from !== undefined && source === undefined)
        throw notFound("designSystem");
      const created = await design.systems.create(name, source?.name);
      if (!created.ok) return created;
      const system = created.data.name;
      await design.history.record(system, {
        by: "you",
        ...(source
          ? BACKEND_PHRASES.copied(source.name)
          : BACKEND_PHRASES.createdBlank()),
      });
      const seq = await design.history.newest(system);
      return { ...created, data: { ...created.data, seq } };
    }

    @Put("platform")
    async platform(@RawBody() body: Buffer): Promise<DesignSystemList> {
      await this.assertOwner();
      const system = design.history.system(parsed(platformInput, body).system);
      if (system === undefined) throw notFound("designSystem");
      await design.systems.setPlatform(system.name);
      return { systems: await entriesOf(design) };
    }

    @Get("systems/:name/uses")
    async uses(@Parameter("name") raw: string): Promise<DesignSystemUses> {
      await this.assertOwner();
      const { name } = listed(raw);
      return {
        mockups: await design.systems.users(name),
        versions: (await design.history.list(name)).length,
      };
    }

    @Delete("systems/:name")
    async remove(
      @Parameter("name") raw: string,
    ): Promise<OpResult<DesignSystemList>> {
      await this.assertOwner();
      const system = listed(raw);
      const refusal = deletionRefusal(
        system,
        await design.systems.users(system.name),
      );
      if (refusal) return refusalResult(refusal);
      const changes = await design.systems.remove(system.name);
      await design.history.remove(system.name);
      return {
        ok: true,
        data: { systems: await entriesOf(design) },
        changes,
      };
    }
  }
  return MockupDesignSystemController;
}
