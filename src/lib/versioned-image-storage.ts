import fs from "node:fs/promises";

// Callers validate ownership and keys before passing their resolved local paths.
export async function writeVersionedImage(location: {directory: string; target: string}, bytes: Uint8Array) {
  await fs.mkdir(location.directory, {recursive: true});
  await fs.writeFile(location.target, bytes, {flag: "wx"});
}

export async function readVersionedImage(target: string, mime: string) {
  try { return {bytes: new Uint8Array(await fs.readFile(/* turbopackIgnore: true */ target)), mime}; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
}
