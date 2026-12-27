import { platform } from "node:os";

const isPosix = platform() !== "win32";

/** `it` where the file system has POSIX permission bits and named pipes, a signal reaches npm, and SIGTERM asks a process to stop, else `it.skip`: Windows' `chmod` sets only read-only, it has no FIFO, a signal ends the cmd.exe that runs npm, and SIGTERM kills. */
export const itOnPosix = isPosix ? it : it.skip;
