import { ImplementInterface } from "@antelopejs/interface-core";
import { ListModuleDeclarations } from "@antelopejs/interface-core/modules";
import { GetRuntimeInfo } from "@antelopejs/interface-core/runtime";

async function captureOutcome<T>(
  read: () => Promise<T>,
): Promise<() => Promise<T>> {
  try {
    const value = await read();
    return () => Promise.resolve(value);
  } catch (error) {
    return () => Promise.reject(error);
  }
}

/** Serves the project's `declarations` and a development runtime with `runtime` over the real one, until the function it resolves to is called. */
export async function stubCore(
  declarations: typeof ListModuleDeclarations,
  runtime: Partial<Awaited<ReturnType<typeof GetRuntimeInfo>>> = {},
): Promise<() => void> {
  const realDeclarations = await captureOutcome(ListModuleDeclarations);
  const realInfo = await GetRuntimeInfo();
  ImplementInterface(
    { ListModuleDeclarations, GetRuntimeInfo },
    {
      ListModuleDeclarations: declarations,
      GetRuntimeInfo: async () => ({ ...realInfo, dev: true, ...runtime }),
    },
  );
  return () => {
    ImplementInterface(
      { ListModuleDeclarations, GetRuntimeInfo },
      {
        ListModuleDeclarations: realDeclarations,
        GetRuntimeInfo: async () => realInfo,
      },
    );
  };
}
