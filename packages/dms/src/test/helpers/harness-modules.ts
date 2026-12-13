/**
 * The provider modules the test harness installs from npm, by name, at the version it pins. Core
 * installs each into `.antelope/cache/@antelopejs/<name>@<version>`, where the replica tests take
 * them from.
 */
export const HARNESS_MODULES = {
  mongodb: "1.9.1",
  "auth-jwt": "1.2.1-next.139.g612076e",
  "file-storage-local": "0.2.5-next.155.g543f0cb",
  nodemailer: "0.0.17",
} as const;

/** The MongoDB server the harness runs its in-memory replica sets on. */
export const MONGO_BINARY_VERSION = "8.0.8";

/**
 * The dashboard origin the harness hands the module. Nothing can answer it: fetch refuses port 1
 * before it connects, so a render request fails whatever runs on the machine, such as a developer's
 * own dashboard on the default port.
 */
export const UNREACHABLE_CLIENT_BASE_URL = "http://127.0.0.1:1";
