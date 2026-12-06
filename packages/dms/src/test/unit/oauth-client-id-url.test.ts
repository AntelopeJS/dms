import { expect } from "chai";
import {
  CLIENT_ID_URL_RULE,
  clientIdUrlRefusal,
  isClientIdUrl,
} from "../../implementations/dms-auth/services";

describe("[unit] the client_id URL rules of a metadata document", () => {
  it("accepts an https URL with a path, a port or a query, written as a URL serializes it (fails if a valid form is refused)", () => {
    for (const clientId of [
      "https://agent.example/client.json",
      "https://agent.example/.well-known/oauth-client",
      "https://agent.example:8443/client",
      "https://agent.example/a/b/c.json",
      "https://agent.example/client?version=2",
      "https://sub.agent.example/c",
      "https://203.0.113.5/client",
      "https://[2606:4700::1111]:8443/client",
    ]) {
      expect(clientIdUrlRefusal(clientId), clientId).to.equal(undefined);
    }
  });

  it("refuses every other scheme, so http gets the rule instead of a fetch (fails if http, a script or a file URL reaches the fetch)", () => {
    for (const clientId of [
      "http://agent.example/client.json",
      "http://127.0.0.1:8080/client.json",
      "ftp://agent.example/client.json",
      "javascript:alert(1)",
      "file:///etc/passwd",
      "data:application/json,{}",
      "cursor://anysphere.cursor-mcp/oauth/callback",
    ]) {
      expect(clientIdUrlRefusal(clientId), clientId).to.equal(
        CLIENT_ID_URL_RULE,
      );
    }
  });

  it("refuses a URL with no path, a fragment or credentials (fails if the root path, an empty fragment or userinfo is accepted)", () => {
    for (const clientId of [
      "https://agent.example",
      "https://agent.example/",
      "https://agent.example/?client=1",
      "https://agent.example/client#section",
      "https://agent.example/client#",
      "https://user@agent.example/client",
      "https://user:secret@agent.example/client",
      "https://:secret@agent.example/client",
    ]) {
      expect(clientIdUrlRefusal(clientId), clientId).to.equal(
        CLIENT_ID_URL_RULE,
      );
    }
  });

  it("refuses a form a URL would normalize, because the comparison is a plain string comparison (fails if the client_id is normalized instead of refused)", () => {
    for (const clientId of [
      "https://agent.example:443/client",
      "https://AGENT.example/client",
      "HTTPS://agent.example/client",
      "https://agent.example/a/../client",
      "https://agent.example/a/./client",
      "https://agent.example/a/%2e%2e/client",
      "https://agent.example/a/%2E/client",
      "https://agent.example/a b",
      "https://agent.example/a\\b",
      "https:agent.example/client",
      "https:///client",
    ]) {
      expect(clientIdUrlRefusal(clientId), clientId).to.equal(
        CLIENT_ID_URL_RULE,
      );
    }
  });

  it("refuses a URL longer than 127 characters and accepts one of exactly 127, the longest key every database stores (fails if the cap is missing or off by one)", () => {
    const prefix = "https://agent.example/";
    expect(
      clientIdUrlRefusal(`${prefix}${"a".repeat(127 - prefix.length)}`),
    ).to.equal(undefined);
    expect(
      clientIdUrlRefusal(`${prefix}${"a".repeat(128 - prefix.length)}`),
    ).to.equal(CLIENT_ID_URL_RULE);
  });

  it("takes any string that parses as a URL for a metadata document and a UUID for a registered client (fails if the kind is decided by the https scheme alone)", () => {
    expect(isClientIdUrl("https://agent.example/client.json")).to.equal(true);
    expect(isClientIdUrl("http://agent.example/client.json")).to.equal(true);
    expect(isClientIdUrl("javascript:alert(1)")).to.equal(true);
    expect(isClientIdUrl("6f1c7a2e-5d1b-4a43-9f0e-3c1f6d0d9b11")).to.equal(
      false,
    );
    expect(isClientIdUrl("not a url")).to.equal(false);
    expect(isClientIdUrl("")).to.equal(false);
  });
});
