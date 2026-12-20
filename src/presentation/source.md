# Presentation source index

Presentation maps application read models and closed use-case results to VSCode commands, tree items, and notifications. It does not decide domain policy or access the filesystem.

| Path | Responsibility | Boundary / Side effects |
| --- | --- | --- |
| `command-input-collector.js` | Collect explicit command DTOs and target-specific placement selections. | Calls VSCode window adapters and reads application DTOs. |
| `command-result-renderer.js` | Render closed operation results. | Calls VSCode notification adapter; shows classified source-save failures without raw paths or filesystem errors. |
| `skill-row-summary.js` | Format installation modes, sync states and per-client details for tree and webview rows. | Read only the supplied placements. |
| `tree-view-model.js` | Map aggregate skill rows to flat tree DTOs; Main Repository, Global Skills, and Project Skills skill rows intentionally have no left icon, while managed Global rows carry their source payload for enrollment removal. | Pure presentation mapping. |
| `tree-data-provider.js` | Supply tree DTOs without adding left icons to skill rows. | Calls injected VSCode icon/event adapters. |
| `global-skills-webview-provider.js` | Render aligned skill names, AI icons and installation details. Support mouse and keyboard access to prompt copying and enrollment removal. | Calls injected VSCode webview/URI adapters and command callback. |
| `diagnostic-action-router.js` | Resolve explicitly allowed diagnostic remediation actions to commands. | Requires confirmation before routing managed placement name synchronization. |
| `index.js` | Export presentation boundary APIs. | Public presentation module boundary. |
