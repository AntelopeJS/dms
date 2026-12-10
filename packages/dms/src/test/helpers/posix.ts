import { platform } from "node:os";

const isPosix = platform() !== "win32";

/** `it` where the file system has POSIX permission bits and named pipes, else `it.skip`: Windows' `chmod` sets only read-only, and it has no FIFO. */
export const itOnPosix = isPosix ? it : it.skip;
