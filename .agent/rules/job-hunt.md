---
trigger: always_on
---

This workspace is the user's job-hunting workspace. Always follow `AGENTS.md` in the workspace root. It holds the hard rules (no reading `Resume.pdf` without approval, no invented facts, no DOCX before both drafts are approved, tracker changes only via `tools/tracker.mjs`), the folder layout, the tracker columns, and the document format.

For any job-post, resume, cover-letter, or tracker task, run the `/job-hunt` workflow (`.agent/workflows/job-hunt.md`) or use the `job-hunt` skill (`.agent/skills/job-hunt/SKILL.md`).
