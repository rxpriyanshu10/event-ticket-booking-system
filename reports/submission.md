# Candidate release checklist

Recommended repository name is `event-ticket-booking-system`. Neither distribution route has been performed. No deployment is required.

## Finish first

1. Confirm that the first commit (6aa25e5, 12 Dec 2026 at 22:54:52 IST) followed receipt of this assessment. Confirm originality and identify any additional tools or sessions. One project-specific root and commit-only local reflog entries were observed. Git cannot independently establish receipt, originality, every past test run or absence of prior rewriting.
2. Review [My AI Usage](../README.md#my-ai-usage) before the interview. Be prepared to explain the purchase lock, cancellation transition, money representation, UI session trade-off and how the failing tests were checked.
3. The candidate chose to exclude the separate ChatGPT conversation. Its role is disclosed in [My AI Usage](../README.md#my-ai-usage). The assessment's all-session history requirement remains unmet. Confirm whether Incubyte accepts this exception before submitting.
4. Close the active Codex session and use a separate PowerShell terminal in the original repository. [Inventory and verification scope](../prompts/README.md).

### Synchronize and inspect

```powershell
node prompts/sync.mjs --sync
if ($LASTEXITCODE) { throw "Sync failed" }
node prompts/sync.mjs --check
if ($LASTEXITCODE) { throw "Snapshot verification failed" }
git status --short --untracked-files=all
git diff -- README.md prompts/README.md reports/requirements.md reports/submission.md
git diff --stat -- prompts
```

Review any new records locally before staging. Check credentials, personal information, paths, embedded images and permissions to share assessment material. Opaque records cannot be fully inspected by pattern matching. A public push also distributes earlier commits. Stop if sensitive content is found in history. Do not assume removing it in a new commit removes it from earlier commits.

### Commit the reviewed documentation and native history

The command below assumes the four documentation files and the verified Codex snapshots are the only changes. Confirm any new rollout appears in the checker output and inventory. Stop on unexpected files or previously staged changes.

```powershell
git diff --cached --quiet
if ($LASTEXITCODE) { throw "Inspect existing staged changes first" }
git add -- README.md reports/requirements.md reports/submission.md prompts/README.md "prompts/rollout-*.jsonl"
if ($LASTEXITCODE) { throw "Staging failed" }
git diff --cached --stat
git diff --cached --check
if ($LASTEXITCODE) { throw "Inspect staged diff" }
```

After reviewing the staged file list, run the following. The trailer credits Codex for preparing the documentation and history synchronization.

```powershell
@'
docs: record the candidate reflection and synchronize native Codex history

Document the Codex-only archive and the exclusion of the separate ChatGPT conversation.


Co-authored-by: OpenAI Codex <AI@users.noreply.github.com>
'@ | git commit --cleanup=verbatim -F -
if ($LASTEXITCODE) { throw "Commit failed" }
node prompts/sync.mjs --check
if ($LASTEXITCODE) { throw "History changed. Synchronize and review again." }
git ls-files prompts
git log -1 --format=%B
git fsck --full --strict
if ($LASTEXITCODE) { throw "Integrity check failed" }
git status --short --branch
if (git status --porcelain) { throw "Review remaining changes" }
```

## Option A · GitHub

After approval and privacy review, sign in to GitHub as rxpriyanshu10, create an empty repository with the name above and no generated files. Keep it private for review. Check `git remote -v` first. Only if there is no existing origin, run from the repository root.

```powershell
if (git remote) { throw "Inspect existing remotes before continuing" }
if ((git branch --show-current) -ne 'main') { throw "Expected main" }
git remote add origin https://github.com/rxpriyanshu10/event-ticket-booking-system.git
if ($LASTEXITCODE) { throw "Remote setup failed" }
git push -u origin main
if ($LASTEXITCODE) { throw "Push failed" }
git rev-parse HEAD
git ls-remote origin refs/heads/main
```

Confirm both hashes match. Only after explicit public release approval, go to Settings → General → Danger Zone → Change repository visibility and select Public. Open the link signed out. Check the README, screenshots, history, test report and prompts. Submit https://github.com/rxpriyanshu10/event-ticket-booking-system only once accessible.

## Option B · Bundle

From the project root, substitute the candidate's actual full name in the filename. Keep the artifact outside the repository.

```powershell
git bundle create "../Your-Full-Name.bundle" --all
git bundle verify "../Your-Full-Name.bundle"
git bundle list-heads "../Your-Full-Name.bundle"
git rev-parse HEAD
```

Require successful verification and compare the main ref to HEAD. The PDF's upload instruction contains a placeholder. Obtain the actual upload destination from Incubyte or the assessment portal. Upload the verified file and provide the requested link. Do not publish credentials or distribute unreviewed histories.
