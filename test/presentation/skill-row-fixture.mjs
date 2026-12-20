export function mixedInstallations() {
  function placement(clientType, kind, syncStatus) {
    const targetPath = "/" + clientType;
    return {
      targetId: "global:" + clientType, clientType, scope: "global", targetPath,
      appliedSkill: { name: "alpha", kind, syncStatus, status: "managed", targetPath: targetPath + "/alpha", sourceId: "alpha" },
    };
  }
  return {
    id: "managed:alpha", name: "alpha", kind: "managed", status: "managed",
    sourceId: "alpha", clientBadges: ["claude", "codex"],
    placements: [
      placement("claude", "managed-symlink", "In Sync"),
      placement("codex", "managed-copy", "Target Changed"),
    ],
  };
}
