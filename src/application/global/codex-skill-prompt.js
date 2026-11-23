// The webview and the use case use the same placement eligibility policy.
export function codexPromptPlacements(row) {
  return (row?.placements ?? []).filter((placement) =>
    placement.scope === "global" && placement.clientType === "codex" &&
    placement.origin !== "compatibility" && placement.appliedSkill?.targetPath,
  );
}

export async function prepareCodexPrompt({ row, selected, readableInstalledManifest }) {
  const current = codexPromptPlacements(row).find((placement) =>
    placement.targetId === selected.targetId &&
    placement.appliedSkill.targetPath === selected.appliedSkill.targetPath,
  );
  if (!current) return { ok: false, reason: "installation-changed" };

  const manifest = await readableInstalledManifest(current.appliedSkill.targetPath);
  if (!manifest.ok) return manifest;
  return { ok: true, text: `다음 스킬을 읽고 지침에 따라 작업해줘.\n<${manifest.path}>` };
}
