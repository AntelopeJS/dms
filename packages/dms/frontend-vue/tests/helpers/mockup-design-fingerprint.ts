/** The fingerprint the fake answers for a design at `version`: each write gives another. */
export function fakeFingerprint(version: number): string {
  return `fingerprint-${version}`;
}

/** What the frames draw of the design a fresh fake holds, with no change being made. */
export const FIRST_DESIGN = {
  fingerprint: fakeFingerprint(1),
  variables: {},
};
