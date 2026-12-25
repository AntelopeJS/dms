import {
  FileExists,
  stripStagingPrefix,
} from "@antelopejs/interface-file-storage";
import { expect } from "chai";
import {
  findUploadToken,
  nativeUploadToken,
  parseSavedDocument,
  uploadAttachment,
} from "../../helpers/attachments";
import {
  authorizedClient,
  type RegisteredUser,
  registerUser,
} from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";

const CONTENT = Buffer.from("one row's file");
const METADATA = "/api/files/metadata";
const LOCATION = "/api/native-attachments";
const PROFILE = "/settings/user/profile";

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

describe("[integration] an avatar two accounts hold", () => {
  beforeEach(resetDatabase);

  const avatarOf = async (user: RegisteredUser) => {
    const client = authorizedClient(user.accessToken);
    const layout = await client.get("/dms/pagelayout", {
      params: { slug: PROFILE },
    });
    const file = await uploadAttachment({
      client,
      content: CONTENT,
      mimetype: "image/png",
      claims: {},
      filename: "avatar.png",
      token: findUploadToken(layout.data, "profile-avatar#avatar"),
    });
    await saveAvatar(user, file.key);
    return stripStagingPrefix(file.key);
  };
  const saveAvatar = async (user: RegisteredUser, key: string) => {
    const saved = await authorizedClient(user.accessToken).post(
      `/dms/pages${PROFILE}`,
      { name: "Test", email: user.email, avatar: { key } },
    );
    expect(saved.status, JSON.stringify(saved.data)).to.equal(200);
  };
  const deleteAccountOf = async (user: RegisteredUser) => {
    const deleted = await authorizedClient(user.accessToken).post(
      `/dms/pages${PROFILE}/account-deletion`,
      { password: user.password, confirmation: user.email },
    );
    expect(deleted.status, JSON.stringify(deleted.data)).to.equal(200);
  };

  it("stays when one of them is deleted, and goes with an account that held it alone", async () => {
    await registerUser({ owner: true });
    const kept = await registerUser();
    const leaving = await registerUser();
    const alone = await avatarOf(leaving);
    await deleteAccountOf(leaving);
    expect(await FileExists(alone)).to.equal(false);

    const other = await registerUser();
    const avatar = await avatarOf(kept);
    await saveAvatar(other, avatar);
    await deleteAccountOf(other);
    expect(await FileExists(avatar)).to.equal(true);
  });
});
