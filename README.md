# Job-Hunt Workspace

An AI-assisted job-hunting workspace. Give it a job post; it researches the employer, tailors a resume and cover letter (with your approval at each step), builds ATS-safe DOCX files, and keeps an Excel tracker accurate from first look to final outcome.

It works with several AI coding tools (Claude Code, Codex, Gemini CLI, Antigravity, ChatGPT). They all share one rule file (`AGENTS.md`) and one workflow skill (`job-hunt`).

## How it works

For every job post you share:

1. **Intake**: the AI creates a job folder and a tracker row together, saves the original post verbatim, and researches the employer. Every claim in `company.md` carries a source URL and retrieval date.
2. **Analysis**: fit matrix, fit score, ATS keywords, gaps, and red flags go in `analysis.md`. Interview prep is added once an interview is scheduled.
3. **Resume draft**: shown in chat. You approve or request changes.
4. **Cover letter draft**: written only after the resume is approved. You approve it too.
5. **Build**: only after *both* approvals, the DOCX files are generated.
6. **Track**: status changes (`Applied`, `Interview`, `Offer`, ...) are logged in `job-tracker.xlsx` and the job's `notes.md`.

### Hard rules (see [AGENTS.md](AGENTS.md) for the full list)

- No DOCX is built until you approve both drafts.
- The resume is 2 pages at most; 1 page is the target. The cover letter is always 1 page.
- Nothing is invented. Documents use only facts from `profile/master-profile.md` or facts you provide.
- Only you decide the status. `Applied` is set only when you say you submitted.
- Personal data (salary, contact details, resume content) never goes into web searches.
- The tracker is edited only through `tools/tracker.mjs`.

## Requirements

- [Node.js](https://nodejs.org/) 18 or newer
- Chrome or Edge (headless, for the page-count estimate and optional PDF output)
- An AI coding tool that reads `AGENTS.md` / `CLAUDE.md` / `GEMINI.md`

## Setup

```powershell
cd tools
npm install
cd ..

# create your private profile files from the examples
Copy-Item profile/preferences.example.json profile/preferences.json

# create the tracker workbook
node tools/tracker.mjs init
```

Then:

1. Fill in `profile/preferences.json` (name, salary, notice period, target roles, and so on).
2. Put your base resume at the root as `Resume.pdf`. The AI reads it **only after you approve that in the conversation**, and uses it to build `profile/master-profile.md`, the fact base for everything it writes.

## Usage

Open the folder in your AI tool and share a job post (link or pasted text). For example:

> Here's a job post: https://example.com/jobs/123. Research it and draft my resume.

The `job-hunt` skill takes over. You can also drive the tracker directly:

```powershell
node tools/tracker.mjs new --company "Acme GmbH" --role "Senior Backend Engineer" --url "https://..." --source LinkedIn
node tools/tracker.mjs approve 7 resume          # records your approval; docgen build checks it
node tools/tracker.mjs list --active
node tools/tracker.mjs update 7 status=Applied applied_via="Company portal" next_action="Follow up" next_action_date=+7d
node tools/tracker.mjs followups --days 7
node tools/tracker.mjs check
```

Documents are generated from JSON drafts:

```powershell
node tools/docgen.mjs md    jobs/007_.../drafts/resume.json   # Markdown preview
node tools/docgen.mjs check jobs/007_.../drafts/resume.json   # page estimate, word count
node tools/docgen.mjs build jobs/007_.../drafts/resume.json jobs/007_.../Resume_Your_Name_Acme.docx
```

## Layout

```
AGENTS.md / CLAUDE.md / GEMINI.md   AI guidelines (CLAUDE.md and GEMINI.md import AGENTS.md)
profile/                            preferences + master profile (private, git-ignored)
templates/                          resume and cover-letter JSON schema examples + sample renders
tools/                              tracker.mjs, docgen.mjs, PDF helper, skill sync script
jobs/                               one folder per job (private, git-ignored)
.claude/skills/job-hunt/            workflow skill (source of truth)
.agents/  .gemini/  .agent/         generated copies of the skill for other AI tools
ai-exports/chatgpt/                 files to upload to ChatGPT / web chat
job-tracker.xlsx                    master tracker (private, git-ignored)
```

Each job folder is `jobs/NNN_YYYYMMDD-HHMM_company_role/` and holds the original post, company research with sources, analysis, drafts, and the final documents.

## Editing the workflow

Edit the skill only in `.claude/skills/job-hunt/SKILL.md`, then regenerate the copies for the other tools:

```powershell
node tools/sync-skills.mjs          # regenerate
node tools/sync-skills.mjs --check  # report copies that are out of date
```

Rule changes go in `AGENTS.md`; every tool picks them up automatically.

## Privacy

This workspace holds personal data. The `.gitignore` keeps these out of version control:

- `Resume.pdf`, `profile/preferences.json`, `profile/master-profile.md`
- `job-tracker.xlsx`
- everything inside `jobs/`
- `node_modules/`

Only the tooling, templates, and AI guidelines are committed. Keep the remote repository **private** anyway: the sample files and commit history are yours, and it's an easy habit to keep.
