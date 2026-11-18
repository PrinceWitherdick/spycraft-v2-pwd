---
description: Fix every issue found so far that is good to fix, regardless of the scope it was found in
---

Go back over the issues found earlier in this conversation (reviews, /simplify, /code-review, notes of what was
skipped) and fix every one that is good to fix, whatever its scope: bugs, findings outside the reviewed files, and
larger restructurings that pay for themselves.

- Skip only what isn't worth fixing: false positives, changes whose risk outweighs their value (say what makes them
  risky, e.g. only the in-Foundry smoke suite would catch a break), and behavior changes the rules don't call for.
  List each skip with its reason.
- Follow CLAUDE.md: rules code pure in module/rules/ with tests, localization keys literal and in languages/en.json,
  the system id only through module/system-id.js.
- Verify with `npm test`, `npm run lint` and `npm run build`, and say that `npm run smoke` still needs running where
  Foundry is installed.
- Commit and push to the working branch, then summarize what was fixed, what changed in behavior, and what was skipped.

$ARGUMENTS
