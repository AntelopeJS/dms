import {
  Controller,
  Delete,
  Get,
  JSONBody,
  Parameter,
  Post,
  Put,
} from "@antelopejs/interface-api";
import { GetModel, Model } from "@antelopejs/interface-database-decorators";
import { internal } from "@antelopejs/interface-dms-automation";
import {
  currentAuditSource,
  recordBusinessEvent,
  runAsAutomation,
  runAsCron,
} from "@antelopejs/interface-dms/audit-trail";
import { AuthUser } from "@antelopejs/interface-dms/auth";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { AuthTenantMember } from "@antelopejs/interface-dms/guards";
import { GetEventStream } from "@antelopejs/interface-event-store";
import { z } from "zod";
import {
  ObservedLocalizedNoteModel,
  OBSERVED_LOCALIZED_NOTES_TABLE,
  ObservedLedgerModel,
  ObservedNoteModel,
  OBSERVED_LEDGER_TABLE,
  OBSERVED_NOTES_TABLE,
} from "./observed-notes-table";
import { renameNoteAfterHops } from "./observed-notes-service";
import { ObservedNoteView } from "./observed-notes-stream";

export {
  OBSERVED_LEDGER_TABLE,
  OBSERVED_LOCALIZED_NOTES_TABLE,
  OBSERVED_NOTES_TABLE,
};
export const OBSERVED_LOCALIZED_ROUTE = "/api/observed/localized";
export const OBSERVED_NOTES_ROUTE = "/api/observed/notes";
export const OBSERVED_CRON_NAME = "observed-notes-cron";
export const OBSERVED_BUSINESS_EVENT = "note-published";

const TitleBody = z.object({ title: z.string() });
const LocalizedBody = z.object({ title: z.record(z.string(), z.string()) });
const AutomationStepBody = z.object({
  procedureId: z.string(),
  procedureName: z.string().optional(),
  runId: z.string(),
});

/** Custom routes that write a module table, none of them a table view's. */
export class ObservedNoteController extends Controller(OBSERVED_NOTES_ROUTE) {
  @Model(ObservedNoteModel)
  declare notes: ObservedNoteModel;

  @Get("/:id")
  async read(
    @AuthUser() _user: User,
    @Parameter("id") id: string,
  ): Promise<{ title: string } | undefined> {
    const note = await this.notes.get(id);
    return note && { title: note.title };
  }

  @Post("/")
  async create(
    @AuthUser() _user: User,
    @JSONBody() body: unknown,
  ): Promise<{ id: string }> {
    const [id] = await this.notes.insert(TitleBody.parse(body));
    return { id };
  }

  @Put("/:id/title")
  async rename(
    @AuthUser() _user: User,
    @Parameter("id") id: string,
    @JSONBody() body: unknown,
  ): Promise<void> {
    await this.notes.update(id, TitleBody.parse(body));
  }

  @Put("/:id/title-as-member")
  async renameAsMember(
    @AuthTenantMember() _member: User,
    @Parameter("id") id: string,
    @JSONBody() body: unknown,
  ): Promise<void> {
    await this.notes.update(id, TitleBody.parse(body));
  }

  @Put("/:id/title-later")
  async renameLater(
    @AuthUser() _user: User,
    @Parameter("id") id: string,
    @JSONBody() body: unknown,
  ): Promise<void> {
    await renameNoteAfterHops(id, TitleBody.parse(body).title);
  }

  @Delete("/:id")
  async remove(
    @AuthUser() _user: User,
    @Parameter("id") id: string,
  ): Promise<void> {
    await this.notes.delete(id);
  }

  @Post("/:id/publish")
  async publish(
    @AuthUser() _user: User,
    @Parameter("id") id: string,
  ): Promise<void> {
    await recordBusinessEvent({
      table: OBSERVED_NOTES_TABLE,
      recordId: id,
      name: OBSERVED_BUSINESS_EVENT,
      recordLabel: "Published note",
    });
  }

  /** Writes with no authenticated identity: nobody can be named in the trail. */
  @Post("/anonymous")
  async anonymous(@JSONBody() body: unknown): Promise<{ id: string }> {
    const [id] = await this.notes.insert(TitleBody.parse(body));
    return { id };
  }

  /** Records a business event with no audit source, and answers whether it threw. */
  @Post("/anonymous-event")
  async anonymousEvent(): Promise<{ refused: boolean }> {
    try {
      await recordBusinessEvent({
        table: OBSERVED_NOTES_TABLE,
        recordId: "anonymous",
        name: OBSERVED_BUSINESS_EVENT,
      });
    } catch {
      return { refused: true };
    }
    return { refused: false };
  }

  /**
   * Inserts a note the way a dms-automation step does: under its procedure
   * origin and with no request principal wrapper of the module's own.
   */
  @Post("/automation-step")
  async automationStep(@JSONBody() body: unknown): Promise<{ id: string }> {
    const { procedureId, procedureName, runId } =
      AutomationStepBody.parse(body);
    const [id] = await internal.RunAsProcedureOrigin(
      {
        procedureId,
        procedureName: procedureName ?? procedureId,
        runId,
        chain: [],
      },
      () => this.notes.insert({ title: "From the automation step" }),
    );
    return { id };
  }

  /** Reads the audit source and records a business event inside a step with no wrapper. */
  @Post("/automation-step-event")
  async automationStepEvent(
    @JSONBody() body: unknown,
  ): Promise<{ source: unknown }> {
    const { procedureId, procedureName, runId } =
      AutomationStepBody.parse(body);
    return internal.RunAsProcedureOrigin(
      {
        procedureId,
        procedureName: procedureName ?? procedureId,
        runId,
        chain: [],
      },
      async () => {
        const source = await currentAuditSource();
        await recordBusinessEvent({
          table: OBSERVED_NOTES_TABLE,
          recordId: "step-event",
          name: OBSERVED_BUSINESS_EVENT,
        });
        return { source };
      },
    );
  }

  /** Runs the module's cron job once, as its schedule would. */
  @Post("/cron")
  async cron(): Promise<{ id: string }> {
    return { id: await runObservedNotesCron() };
  }

  @Post("/ledgered")
  async createLedgered(@AuthUser() _user: User): Promise<{ id: string }> {
    return { id: await insertLedgeredNote() };
  }

  @Post("/ledgered-cron")
  async createLedgeredAsCron(): Promise<{ id: string }> {
    return { id: await runAsCron(OBSERVED_CRON_NAME, insertLedgeredNote) };
  }

  @Post("/ledgered-automation")
  async createLedgeredAsAutomation(
    @JSONBody() body: unknown,
  ): Promise<{ id: string }> {
    const step = AutomationStepBody.parse(body);
    return { id: await runAsAutomation(step, insertLedgeredNote) };
  }
}

/** A custom route that sets a localized title through a model. */
export class ObservedLocalizedController extends Controller(
  OBSERVED_LOCALIZED_ROUTE,
) {
  @Model(ObservedLocalizedNoteModel)
  declare notes: ObservedLocalizedNoteModel;

  @Post("/")
  async create(
    @AuthUser() _user: User,
    @JSONBody() body: unknown,
  ): Promise<{ id: string }> {
    const [id] = await this.notes.insert(LocalizedBody.parse(body));
    return { id };
  }

  @Put("/:id")
  async rename(
    @AuthUser() _user: User,
    @Parameter("id") id: string,
    @JSONBody() body: unknown,
  ): Promise<void> {
    await this.notes.update(id, LocalizedBody.parse(body));
  }
}

/** Inserts a note, its entry in the module's ledger and its event in the module's log, both of which the audit trail leaves out. */
async function insertLedgeredNote(): Promise<string> {
  const [id] = await GetModel(ObservedNoteModel).insert({
    title: "Ledgered",
  });
  await GetModel(ObservedLedgerModel).insert({ noteId: id });
  await GetEventStream(ObservedNoteView, DEFAULT_TENANT_ID).append([
    { at: new Date(), noteId: id },
  ]);
  return id;
}

/** The module's cron job: inserts a note under the cron's name. */
export function runObservedNotesCron(): Promise<string> {
  return runAsCron(OBSERVED_CRON_NAME, async () => {
    const [id] = await GetModel(ObservedNoteModel).insert({
      title: "From the cron",
    });
    return id;
  });
}
