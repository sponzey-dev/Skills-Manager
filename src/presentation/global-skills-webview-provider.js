import { codexPromptPlacements, prepareCodexPrompt } from "../application/global/codex-skill-prompt.js";

export function createGlobalSkillsWebviewProvider({
  loadReadModel,
  onRemoveEnrollment,
  readableInstalledManifest,
  logger,
  vscodeApi,
  extensionUri,
}) {
  let view;
  let readModel;
  let revision = 0;
  const local = !vscodeApi?.env?.remoteName;

  return {
    kind: "webview",
    async resolveWebviewView(nextView) {
      view = nextView;
      view.webview.options = { enableScripts: true };
      view.webview.onDidReceiveMessage(async (message) => {
        const copy = message?.type === "copy-codex-prompt" && local;
        if (!copy && message?.type !== "remove-global-enrollment") return;
        const row = message.revision === revision && typeof message.rowId === "string"
          ? readModel?.globalSkills?.find(item => item.id === message.rowId)
          : undefined;
        if (copy) {
          await copyPrompt(row);
        } else if (row?.sourceId) {
          const source = readModel.mainRepositorySkills?.find(item => (item.id ?? item.name) === row.sourceId);
          if (source) await onRemoveEnrollment?.({ source: {
            id: source.id ?? source.name, name: source.name, sourcePath: source.sourcePath,
          } });
        }
      });
      await refresh();
    },
    async refresh() {
      readModel = await loadReadModel();
      render();
    },
    setReadModel(nextReadModel) {
      readModel = nextReadModel;
      render();
    },
  };

  async function refresh() {
    readModel = await loadReadModel();
    render();
  }

  async function copyPrompt(row) {
    const choices = codexPromptPlacements(row);
    let selected = choices[0];
    if (choices.length > 1) {
      const item = await vscodeApi.window.showQuickPick(choices.map(placement => ({
        label: placement.appliedSkill.targetPath, placement,
      })), { placeHolder: "호출문에 사용할 Codex 설치본을 선택하세요." });
      if (!item) return;
      selected = item.placement;
    }

    let result = { ok: false, reason: "installation-changed" };
    if (selected) {
      try {
        const current = await loadReadModel();
        result = await prepareCodexPrompt({
          row: current.globalSkills?.find(item => item.id === row.id),
          selected, readableInstalledManifest,
        });
      } catch {
        result = { ok: false, reason: "installation-check-failed" };
      }
    }
    if (result.ok) {
      try {
        await vscodeApi.env.clipboard.writeText(result.text);
      } catch {
        result = { ok: false, reason: "clipboard-write-failed" };
      }
    }
    await logger?.product?.({ event: "skill.codexPrompt.copy", result: result.ok ? "copied" : result.reason });
    if (result.ok) {
      void vscodeApi.window.showInformationMessage("Codex용 호출문을 복사했습니다.");
    } else {
      void vscodeApi.window.showWarningMessage(promptFailureMessages[result.reason]);
    }
  }

  function render() {
    if (!view || !readModel) return;
    view.webview.html = globalSkillsHtml({
      readModel,
      local,
      revision: ++revision,
      iconUri: (clientType) => iconUriForClient({
        clientType,
        vscodeApi,
        extensionUri,
        webview: view.webview,
      }),
    });
  }
}

export function globalSkillsHtml({ readModel, iconUri = () => "", local = true, revision = 0 }) {
  const sources = new Map((readModel.mainRepositorySkills ?? []).map((skill) => [
    skill.id ?? skill.name,
    { id: skill.id ?? skill.name, name: skill.name, sourcePath: skill.sourcePath },
  ]));
  const rows = (readModel.globalSkills ?? []).map((row) => {
    const source = row.sourceId ? sources.get(row.sourceId) : undefined;
    const icons = (row.clientBadges ?? []).map((clientType) =>
      `<img class="client-icon" src="${escapeHtml(iconUri(clientType))}" alt="${escapeHtml(clientType)}" title="${escapeHtml(clientType)}">`,
    ).join("");
    const removal = source
      ? '<button data-action="remove-global-enrollment">Remove Global Skill Enrollment</button>'
      : "";
    const copy = local && codexPromptPlacements(row).length
      ? '<button data-action="copy-codex-prompt">Codex용 호출문 복사</button>'
      : "";
    const menu = copy || removal ? `<div class="context-menu" hidden>${copy}${removal}</div>` : "";
    return `<li class="skill-row" data-row-id="${escapeHtml(row.id)}"><span class="skill-name">${escapeHtml(row.name)}</span><span class="client-icons">${icons}</span><span class="detail">${escapeHtml(row.kind)} · ${row.placements?.length ?? 0} targets</span>${menu}</li>`;
  }).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body { color: var(--vscode-foreground); font: var(--vscode-font-weight) var(--vscode-font-size) var(--vscode-font-family); padding: 0; }
    ul { list-style: none; margin: 0; padding: 0; } .skill-row { align-items: center; display: flex; gap: 6px; min-height: 24px; padding: 0 8px 0 36px; position: relative; }
    .skill-row:hover { background: var(--vscode-list-hoverBackground); } .skill-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .client-icons { display: inline-flex; gap: 4px; } .client-icon { height: 14px; width: 14px; } .detail { color: var(--vscode-descriptionForeground); }
    .context-menu { background: var(--vscode-menu-background); border: 1px solid var(--vscode-menu-border); color: var(--vscode-menu-foreground); position: fixed; z-index: 1; padding: 3px; }
    .context-menu button { display: block; width: 100%; text-align: left; color: inherit; background: transparent; border: 0; font: inherit; padding: 4px 8px; }
    .context-menu button:hover, .context-menu button:focus { color: var(--vscode-menu-selectionForeground); background: var(--vscode-menu-selectionBackground); }
  </style></head><body><ul>${rows}</ul><script>
    const vscode = acquireVsCodeApi();
    let menu;
    function closeMenu() {
      if (menu) menu.hidden = true;
      menu = undefined;
    }
    document.addEventListener('contextmenu', event => {
      event.preventDefault();
      closeMenu();
      menu = event.target.closest('.skill-row')?.querySelector('.context-menu');
      if (!menu) return;
      menu.hidden = false;
      menu.style.left = Math.max(0, Math.min(event.clientX, innerWidth - menu.offsetWidth)) + 'px';
      menu.style.top = Math.max(0, Math.min(event.clientY, innerHeight - menu.offsetHeight)) + 'px';
      menu.querySelector('button').focus();
    });
    document.addEventListener('click', event => {
      const button = event.target.closest('button[data-action]');
      if (menu && button && menu.contains(button)) {
        vscode.postMessage({ type: button.dataset.action, rowId: button.closest('.skill-row').dataset.rowId, revision: ${revision} });
      }
      closeMenu();
    });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') closeMenu(); });
    window.addEventListener('blur', closeMenu);
  </script></body></html>`;
}

export function iconFileNameForClient(clientType) {
  const normalizedClientType = String(clientType ?? "").trim().toLowerCase();
  return KNOWN_AI_ICON_FILES[normalizedClientType] ?? "agent-generic.svg";
}

const KNOWN_AI_ICON_FILES = Object.freeze({
  codex: "agent-openai.svg",
  openai: "agent-openai.svg",
  chatgpt: "agent-openai.svg",
  gpt: "agent-openai.svg",
  claude: "agent-claude.svg",
  gemini: "agent-gemini.svg",
  "google gemini": "agent-gemini.svg",
  copilot: "agent-copilot.svg",
  "github copilot": "agent-copilot.svg",
  cursor: "agent-cursor.svg",
  perplexity: "agent-perplexity.svg",
  mistral: "agent-mistral.svg",
  "mistral ai": "agent-mistral.svg",
  deepseek: "agent-deepseek.svg",
  meta: "agent-meta-ai.svg",
  "meta ai": "agent-meta-ai.svg",
  huggingface: "agent-hugging-face.svg",
  "hugging face": "agent-hugging-face.svg",
  ollama: "agent-ollama.svg",
});

function iconUriForClient({ clientType, vscodeApi, extensionUri, webview }) {
  const fileName = iconFileNameForClient(clientType);
  const uri = vscodeApi?.Uri?.joinPath?.(extensionUri, "media", fileName);
  return uri && typeof webview?.asWebviewUri === "function" ? String(webview.asWebviewUri(uri)) : "";
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character]);
}

const promptFailureMessages = {
  "installation-changed": "선택한 Codex 설치본을 찾을 수 없습니다. 목록을 새로 고친 뒤 다시 선택하세요.",
  "installation-check-failed": "Codex 설치본을 확인할 수 없습니다. 목록을 새로 고친 뒤 다시 시도하세요.",
  "invalid-installation-path": "설치 경로를 호출문에 담을 수 없습니다. 설치 위치를 확인하세요.",
  "manifest-missing": "설치본에 SKILL.md가 없습니다. 설치 파일이나 링크 대상을 확인하세요.",
  "manifest-not-file": "설치본의 SKILL.md가 일반 파일인지 확인하세요.",
  "manifest-unreadable": "설치본의 SKILL.md를 읽을 수 없습니다. 파일 권한을 확인하세요.",
  "clipboard-write-failed": "클립보드에 쓸 수 없습니다. 다시 복사해 주세요.",
};
