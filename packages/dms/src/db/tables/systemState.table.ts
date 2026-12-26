import {
  Field,
  Fixture,
  Index,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";

export const systemStateTableName = "system_state";

const defaultSystemState: Partial<SystemState>[] = [
  {
    has_onboarded: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
];

@Fixture(() => defaultSystemState)
@RegisterTable(systemStateTableName, CORE_SCHEMA_NAME)
export class SystemState extends Table {
  @Field("string") declare _id: string;

  @Field("boolean") declare has_onboarded: boolean;

  /** Platform name chosen during onboarding; the configured meta title otherwise. */
  @Field("string") declare platform_name?: string;

  /** Language chosen during onboarding for the administrator account. */
  @Field("string") declare default_language?: string;

  /** When every role of every workspace was given "Read through an AI agent", once, as it was introduced. */
  @Field("date") declare ai_read_granted_at?: Date;

  /** When the members deleted before the DMS erased them from other people's rows and from the audit trail's values were looked for, once. */
  @Field("date") declare former_members_erased_from_trail_at?: Date;

  @Index() @Field("date") declare createdAt: Date;
  @Index() @Field("date") declare updatedAt: Date;
}
