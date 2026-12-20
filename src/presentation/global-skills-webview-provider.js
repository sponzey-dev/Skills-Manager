import { skillRowSummary } from "./skill-row-summary.js";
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
    const summary = skillRowSummary(row);
    const label = [row.name, ...summary.details].join("\n");
    const badges = row.clientBadges ?? [];
    const icons = badges.map((clientType) =>
      `<img class="client-icon" src="${escapeHtml(iconUri(clientType))}" alt="${escapeHtml(clientType)}" title="${escapeHtml(clientType)}">`,
    ).join("");
    const removal = source
      ? '<button role="menuitem" data-action="remove-global-enrollment">Remove Global Skill Enrollment</button>'
      : "";
    const copy = local && codexPromptPlacements(row).length
      ? '<button role="menuitem" data-action="copy-codex-prompt">Codex용 호출문 복사</button>'
      : "";
    const menu = copy || removal ? `<div class="context-menu" role="menu" hidden>${copy}${removal}</div>` : "";
    const extra = badges.length > 2 ? `<span class="extra">+${badges.length - 2}</span>` : "";
    const attention = summary.warning ? `<span class="warning">${escapeHtml(summary.warning)}</span>` : "";
    const count = summary.count > 1 ? `<span class="count"> · ${summary.count} targets</span>` : "";
    return `<li class="skill-row" data-row-id="${escapeHtml(row.id)}" tabindex="0" ${menu ? 'aria-haspopup="menu" aria-expanded="false"' : ''} aria-label="${escapeHtml(label)}">
      <span class="skill-name">${escapeHtml(row.name)}</span>
      <span class="client-icons">${icons}${extra}</span>
      <span class="detail">${attention}<span class="mode">${escapeHtml(summary.modes)}</span>${count}</span>
      ${menu}</li>`;
  }).join("");
  const content = rows ? `<ul>${rows}</ul>` : `<div class="empty">
    No global skills to display. In Main Repository, right-click a skill and choose Apply to Global Target.
    ${readModel.diagnostics?.length ? "<p>Check Diagnostics for missing skills.</p>" : ""}
  </div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body { margin: 0; padding: 0; color: var(--vscode-foreground); font: var(--vscode-font-weight) var(--vscode-font-size) var(--vscode-font-family); }
    .empty { padding: 12px 20px; color: var(--vscode-descriptionForeground); line-height: 1.5; }
    ul { list-style: none; margin: 0; padding: 0; }
    .skill-row { display: flex; gap: 6px; align-items: center; padding: 0 8px 0 34px; min-height: 22px; white-space: nowrap; }
    .skill-row:hover { background: var(--vscode-list-hoverBackground); color: var(--vscode-list-hoverForeground); }
    .skill-row:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; background: var(--vscode-list-inactiveSelectionBackground); }
    .skill-name, .detail { overflow: hidden; text-overflow: ellipsis; }
    .skill-name { min-width: min(6em, 40%); }
    .client-icons { display: inline-flex; align-items: center; gap: 4px; flex: none; max-width: 34%; overflow: hidden; }
    .client-icon { height: 14px; width: 14px; flex: none; border-radius: 3px; }
    .extra { display: none; }
    .detail, .extra { color: var(--vscode-descriptionForeground); font-size: 0.92em; }
    .detail { flex: 0 0 auto; max-width: 48%; }
    .warning { color: var(--vscode-list-warningForeground, var(--vscode-editorWarning-foreground)); }
    .warning + .mode::before { content: " · "; color: var(--vscode-descriptionForeground); }
    @media (max-width: 440px) {
      .count, .client-icon:nth-child(n+3) { display: none; }
      .extra { display: inline; }
    }
    @media (max-width: 365px) {
      .warning + .mode { display: none; }
      .skill-row { gap: 4px; padding-right: 4px; }
      .client-icons { gap: 3px; }
    }
    .hint { position: fixed; z-index: 1; pointer-events: none; white-space: pre-line; overflow-wrap: anywhere;
      left: 8px; max-width: calc(100% - 34px); background: var(--vscode-editorHoverWidget-background);
      color: var(--vscode-editorHoverWidget-foreground); border: 1px solid var(--vscode-editorHoverWidget-border);
      padding: 5px 8px; line-height: 1.45; border-radius: 4px; box-shadow: 0 2px 8px var(--vscode-widget-shadow); }
    .context-menu { background: var(--vscode-menu-background); border: 1px solid var(--vscode-menu-border); color: var(--vscode-menu-foreground); position: fixed; z-index: 2; padding: 4px; box-sizing: border-box;
      max-width: 100%; max-height: 100%; overflow: auto; border-radius: 5px; box-shadow: 0 2px 8px var(--vscode-widget-shadow); }
    .context-menu button { display: block; width: 100%; text-align: left; color: inherit; background: transparent; border: 0; font: inherit; padding: 4px 8px; white-space: normal; overflow-wrap: anywhere; border-radius: 3px; }
    .context-menu button + button { border-top: 1px solid var(--vscode-menu-separatorBackground); margin-top: 3px; }
    .context-menu button:hover, .context-menu button:focus { color: var(--vscode-menu-selectionForeground); background: var(--vscode-menu-selectionBackground); }
  </style></head><body>${content}<div class="hint" aria-hidden="true" hidden></div><script>
    const vscode = acquireVsCodeApi();
    let menu;
    const hint = document.querySelector('.hint');
    let hintTimer;
    function hideHint() {
      clearTimeout(hintTimer);
      hint.hidden = true;
    }
    function showHint(row) {
      hideHint();
      hintTimer = setTimeout(() => {
        if (menu) return;
        hint.textContent = row.getAttribute('aria-label');
        hint.hidden = false;
        const rect = row.getBoundingClientRect();
        const top = rect.bottom + hint.offsetHeight <= innerHeight ? rect.bottom : rect.top - hint.offsetHeight;
        hint.style.top = Math.max(0, top) + 'px';
      }, 450);
    }
    for (const row of document.querySelectorAll('.skill-row')) {
      row.addEventListener('mouseenter', () => showHint(row));
      row.addEventListener('mouseleave', hideHint);
      row.addEventListener('focus', () => showHint(row));
      row.addEventListener('blur', hideHint);
    }
    window.addEventListener('scroll', hideHint);
    window.addEventListener('blur', hideHint);
    function closeMenu(restoreFocus = false) {
      hideHint();
      if (!menu) return;
      const row = menu.parentElement;
      menu.hidden = true;
      menu = undefined;
      row.setAttribute('aria-expanded', 'false');
      if (restoreFocus) {
        row.focus();
        hideHint();
      }
    }
    function openMenu(row, x, y) {
      closeMenu();
      menu = row?.querySelector('.context-menu');
      if (!menu) return;
      row.setAttribute('aria-expanded', 'true');
      menu.hidden = false;
      menu.style.left = Math.max(0, Math.min(x, innerWidth - menu.offsetWidth)) + 'px';
      menu.style.top = Math.max(0, Math.min(y, innerHeight - menu.offsetHeight)) + 'px';
      menu.querySelector('button').focus();
    }
    document.addEventListener('contextmenu', event => {
      event.preventDefault();
      openMenu(event.target.closest('.skill-row'), event.clientX, event.clientY);
    });
    document.addEventListener('click', event => {
      const button = event.target.closest('button[data-action]');
      if (menu && button && menu.contains(button)) {
        const rowId = menu.parentElement.dataset.rowId;
        closeMenu(true);
        vscode.postMessage({ type: button.dataset.action, rowId, revision: ${revision} });
      } else {
        closeMenu();
      }
    });
    document.addEventListener('keydown', event => {
      const key = event.key;
      if (key === 'Escape' || key === 'Tab') {
        if (menu && key === 'Escape') event.preventDefault();
        closeMenu(true);
        return;
      }
      const row = event.target.closest('.skill-row');
      if (!row) return;
      if (!menu && (key === 'ContextMenu' || (event.shiftKey && key === 'F10') || key === 'Enter')) {
        event.preventDefault();
        const rect = row.getBoundingClientRect();
        openMenu(row, rect.left + 34, rect.bottom);
        return;
      }
      if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return;
      event.preventDefault();
      const items = Array.from(menu ? menu.querySelectorAll('button') : document.querySelectorAll('.skill-row'));
      const index = items.indexOf(document.activeElement);
      const step = key === 'ArrowUp' ? -1 : 1;
      const next = key === 'Home' ? 0 : key === 'End' ? items.length - 1 : index + step;
      items[Math.max(0, Math.min(next, items.length - 1))].focus();
    });
    window.addEventListener('blur', () => closeMenu());
    window.addEventListener('resize', () => closeMenu());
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
