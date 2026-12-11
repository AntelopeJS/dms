import assert from "node:assert/strict";
import test from "node:test";
import { freedPortHandoffs, freedPortLines } from "./kernel-port-handoff.mjs";

await test("a fixture that listens on 0, reads the address and closes is flagged; a version that only scans for the call without the close misses it", () => {
  const fixture = `function freePort() {
  return new Promise((done) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.close(() => done(port));
    });
  });
}
`;
  assert.deepEqual(freedPortLines(fixture), [4]);
});

await test("a server that keeps listening on port 0 is not flagged; a version that flags every listen(0) fails here", () => {
  const fixture = `const server = createServer();
server.listen(0, "127.0.0.1", () => {
  url = "http://127.0.0.1:" + server.address().port;
});

function stop() {
  server.close();
}
`;
  assert.deepEqual(freedPortLines(fixture), []);
});

await test("no test process hands on a port it freed", () => {
  assert.deepEqual(freedPortHandoffs(), []);
});
