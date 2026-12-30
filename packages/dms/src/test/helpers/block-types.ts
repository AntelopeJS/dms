import { expect } from "chai";
import { GetBlockType } from "@antelopejs/interface-dms/base/block-types";
import { defined } from "./defined";

export function declaredBlockType(type: string) {
  const block = GetBlockType(type);
  expect(block, `${type} is declared`).to.not.equal(undefined);
  return defined(block);
}
