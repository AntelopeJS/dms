import {
  BasicDataModel,
  Field,
  LocalizationModifier,
  Localized,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { ExcludeFromAuditTrail } from "@antelopejs/interface-dms/audit-trail";
import {
  CORE_SCHEMA_NAME,
  TENANT_SCHEMA_NAME,
} from "@antelopejs/interface-dms/constants";

export const OBSERVED_NOTES_TABLE = "observed-notes";

@RegisterTable(OBSERVED_NOTES_TABLE, CORE_SCHEMA_NAME)
export class ObservedNote extends Table {
  @Field("string") declare title: string;
}

export class ObservedNoteModel extends BasicDataModel(
  ObservedNote,
  OBSERVED_NOTES_TABLE,
) {}

export const OBSERVED_LEDGER_TABLE = "observed-ledger";

/** A module's bookkeeping table, left out of the audit trail. */
@ExcludeFromAuditTrail()
@RegisterTable(OBSERVED_LEDGER_TABLE, CORE_SCHEMA_NAME)
export class ObservedLedgerEntry extends Table {
  @Field("string") declare noteId: string;
}

export class ObservedLedgerModel extends BasicDataModel(
  ObservedLedgerEntry,
  OBSERVED_LEDGER_TABLE,
) {}

export const OBSERVED_TENANT_NOTES_TABLE = "observed-tenant-notes";

@RegisterTable(OBSERVED_TENANT_NOTES_TABLE, TENANT_SCHEMA_NAME)
export class ObservedTenantNote extends Table {
  @Field("string") declare title: string;
}

export class ObservedTenantNoteModel extends BasicDataModel(
  ObservedTenantNote,
  OBSERVED_TENANT_NOTES_TABLE,
) {}

export const OBSERVED_LOCALIZED_NOTES_TABLE = "observed-localized-notes";

/** A table that did not opt in to values, with a localized field. */
@RegisterTable(OBSERVED_LOCALIZED_NOTES_TABLE, CORE_SCHEMA_NAME)
export class ObservedLocalizedNote extends Table.with(LocalizationModifier) {
  @Localized() @Field("any") declare title: Record<string, string>;
}

export class ObservedLocalizedNoteModel extends BasicDataModel(
  ObservedLocalizedNote,
  OBSERVED_LOCALIZED_NOTES_TABLE,
) {}
