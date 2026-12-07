import path from "node:path";

const DMS_ROOT = path.resolve(__dirname, "..", "..");
const TEST_DIRECTORY = path.join(DMS_ROOT, "dist", "test");
const NODE_MODULES = "node_modules";

function interfaceRoot(): string | undefined {
  try {
    return path.dirname(
      require.resolve("@antelopejs/interface-dms/package.json"),
    );
  } catch {
    return undefined;
  }
}

function within(file: string, directory: string): boolean {
  const relative = path.relative(directory, file);
  return !relative.startsWith("..") && !path.isAbsolute(relative);
}

/**
 * Whether a compiled script is the DMS's or a dependency's own code, not the
 * project's: it lives under `node_modules`, or in the build of `@antelopejs/dms`
 * or `@antelopejs/interface-dms` when a workspace links them. The tests the DMS
 * compiles for itself count as the project's.
 */
export function isFrameworkScript(scriptPath: string): boolean {
  if (scriptPath.split(path.sep).includes(NODE_MODULES)) return true;
  if (within(scriptPath, TEST_DIRECTORY)) return false;
  const roots = [path.join(DMS_ROOT, "dist"), interfaceRoot()].flatMap((root) =>
    root === undefined ? [] : [root],
  );
  return roots.some(
    (root) =>
      within(scriptPath, root) || within(scriptPath, path.join(root, "dist")),
  );
}
