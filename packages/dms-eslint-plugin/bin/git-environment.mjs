/** The variables a git hook exports that make git root the work tree at the working directory. */
const HOOK_REPOSITORY = new Set(["GIT_DIR", "GIT_WORK_TREE"]);

/** @returns {NodeJS.ProcessEnv} The environment that has git find the repository from the working directory, also inside a hook. */
export function gitEnvironment() {
  return Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !HOOK_REPOSITORY.has(name)),
  );
}
