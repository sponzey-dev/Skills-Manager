import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, symlink, rm, readFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { codexPromptPlacements, prepareCodexPrompt } from "../../src/application/global/codex-skill-prompt.js";
import { readableInstalledManifest } from "../../src/infrastructure/filesystem/readable-installed-manifest.js";

test("mixed row copies the chosen Codex installation, including a link or a divergent copy", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "codex prompt "));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = path.join(root, "main");
  await mkdir(source);
  await writeFile(path.join(source, "SKILL.md"), "source");
  const placements = [];
  for (const [id, client, origin] of [["claude", "claude"], ["copy", "codex"], ["legacy", "codex", "compatibility"], ["link", "codex"]]) {
    const targetPath = path.join(root, id);
    const installed = path.join(targetPath, "한글 스킬");
    await mkdir(targetPath);
    if (id === "link") {
      await symlink(source, installed, "dir");
    } else {
      await mkdir(installed);
      await writeFile(path.join(installed, "SKILL.md"), id);
    }
    placements.push({ clientType: client, targetId: id, scope: "global", origin, targetPath, appliedSkill: { targetPath: installed } });
  }
  const row = { id: "managed:s", placements };
  assert.deepEqual(codexPromptPlacements(row).map(p => p.targetId), ["copy", "link"]);
  for (const p of codexPromptPlacements(row)) {
    const result = await prepareCodexPrompt({ row, selected: p, readableInstalledManifest });
    const manifest = path.join(p.appliedSkill.targetPath, "SKILL.md");
    assert.deepEqual(result, { ok: true, text: `다음 스킬을 읽고 지침에 따라 작업해줘.\n<${manifest}>` });
    assert.equal(await readFile(manifest, "utf8"), p.targetId === "copy" ? "copy" : "source");
  }
  const copy = placements[1];
  const stale = { ...copy, appliedSkill: { targetPath: path.join(copy.targetPath, "다른 스킬") } };
  assert.equal((await prepareCodexPrompt({ row, selected: stale, readableInstalledManifest })).reason, "installation-changed");
  await rm(source, { recursive: true });
  assert.equal((await prepareCodexPrompt({ row, selected: placements[3], readableInstalledManifest })).reason, "manifest-missing");
});
