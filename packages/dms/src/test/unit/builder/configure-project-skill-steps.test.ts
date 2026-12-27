import { ImplementInterface } from "@antelopejs/interface-core";
import * as Builder from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import * as implementation from "../../../implementations/dms-builder";
import { confirmedCall, useErpFixture } from "./helpers/connection-access";
import { skillStep } from "./helpers/skill-steps";
import { OP_TIMEOUT } from "./mapped-database";

describe("[unit] builder_configure_project writes the steps dms-external-database shows", function () {
  this.timeout(OP_TIMEOUT);
  const erp = useErpFixture();

  before(() => {
    ImplementInterface(Builder, implementation);
  });

  for (const id of ["mongodb-erp", "rethinkdb-erp"]) {
    it(`keeps the disabledExports of the ${id} step`, async () => {
      erp.writeModules([]);
      const step = skillStep(id);
      step.entry.source["version"] = ">=1.0.0 <2.0.0";
      const answer = await confirmedCall({ steps: [step] });
      expect(answer.isError, answer.content[0]?.text).to.equal(undefined);
      const written = erp.app().read("../antelope.config.ts");
      expect(written.replace(/\s/g, "")).to.include(
        `disabledExports:${JSON.stringify(step.entry.disabledExports)}`,
      );
    });
  }
});
