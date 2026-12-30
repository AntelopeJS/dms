/** Runs asynchronous work with bounded concurrency. */
export async function runInBatches<T>(
  items: T[],
  batchSize: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let nextIndex = 0;
  const runWorker = async (): Promise<void> => {
    while (nextIndex < items.length) {
      const item = items[nextIndex++];
      await worker(item);
    }
  };
  const workerCount = Math.min(batchSize, items.length);
  await Promise.all(Array.from({ length: workerCount }, runWorker));
}
