import { constants } from "node:fs";
import { access, lstat } from "node:fs/promises";
import path from "node:path";

export async function readableInstalledManifest(directory) {
  if (!path.isAbsolute(directory) || /[\r\n]/.test(directory)) {
    return { ok: false, reason: "invalid-installation-path" };
  }
  const manifestPath = path.join(directory, "SKILL.md");
  try {
    if (!(await lstat(manifestPath)).isFile()) {
      return { ok: false, reason: "manifest-not-file" };
    }
    await access(manifestPath, constants.R_OK);
    return { ok: true, path: manifestPath };
  } catch (error) {
    const missing = ["ENOENT", "ENOTDIR"].includes(error.code);
    return { ok: false, reason: missing ? "manifest-missing" : "manifest-unreadable" };
  }
}
