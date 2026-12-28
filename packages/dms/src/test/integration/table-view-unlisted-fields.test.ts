import { Controller, Parameter } from "@antelopejs/interface-api";
import { DataController } from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  Listable,
  ModelReference,
  ModifierKey,
} from "@antelopejs/interface-data-api/metadata";
import { Schema } from "@antelopejs/interface-database";
import {
  BasicDataModel,
  Encrypted,
  EncryptionModifier,
  Field,
  Hashed,
  HashModifier,
  LocalizationModifier,
  Localized,
  Model,
  RegisterSchema,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { Select } from "@antelopejs/interface-dms/base/table-view";
import { expect } from "chai";
import { listWithSearch } from "../../implementations/dms-base/table-view";
import { defined } from "../helpers/defined";
import { requestContextFixture } from "../helpers/request-context";
import { userFixture } from "../helpers/user-fixture";

const SCHEMA = "unlisted-fields";
const TABLE = "unlisted_fields";

@RegisterTable(TABLE, SCHEMA)
class Article extends Table.with(
  LocalizationModifier,
  EncryptionModifier,
  HashModifier,
) {
  @Field("string") declare reference: string;
  @Localized() @Field("string") declare title: string;
  @Localized() @Field("string") declare body: string;
  @Encrypted({ secretKey: "k".repeat(32) }) declare secret: string;
  @Hashed() declare password: string;
}

class ArticleModel extends BasicDataModel(Article, TABLE) {}

class ArticleAPI extends DataController(
  Article,
  {},
  Controller("/unlisted-fields"),
) {
  @ModelReference() @Model(ArticleModel) declare model: ArticleModel;

  @Parameter("x-content-language", "header")
  @ModifierKey(LocalizationModifier)
  declare language: string;

  @Listable()
  @Select()
  @Access(AccessMode.ReadWrite)
  declare reference: string;

  @Listable() @Access(AccessMode.ReadWrite) declare title: string;
  @Access(AccessMode.ReadWrite) declare body: string;
  @Access(AccessMode.ReadWrite) declare secret: string;
  @Access(AccessMode.ReadWrite) declare password: string;

  @Select(["body", "secret"])
  @Access(AccessMode.ReadOnly)
  get excerpt() {
    return `${this.body} ${this.secret.length}`;
  }
}

const user = userFixture({ _id: "unlisted-fields" });

describe("[integration] the fields a table view's list does not list", () => {
  let controller: ArticleAPI;

  before(async () => {
    await RegisterSchema(SCHEMA);
    controller = new ArticleAPI();
    controller.model = new ArticleModel(defined(Schema.get(SCHEMA)).instance());
    controller.language = "en";
    const row = Object.assign(new Article(), { reference: "A" });
    row.localize("en");
    Object.assign(row, {
      title: "Hello",
      body: "World",
      secret: "s3cret",
      password: "hunter2",
    });
    await controller.model.insert(row);
  });

  async function rowOf(params: { pluckMode?: string; noPluck?: boolean }) {
    const { results } = await listWithSearch(
      controller,
      requestContextFixture(),
      params,
      user,
    );
    return defined(results[0]);
  }

  it("leaves unlisted localized, encrypted and hashed fields out of the list (fails when reading a listed title brings the row's other modified fields, or a getter that reads them)", async () => {
    const row = await rowOf({});
    expect(row).to.include({ reference: "A", title: "Hello" });
    expect(row).to.not.have.any.keys("body", "secret", "password", "excerpt");
  });

  it("gives a selected getter the stored fields it names without answering them (fails when they are dropped before the getter reads them)", async () => {
    const row = await rowOf({ pluckMode: "select" });
    expect(row).to.include({ reference: "A", excerpt: "World 6" });
    expect(row).to.not.have.any.keys("title", "body", "secret", "password");
  });

  it("answers every readable field of a list without pluck", async () => {
    expect(await rowOf({ noPluck: true })).to.include({
      title: "Hello",
      body: "World",
      secret: "s3cret",
    });
  });
});
