# Assessment conversation inventory

The source directory is the original machine's native Codex sessions folder. These are privacy-redacted JSONL snapshots of one interactive assessment thread and its associated automatic command review logs. They do not represent four independently directed development conversations. The native sources remain in place. The tool leaves the original record order, fields, timestamps, formatting and line endings intact apart from privacy substitutions.

| Original file | Origin | Status at QA |
|---|---|---|
| rollout-2026-12-12T22-12-59-01a26b22-e76d-7bf2-80a5-83da8e876524.jsonl | Codex main assessment | Snapshot, **active** |
| rollout-2026-12-12T22-52-46-01a26b47-552a-7903-8170-f193705c3b5b.jsonl | Linked automatic review | Snapshot |
| rollout-2026-12-13T00-54-00-01a26bb6-5259-7310-88fc-ed09a43a0d25.jsonl | Linked automatic review | Snapshot |
| rollout-2026-12-13T01-29-36-01a26bd6-ea54-7452-b6e1-06c01910728c.jsonl | Linked automatic review | Snapshot, may grow |
| ChatGPT planning and review | Separate tool | Excluded by the candidate. No export or share link is included. |

ChatGPT's contribution is disclosed in [My AI Usage](../README.md#my-ai-usage). The assessment asks for every AI session. This Codex-only archive does **not** satisfy that requirement, even after final synchronization.

## Final synchronization

1. Finish all AI work, including review of the personal reflection. Close the Codex session so the final response and any linked reviews finish logging. Run the following from the repository root in a **separate PowerShell terminal** on the original machine. A check during an active session covers only the captured prefix.
2. Run the two commands below. The script filters by workspace and session lineage. It stops on a different thread in the same workspace, a divergent copy or an incomplete record. If more Codex assessment sessions exist in other workspaces, inspect and include those separately. Do not add unrelated sessions. An error is a review request, not permission to discard records.

```powershell
node prompts/sync.mjs --sync
if ($LASTEXITCODE) { throw "Sync failed" }
node prompts/sync.mjs --check
if ($LASTEXITCODE) { throw "Incomplete history" }
git status --short -- prompts
```

3. Check the printed record counts and SHA-256 hashes. Check mode compares every snapshot byte against the same privacy substitutions applied to the source, verifies JSON lines and detects growth during checking. The check covers Codex records only. Inspect embedded images, command output and personal details manually before release. The scan covers local account identifiers, email addresses, local path prefixes and configured credentials. It cannot guarantee recognition of every private value. Only credentials, personal information and local file paths may be redacted. Never trim, summarize or convert native content.
4. Update the table if new Codex files appear. Follow the [release checklist](../reports/submission.md) to commit only the reviewed files and repeat the check. Opening another AI session requires a fresh sync. The archive includes embedded images and opaque encrypted payloads. A successful comparison verifies file correspondence, not that every item is safe to publish.

The assessment does not require sharing Codex authentication or global configuration files. Never copy those files. See the [release checklist](../reports/submission.md).
