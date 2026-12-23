import { expect } from "chai";
import {
  auditRedaction,
  type AuditValues,
  ERASED_AUDIT_ACTOR_ID,
  type ErasedName,
} from "../../../db";

const MEMBER = "member-1";
const OTHER = "member-2";
const EMAIL = "jo@acme.test";
const ERASED = ERASED_AUDIT_ACTOR_ID;

function redacted(
  event: Partial<AuditValues> & { actorId?: string },
  names: ErasedName[] = [{ value: "Sam", shared: false }],
): Partial<AuditValues> {
  const redact = auditRedaction({ userId: MEMBER, emails: [EMAIL], names });
  return redact({ recordId: "record-1", actorId: OTHER, ...event }).set;
}

describe("[unit] audit events — what names a deleted member in their values", () => {
  it("replaces their id and address wherever they are, and no longer address that holds it", () => {
    expect(
      redacted({
        before: {
          owner: MEMBER,
          note: `write to JO@ACME.TEST, not to bojo@acme.test or jo@acme.test.au.`,
          [MEMBER]: ["a", { by: OTHER }],
        },
        page: { title: "Contacts", path: `/members/${MEMBER}` },
      }),
    ).to.deep.equal({
      before: {
        owner: ERASED,
        note: `write to ${ERASED}, not to bojo@acme.test or jo@acme.test.au.`,
        [ERASED]: ["a", { by: OTHER }],
      },
      page: { title: "Contacts", path: `/members/${ERASED}` },
    });
  });

  it("replaces a one-word name only in an event the member made or one about them (fails when a whole value elsewhere is replaced)", () => {
    const before = {
      assignee: "sam",
      note: "Ask Sam's team",
      other: "Samantha and sam@other.test",
    };
    expect(redacted({ before })).to.deep.equal({});
    const erased = {
      ...before,
      assignee: ERASED,
      note: `Ask ${ERASED}'s team`,
    };
    expect(redacted({ before, actorId: MEMBER })).to.deep.equal({
      before: erased,
    });
    expect(redacted({ before: { ...before, by: MEMBER } })).to.deep.equal({
      before: { ...erased, by: ERASED },
    });
  });

  it("replaces a full name inside any text, and renames no field for a one-word name", () => {
    expect(
      redacted({ actorId: MEMBER, after: { Owner: "Ask Jo Park." } }, [
        { value: "Jo Park", shared: false },
        { value: "Owner", shared: false },
      ]),
    ).to.deep.equal({ after: { Owner: `Ask ${ERASED}.` } });
  });

  it("leaves a name another account has, but in an event about the member", () => {
    const names = [{ value: "Jo Park", shared: true }];
    const before = { assignee: "Jo Park" };
    expect(redacted({ before }, names)).to.deep.equal({});
    expect(redacted({ before, actorId: MEMBER }, names)).to.deep.equal({});
    expect(
      redacted({ before: { ...before, assigneeId: MEMBER } }, names),
    ).to.deep.equal({ before: { assignee: ERASED, assigneeId: ERASED } });
  });

  it("replaces the id and the whole name of the member's own record", () => {
    expect(
      redacted({ recordId: MEMBER, recordLabel: { en: "The boss" } }),
    ).to.deep.equal({ recordId: ERASED, recordLabel: ERASED });
  });
});
