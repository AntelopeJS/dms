/** A file of the given name that reports `size` bytes, without allocating them. */
export function fileOf(name: string, size = 1): File {
  const file = new File([], name);
  Object.defineProperty(file, "size", { value: size });
  return file;
}
