import { platform } from "node:os";

const isPosix = platform() !== "win32";

/** `it` where the file system has POSIX permission bits and named pipes, and a signal reaches npm, else `it.skip`: Windows' `chmod` sets only read-only, it has no FIFO, and a signal ends the cmd.exe that runs npm. */
export const itOnPosix = isPosix ? it : it.skip;
