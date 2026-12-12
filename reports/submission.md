# Candidate release checklist

Recommended repository name is `event-ticket-booking-system`. Neither distribution route has been performed. No deployment is required.

## Finish first

1. Confirm that the first commit (6aa25e5, 12 Dec 2026 at 22:54:52 IST) followed receipt of this assessment. Confirm originality and identify any additional tools or sessions. One project-specific root and commit-only local reflog entries were observed. Git cannot independently establish receipt, originality, every past test run or absence of prior rewriting.
2. Replace the pending personal reflection in the README with your actual experience. Be prepared to explain the purchase lock, cancellation transition, money representation, UI session trade-off and how the failing tests were checked.
3. Follow the [history instructions](../prompts/README.md) after the last AI interaction. Include the separate ChatGPT history and review every export, including embedded images, for privacy. A bundle also gives its recipient the entire Git history.
4. Commit reviewed files. Use a descriptive subject and body. Include actual contributing AI tools when applicable, with two empty lines between body and first trailer. Run `git status --short` and `git ls-files prompts`. A clean status alone does not include ignored or untracked exports.

## Option A · GitHub

After approval and privacy review, sign in to GitHub as rxpriyanshu10, create an empty repository with the name above and no generated files. Keep it private for review. Check `git remote -v` first. Only if there is no existing origin, run from the repository root.

```sh
git remote add origin https://github.com/rxpriyanshu10/event-ticket-booking-system.git
git push -u origin main
```

After a final release review, change visibility to public in repository settings. Open the link signed out. Check the README, screenshots, history, test report and prompts. Submit https://github.com/rxpriyanshu10/event-ticket-booking-system only once accessible.

## Option B · Bundle

From the project root, substitute the candidate's actual full name in the filename. Keep the artifact outside the repository.

```powershell
git bundle create "../Your-Full-Name.bundle" --all
git bundle verify "../Your-Full-Name.bundle"
git bundle list-heads "../Your-Full-Name.bundle"
git rev-parse HEAD
```

Require successful verification and compare the main ref to HEAD. The PDF's upload instruction contains a placeholder. Obtain the actual upload destination from Incubyte or the assessment portal. Upload the verified file and provide the requested link. Do not publish credentials or distribute unreviewed histories.
