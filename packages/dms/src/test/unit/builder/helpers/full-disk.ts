import fs from "node:fs";
import path from "node:path";

/** Runs `body` on a disk that fills up half way through each write of a file named after `name`. */
export async function onFullDisk(
  name: string,
  body: () => Promise<void> | void,
): Promise<void> {
  const { writeFileSync } = fs;
  Object.assign(fs, {
    writeFileSync: (
      file: fs.PathOrFileDescriptor,
      data: string | NodeJS.ArrayBufferView,
      options?: fs.WriteFileOptions,
    ) => {
      writeFileSync(file, data, options);
      const written = String(file);
      if (path.basename(written).includes(name)) {
        fs.truncateSync(written, Math.floor(fs.statSync(written).size / 2));
        throw new Error("ENOSPC: no space left on device, write");
      }
    },
  });
  try {
    await body();
  } finally {
    Object.assign(fs, { writeFileSync });
  }
}
