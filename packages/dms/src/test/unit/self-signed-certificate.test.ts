import { X509Certificate } from "node:crypto";
import { createServer, get } from "node:https";
import { expect } from "chai";
import { z } from "zod";
import { selfSignedCertificate } from "../helpers/self-signed-certificate";

describe("[unit] the self-signed test certificate", () => {
  it("is a valid X.509 certificate that names localhost, 127.0.0.1 and ::1 and verifies against its own key (fails if the DER encoding, the signature or the alternative names are wrong)", () => {
    const { certificate } = selfSignedCertificate();
    const parsed = new X509Certificate(certificate);
    expect(parsed.verify(parsed.publicKey)).to.equal(true);
    expect(parsed.checkHost("localhost")).to.equal("localhost");
    expect(parsed.checkIP("127.0.0.1")).to.equal("127.0.0.1");
    expect(parsed.checkIP("::1")).to.equal("::1");
    expect(parsed.checkHost("example.com")).to.equal(undefined);
    expect(new Date(parsed.validFrom).getTime()).to.be.lessThan(Date.now());
    expect(new Date(parsed.validTo).getTime()).to.be.greaterThan(Date.now());
  });

  it("serves a TLS round trip to a client that trusts it, and a client that does not trust it refuses (fails if the key does not match the certificate or the client trusts everything)", async () => {
    const { certificate, key } = selfSignedCertificate();
    const server = createServer({ cert: certificate, key }, (_, response) => {
      response.end("hello");
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const { port } = z.object({ port: z.number() }).parse(server.address());
    const fetchText = (ca?: string) =>
      new Promise<string>((resolve, reject) => {
        get(`https://localhost:${port}/`, { ca, agent: false }, (response) => {
          const chunks: Buffer[] = [];
          response.on("data", (chunk: Buffer) => chunks.push(chunk));
          response.on("end", () => resolve(Buffer.concat(chunks).toString()));
        }).on("error", reject);
      });
    try {
      expect(await fetchText(certificate)).to.equal("hello");
      let refused: unknown;
      try {
        await fetchText();
      } catch (error) {
        refused = error;
      }
      expect(refused).to.be.instanceOf(Error);
    } finally {
      server.close();
    }
  });
});
