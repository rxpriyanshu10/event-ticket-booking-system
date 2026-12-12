# Assessment conversation inventory

The source directory is the original machine's native Codex sessions folder. These are privacy-redacted JSONL snapshots of one interactive assessment thread and its associated automatic command review logs. They do not represent four independently directed development conversations. The native sources remain in place. The tool leaves the original record order, fields, timestamps, formatting and line endings intact apart from privacy substitutions.

| Original file | Origin | Status at QA |
|---|---|---|
| rollout-2026-12-12T22-12-59-01a26b22-e76d-7bf2-80a5-83da8e876524.jsonl | Codex main assessment | Snapshot, **active** |
| rollout-2026-12-12T22-52-46-01a26b47-552a-7903-8170-f193705c3b5b.jsonl | Linked automatic review | Snapshot |
| rollout-2026-12-13T00-54-00-01a26bb6-5259-7310-88fc-ed09a43a0d25.jsonl | Linked automatic review | Snapshot |
| rollout-2026-12-13T01-29-36-01a26bd6-ea54-7452-b6e1-06c01910728c.jsonl | Linked automatic review | Snapshot, may grow |
| ChatGPT planning and review | Separate tool | **Missing. Candidate must supply the complete original export or a permitted public conversation link.** |

## Final synchronization

1. Finish all AI work, including review of the personal reflection. Close the Codex session so the final response and any linked reviews finish logging. Run the following from the repository root in a **separate PowerShell terminal** on the original machine. A check during an active session covers only the captured prefix.
2. Save the original ChatGPT conversation export here or record its public share URL in this file. Include every assessment chat. Never include an entire account export with unrelated chats. Review links signed out.
3. Run the two commands below. The script filters by workspace and session lineage. It stops on a different thread in the same workspace, a divergent copy or an incomplete record. If more assessment sessions exist in other workspaces or tools, inspect and include those separately. Do not add unrelated sessions. An error is a review request, not permission to discard records.

```powershell
node prompts/sync.mjs --sync
if ($LASTEXITCODE) { throw "Sync failed" }
node prompts/sync.mjs --check
if ($LASTEXITCODE) { throw "Incomplete history" }
git status --short -- prompts
```

4. Check the printed record counts and SHA-256 hashes. Check mode compares every snapshot byte against the same privacy substitutions applied to the source, verifies JSON lines and detects growth during checking. It does not validate ChatGPT links. Inspect embedded images, command output and personal details manually before release. The scan covers local account identifiers, email addresses, local path prefixes and configured credentials. It cannot guarantee recognition of every private value. Only credentials, personal information and local file paths may be redacted. Never trim, summarize or convert native content.
5. Update this inventory for any additional files or links and mark completion only after checking. Stage only reviewed files and use the required AI trailers where applicable. Run `git ls-files prompts` and `git status --short` after committing. Rerun check mode after the last commit. If any AI session is reopened, repeat synchronization and verification before sharing.

The assessment does not require sharing Codex authentication or global configuration files. Never copy those files. See the [release checklist](../reports/submission.md).
