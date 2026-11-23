import test from "node:test";
import assert from "node:assert/strict";

import {
  globalSkillsHtml,
  iconFileNameForClient,
} from "../../src/presentation/global-skills-webview-provider.js";

test("iconFileNameForClient maps recognized AI services and aliases to their brand assets", () => {
  assert.equal(iconFileNameForClient("codex"), "agent-openai.svg");
  assert.equal(iconFileNameForClient("GPT"), "agent-openai.svg");
  assert.equal(iconFileNameForClient("claude"), "agent-claude.svg");
  assert.equal(iconFileNameForClient("Gemini"), "agent-gemini.svg");
  assert.equal(iconFileNameForClient("GitHub Copilot"), "agent-copilot.svg");
  assert.equal(iconFileNameForClient("cursor"), "agent-cursor.svg");
  assert.equal(iconFileNameForClient("perplexity"), "agent-perplexity.svg");
  assert.equal(iconFileNameForClient("mistral"), "agent-mistral.svg");
  assert.equal(iconFileNameForClient("deepseek"), "agent-deepseek.svg");
  assert.equal(iconFileNameForClient("meta ai"), "agent-meta-ai.svg");
  assert.equal(iconFileNameForClient("huggingface"), "agent-hugging-face.svg");
  assert.equal(iconFileNameForClient("unknown-agent"), "agent-generic.svg");
});

test("globalSkillsHtml renders AI images on the right without an organization left icon", () => {
  const html = globalSkillsHtml({
    readModel: {
      mainRepositorySkills: [{ id: "alpha", name: "alpha", sourcePath: "/repo/skills/alpha" }],
      globalSkills: [{
        name: "alpha",
        kind: "managed",
        sourceId: "alpha",
        clientBadges: ["claude", "codex"],
        placements: [{}, {}],
      }],
    },
    iconUri: (clientType) => `vscode-webview-resource://${clientType}.svg`,
  });

  assert.match(html, /skill-name">alpha/);
  assert.match(html, /claude\.svg/);
  assert.match(html, /codex\.svg/);
  assert.doesNotMatch(html, /organization/);
  assert.match(html, /Remove Global Skill Enrollment/);
  assert.doesNotMatch(html, /data-source-path=/);
});

test("globalSkillsHtml aligns its skill names with native tree child rows", () => {
  const html = globalSkillsHtml({
    readModel: {
      mainRepositorySkills: [],
      globalSkills: [],
    },
  });

  assert.match(html, /\.skill-row \{[^}]*padding: 0 8px 0 36px;/);
});

test("row menu copies only the local Codex install and routes removal independently", async () => {
  const { createGlobalSkillsWebviewProvider } = await import("../../src/presentation/global-skills-webview-provider.js");
  const placement = (targetId, clientType, origin) => ({
    targetId, scope: "global", clientType, origin, appliedSkill: { targetPath: "/" + targetId + "/한 글" },
  });
  const codex = placement("standard", "codex");
  const claude = placement("other", "claude");
  const source = { id: "s", name: "skill", sourcePath: "/repo/skill" };
  const row = { id: "managed:s", name: "skill", sourceId: "s", placements: [claude, codex] };
  const model = { mainRepositorySkills: [source], globalSkills: [row] };
  const copied = [], removed = [], errors = [], successes = [];
  let receive, choose, rejectWrite = false, manifestFailure;
  const view = { webview: { onDidReceiveMessage(handler) { receive = handler; } } };
  const provider = createGlobalSkillsWebviewProvider({
    loadReadModel: async () => model,
    readableInstalledManifest: async dir => manifestFailure ?? { ok: true, path: dir + "/SKILL.md" },
    onRemoveEnrollment: async input => removed.push(input),
    vscodeApi: {
      env: { clipboard: { writeText: async text => {
        if (rejectWrite) throw Error("write failed");
        copied.push(text);
      } } },
      window: {
        showQuickPick: async items => choose && items[1],
        showWarningMessage: async msg => errors.push(msg),
        showInformationMessage: async msg => successes.push(msg),
      },
    },
  });
  await provider.resolveWebviewView(view);
  assert.match(view.webview.html, />Codex용 호출문 복사</);
  const click = type => receive({ type, rowId: row.id, revision: 1, path: "/untrusted" });
  await click("copy-codex-prompt");
  assert.deepEqual(copied, ["다음 스킬을 읽고 지침에 따라 작업해줘.\n</standard/한 글/SKILL.md>"]);
  assert.equal(removed.length, 0);
  await click("remove-global-enrollment");
  assert.deepEqual(removed, [{ source }]);
  row.placements.push(placement("second", "codex"));
  await click("copy-codex-prompt");
  assert.equal(copied.length, 1);
  choose = true;
  await click("copy-codex-prompt");
  assert.match(copied[1], /second/);
  manifestFailure = { ok: false, reason: "manifest-unreadable" };
  await click("copy-codex-prompt");
  manifestFailure = null;
  rejectWrite = true;
  await click("copy-codex-prompt");
  row.placements = [claude, placement("legacy", "codex", "compatibility")];
  await click("copy-codex-prompt");
  assert.equal(copied.length, 2);
  assert.equal(errors.length, 3);
  assert.equal(new Set(errors).size, 3);
  assert.equal(successes.length, 2);
  provider.setReadModel(model);
  assert.doesNotMatch(view.webview.html, />Codex용 호출문 복사</);
});
