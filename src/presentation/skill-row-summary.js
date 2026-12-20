export function clientTypeLabel(clientType) {
  const name = typeof clientType === "string" ? clientType.trim() : "";
  if (name === "codex") return "Codex";
  if (name === "claude") return "Claude";
  return name || "Custom";
}

function installationMode(kind) {
  switch (kind) {
    case "managed-copy": return "Copy";
    case "managed-symlink": return "Link";
    case "external-symlink": return "External link";
    case "external": return "External";
    case "invalid-managed-copy": return "Invalid copy";
    default: return "Unknown";
  }
}

function describeInstallation({ clientType, workspacePath, appliedSkill = {} }) {
  const mode = installationMode(appliedSkill.kind);
  const external = appliedSkill.kind === "external" || appliedSkill.kind === "external-symlink";
  const status = appliedSkill.syncStatus;
  const sync = status ? status[0] + status.slice(1).toLowerCase() : external ? "" : "Sync unknown";
  const client = clientTypeLabel(clientType);
  const workspace = workspacePath?.split("/").filter(Boolean).at(-1);
  return {
    mode, client,
    attention: sync === "In sync" || sync === "External" ? "" : sync,
    detail: [workspace, client, mode, sync !== "External" && sync].filter(Boolean).join(" · "),
  };
}

function distinct(values) {
  return [...new Set(values.filter(Boolean))].sort();
}

// Display the supplied placement states. Never infer one target's state from another.
export function skillRowSummary(row) {
  const installations = (row.placements ?? []).map(describeInstallation);
  const modes = distinct(installations.map(item => item.mode)).join(" + ");
  const warning = distinct(installations.map(item => item.attention)).join(" · ");
  const count = installations.length;
  const target = count > 1 ? count + " targets" : installations[0]?.client;
  const description = [warning, modes, target].filter(Boolean).join(" · ");
  const details = installations.map(item => item.detail);
  return { description, modes, warning, count, details };
}
