---
paths:
  - ".github/**/*"
---

# .github: workflows and Copilot review instructions

## Workflows

`ci.yml` publishes to npm and deploys docs on `master`; `release.yml` runs on `v*.*` tags or `workflow_dispatch`. Both use secrets.

- Write scopes go on the job that needs them, not the workflow level.
- Never interpolate untrusted context (`github.*`, `inputs.*`, `toJSON(...)`) into `run:`; pass via `env:`.
- Keep publish/deploy steps guarded to `master`, tags or `workflow_dispatch`; no `pull_request_target`/`workflow_run` that checks out or runs PR code.

## Copilot review instructions

`copilot-instructions.md` (all files) + `instructions/*.instructions.md` (`applyTo` globs). Decisions: `.claude/plan/copilot-review/`.

- Review checklists only: what to flag and what to skip. No dev how-tos, no links (Copilot won't follow them).
- Keep each file short; don't add rules lint/CI already enforce, comment-format rules or vague directives (Copilot ignores them).
- Path files carry `excludeAgent: "cloud-agent"`.
- Read from the PR head branch, so a PR can test its own instruction changes.
