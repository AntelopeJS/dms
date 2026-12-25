import { stripStagingPrefix } from "@antelopejs/interface-file-storage";
import { expect } from "chai";
import {
  nativeUploadToken,
  parseSavedDocument,
  uploadAttachment,
} from "../../helpers/attachments";
import { authorizedClient, registerUser } from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";

const CONTENT = Buffer.from("one row's file");
const METADATA = "/api/files/metadata";
const LOCATION = "/api/native-attachments";

describe("[integration] a file two rows hold", () => {
  beforeEach(resetDatabase);

  it("keeps a row's file when another row that took it drops it or is deleted, under the key the row stores or its staged form, and still deletes a file one row held (fails when a file is deleted because one of the rows holding it lets it go)", async () => {
    const user = await registerUser({ owner: true });
    const client = authorizedClient(user.accessToken);
    const newRow = async (body: { files: string[] }) => {
      const saved = await client.post(`${LOCATION}/new`, {
        readerId: user.userId,
        ...body,
      });
      expect(saved.status, JSON.stringify(saved.data)).to.equal(200);
      return { id: parseSavedDocument(saved)._id };
    };
    const newFile = async () => {
      const file = await uploadAttachment({
        client,
        content: CONTENT,
        mimetype: "text/plain",
        claims: {},
        token: await nativeUploadToken(client, "files"),
      });
      return file.key;
    };
    const readable = async (key: string) => {
      const response = await client.get(METADATA, {
        params: { resourceKey: key },
      });
      return response.status;
    };
    const drop = async (params: { id: string }) => {
      const edited = await client.put(
        `${LOCATION}/edit`,
        { files: [] },
        { params },
      );
      expect(edited.status, JSON.stringify(edited.data)).to.equal(200);
    };

    for (const written of ["stored", "staged"] as const) {
      const staged = await newFile();
      const stored = stripStagingPrefix(staged);
      await newRow({ files: [staged] });
      const taken = { files: [written === "stored" ? stored : staged] };
      await drop(await newRow(taken));
      expect(await readable(stored), `${written}, dropped`).to.equal(200);
      const deleted = await client.delete(`${LOCATION}/delete`, {
        params: await newRow(taken),
      });
      expect(deleted.status, JSON.stringify(deleted.data)).to.equal(200);
      expect(await readable(stored), `${written}, deleted`).to.equal(200);
    }

    const alone = await newFile();
    const row = await newRow({ files: [alone] });
    const kept = await client.put(
      `${LOCATION}/edit`,
      { files: [stripStagingPrefix(alone)] },
      { params: row },
    );
    expect(kept.status, JSON.stringify(kept.data)).to.equal(200);
    await drop(row);
    expect(await readable(stripStagingPrefix(alone))).to.equal(404);
  });
});
