import { expect } from "chai";
import { z } from "zod";
import {
  CONFIRMATION_REQUIRED_CODE,
  createRepeatConfirmationGate,
  REPEAT_CONFIRMATION_WINDOW_MS,
  type RepeatConfirmationGate,
} from "../../../mcp/confirmation-gate";

const DELETE_PAGE = "builder_delete_page";
const SESSION_A = "session-a";
const SESSION_B = "session-b";
const CodeBlockSchema = z.object({ code: z.string() });

/** The `code` of a refusal's last block, or undefined when that block is not a code block. */
function codeOf(content: readonly { text: string }[] | undefined) {
  const last = content?.at(-1)?.text ?? "";
  try {
    return CodeBlockSchema.safeParse(JSON.parse(last)).data?.code;
  } catch {
    return undefined;
  }
}

describe("[unit] mcp repeat-confirmation gate", () => {
  let clock: number;
  let gate: RepeatConfirmationGate;

  beforeEach(() => {
    clock = 0;
    gate = createRepeatConfirmationGate(() => clock);
  });

  it("refuses a call the first time, with what it would run", () => {
    const refusal = gate.hold(SESSION_A, DELETE_PAGE, { pageRef: "/orders" });
    expect(refusal?.isError).to.equal(true);
    expect(refusal?.content[0]?.text).to.include(DELETE_PAGE);
    expect(refusal?.content[0]?.text).to.include('"pageRef":"/orders"');
  });

  it("ends a hold refusal with a confirmation_required code block, after the prose it keeps first", () => {
    const refusal = gate.hold(SESSION_A, DELETE_PAGE, { pageRef: "/orders" });
    expect(refusal?.content[0]?.text).to.match(
      /^builder_delete_page was not run: no one has confirmed it yet\./,
    );
    expect(codeOf(refusal?.content)).to.equal(CONFIRMATION_REQUIRED_CODE);
  });

  it("runs the same call repeated within the window, once", () => {
    gate.hold(SESSION_A, DELETE_PAGE, { pageRef: "/orders" });
    clock = REPEAT_CONFIRMATION_WINDOW_MS;
    expect(gate.hold(SESSION_A, DELETE_PAGE, { pageRef: "/orders" })).to.equal(
      undefined,
    );
    expect(
      gate.hold(SESSION_A, DELETE_PAGE, { pageRef: "/orders" })?.isError,
    ).to.equal(true);
  });

  it("takes the same arguments in another key order as the same call", () => {
    gate.hold(SESSION_A, "builder_map_resources", {
      module: "erp",
      connection: "erp",
    });
    expect(
      gate.hold(SESSION_A, "builder_map_resources", {
        connection: "erp",
        module: "erp",
      }),
    ).to.equal(undefined);
  });

  it("canonicalizes nested object keys and omitted undefined fields, while keeping array order distinct", () => {
    gate.hold(SESSION_A, "builder_map_resources", {
      nested: { z: 1, a: 2 },
      items: [{ y: 2, x: 1 }],
      extra: undefined,
    });
    expect(
      gate.hold(SESSION_A, "builder_map_resources", {
        items: [{ x: 1, y: 2 }],
        nested: { a: 2, z: 1 },
      }),
    ).to.equal(undefined);

    gate.hold(SESSION_A, "builder_map_resources", { items: [1, 2] });
    expect(
      gate.hold(SESSION_A, "builder_map_resources", { items: [2, 1] })?.isError,
    ).to.equal(true);
  });

  it("refuses again a repeat whose previewed pages changed", () => {
    gate.hold(SESSION_A, "builder_map_resources", { pagesToRemove: ["/a"] });
    expect(
      gate.hold(SESSION_A, "builder_map_resources", {
        pagesToRemove: ["/a", "/b"],
      })?.isError,
    ).to.equal(true);
  });

  it("refuses a repeat that comes after the window", () => {
    gate.hold(SESSION_A, DELETE_PAGE, { pageRef: "/orders" });
    clock = REPEAT_CONFIRMATION_WINDOW_MS + 1;
    expect(
      gate.hold(SESSION_A, DELETE_PAGE, { pageRef: "/orders" })?.isError,
    ).to.equal(true);
  });

  it("keeps the same arguments of two tools apart", () => {
    gate.hold(SESSION_A, DELETE_PAGE, { ref: "/orders" });
    expect(
      gate.hold(SESSION_A, "builder_delete_category", { ref: "/orders" })
        ?.isError,
    ).to.equal(true);
  });

  it("refuses another session's identical call, so one client's refusal never lets another run unasked", () => {
    gate.hold(SESSION_A, DELETE_PAGE, { pageRef: "/orders" });
    expect(
      gate.hold(SESSION_B, DELETE_PAGE, { pageRef: "/orders" })?.isError,
    ).to.equal(true);
  });

  it("keeps each session's hold, so both sessions confirm their own repeat", () => {
    gate.hold(SESSION_A, DELETE_PAGE, { pageRef: "/orders" });
    gate.hold(SESSION_B, DELETE_PAGE, { pageRef: "/orders" });
    expect(gate.hold(SESSION_B, DELETE_PAGE, { pageRef: "/orders" })).to.equal(
      undefined,
    );
    expect(gate.hold(SESSION_A, DELETE_PAGE, { pageRef: "/orders" })).to.equal(
      undefined,
    );
  });

  it("never runs a call that names no session, however often it repeats", () => {
    gate.hold(undefined, DELETE_PAGE, { pageRef: "/orders" });
    const repeat = gate.hold(undefined, DELETE_PAGE, { pageRef: "/orders" });
    expect(repeat?.isError).to.equal(true);
    expect(repeat?.content[0]?.text).to.include("sent no session");
    expect(codeOf(repeat?.content)).to.equal(undefined);
  });

  it("never runs a call whose session is blank, as one that names none", () => {
    gate.hold(" ", DELETE_PAGE, { pageRef: "/orders" });
    expect(
      gate.hold(" ", DELETE_PAGE, { pageRef: "/orders" })?.content[0]?.text,
    ).to.include("sent no session");
  });
});
