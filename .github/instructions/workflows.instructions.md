---
applyTo: ".github/workflows/**"
excludeAgent: "cloud-agent"
---

# GitHub Actions workflows

`ci.yml` tests, builds, deploys the docs site and publishes to npm on `master`; `release.yml` creates GitHub releases from `v*.*` tags or a manual `workflow_dispatch`. Both handle secrets.

- Permissions: set write scopes (`contents: write`, `id-token: write`, `pages: write`, …) on the job that needs them; flag write scopes that no step uses or that other jobs inherit from the workflow level.
- Script injection: flag any `${{ }}` expression with untrusted or serialized context (`github.*`, `inputs.*`, `toJSON(...)`) interpolated directly into `run:`. Prefer passing them through `env:` and quoting the variable.

```yaml
# Avoid
run: echo "${{ inputs.tag }}"
# Prefer
env:
  TAG: ${{ inputs.tag }}
run: echo "$TAG"
```

- Flag `pull_request_target` or `workflow_run` that checks out or runs code from the PR.
- Secrets must not be echoed, written to files that get uploaded as artifacts, or exposed to `pull_request` jobs from forks.
- Publish/deploy steps run only on `master` pushes, tags or a manual `workflow_dispatch`, never on `pull_request`.
