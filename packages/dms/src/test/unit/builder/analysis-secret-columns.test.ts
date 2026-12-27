import { expect } from "chai";
import { proposeMapping } from "../../../implementations/dms-builder/engine";
import { Column, Input, Profiled, Relation } from "./analysis-catalog";

describe("the analysis of a table that holds credentials", () => {
  it("leaves out a column named like a credential, however the name is spelled, and keeps one that only speaks of a credential (fails when a name must equal one of a few words)", () => {
    const secrets = [
      "access_token",
      "refreshToken",
      "apikey",
      "apiKey",
      "hashed_password",
      "password_digest",
      "userPassword",
      "secret_key",
      "client_secret",
      "private_key",
      "password_salt",
      "tokens.refresh_token",
      "JWTSecret",
      "FCMToken",
      "SSHPrivateKey",
      "stripeAPIKey",
    ];
    const shown = [
      "token_count",
      "password_changed_at",
      "has_password",
      "tokens_used",
      "monkey",
      "secretary",
      "country_key",
      "asphalt",
      "TOKENIZED",
    ];
    const accounts = Relation({
      relation: "erp.accounts",
      key: ["id"],
      columns: [
        Column("id", "string", { nullable: false }),
        Column("name", "string"),
        ...[...secrets, ...shown].map((name) => Column(name, "string")),
      ],
    });
    const { resources } = proposeMapping(
      Input(
        [accounts],
        [
          Profiled("erp.accounts", 5, {
            name: { traits: ["label-candidate"], avgLength: 20 },
          }),
        ],
      ),
    );
    expect(
      resources.flatMap(({ leftOut }) => leftOut.map((entry) => entry.column)),
    ).to.deep.equal(secrets);
  });
});
