import { createHash } from "node:crypto";
import { expect } from "chai";
import { verifiesChallenge } from "../../../mcp/oauth/pkce";
import {
  isAllowedRedirectUri,
  matchesRegisteredRedirectUri,
} from "../../../mcp/oauth/redirect-uri";
import { memberScopeOf, oauthScopeOf } from "../../../mcp/oauth/scope";

const VERIFIER = "a".repeat(43);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");

describe("[unit] mcp OAuth rules", () => {
  it("registers https, loopback http and a native app's private scheme, and nothing a browser runs (fails if any http host or a javascript: URI passes)", () => {
    expect(
      [
        "https://agent.example/callback",
        "http://localhost:3000/callback",
        "http://127.0.0.1/callback",
        "http://[::1]:8080/callback",
        "cursor://anysphere.cursor-mcp/oauth/callback",
      ].map(isAllowedRedirectUri),
    ).to.deep.equal([true, true, true, true, true]);
    expect(
      [
        "http://agent.example/callback",
        "javascript:alert(1)",
        "data:text/html,hi",
        "file:///etc/passwd",
        "https://agent.example/callback#fragment",
        "https://user:pass@agent.example/callback",
        "not a uri",
      ].map(isAllowedRedirectUri),
    ).to.deep.equal([false, false, false, false, false, false, false]);
  });

  it("lets a loopback redirect change only its port, and every other URI match exactly (fails if a path or host may differ)", () => {
    const registered = [
      "http://127.0.0.1:43123/callback",
      "https://a.example/cb",
    ];
    expect(
      matchesRegisteredRedirectUri(
        "http://127.0.0.1:5000/callback",
        registered,
      ),
    ).to.equal(true);
    expect(
      matchesRegisteredRedirectUri("http://127.0.0.1:5000/other", registered),
    ).to.equal(false);
    expect(
      matchesRegisteredRedirectUri(
        "http://localhost:43123/callback",
        registered,
      ),
    ).to.equal(false);
    expect(
      matchesRegisteredRedirectUri("https://a.example/cb/", registered),
    ).to.equal(false);
  });

  it("accepts the verifier of an S256 challenge and nothing else, the challenge itself included (fails if plain PKCE is accepted)", () => {
    expect(verifiesChallenge(VERIFIER, CHALLENGE)).to.equal(true);
    expect(verifiesChallenge("b".repeat(43), CHALLENGE)).to.equal(false);
    expect(verifiesChallenge(CHALLENGE, CHALLENGE)).to.equal(false);
  });

  it("reads write as read-write and anything else as read, and answers read-write as both scopes (fails if an unknown scope widens access)", () => {
    expect(
      ["read write", "write", "read", "offline_access admin", undefined].map(
        memberScopeOf,
      ),
    ).to.deep.equal(["read-write", "read-write", "read", "read", "read"]);
    expect(oauthScopeOf("read-write")).to.equal("read write");
  });
});
