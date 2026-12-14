---
applyTo: "README.md,documents/**,llms-template.md"
excludeAgent: "cloud-agent"
---

# Published docs

`README.md` and `documents/*.md` render on the typedoc docs site; `llms-template.md` becomes `llms.txt` for AI tools (keep its `{{...}}` placeholders).

- Code examples must match the current public API: flag renamed or removed exports, `cmdXxx()` names, adapter import paths (`chameleon-ultra.js/plugin/<Name>`) and the `window.ChameleonUltraJS` CDN global.
- `documents/*.md` need frontmatter with `title`, `group` and `category`.
