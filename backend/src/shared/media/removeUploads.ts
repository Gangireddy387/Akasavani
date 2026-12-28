import fs from "fs/promises";
import { deleteFromObjectStorage } from "./objectStorage.js";
import { relatedUploadNames, uploadFilePath } from "./paths.js";

/** Delete uploads with their variants (data-saver copy, pending video source) everywhere. */
export async function removeUploads(names: string[]) {
  const all = [...new Set(names.flatMap(relatedUploadNames))];
  await Promise.all(
    all.map((name) => fs.rm(uploadFilePath(name), { force: true }).catch(() => undefined)),
  );
  await deleteFromObjectStorage(all);
}
