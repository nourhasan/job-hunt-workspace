# Job-Hunting Workspace — AI Guideline

This folder is the user's personal job-hunting workspace. For every job post the user shares:

1. research the vacancy and the employer, and save everything to a job-specific folder;
2. draft a tailored resume, then a cover letter, and get the user's approval for each;
3. build the approved versions as DOCX;
4. keep `job-tracker.xlsx` accurate from first look to final outcome.

The step-by-step workflow is the **`job-hunt` skill** (`.claude/skills/job-hunt/SKILL.md`). Use it for any task involving a job post, resume, cover letter, or the tracker.

## Hard rules

1. **Don't read `Resume.pdf` without the user's explicit approval in the current conversation.** That covers opening it, extracting its text, and summarizing it. Never modify, rename, or move it.
2. **The approval gates are mandatory. No DOCX until the user approves both drafts.**
   1. Show the resume draft in the chat. Wait until the user explicitly approves it.
   2. Only then write and show the cover letter draft. Wait until the user explicitly approves it.
   3. Only after both approvals, build the resume and cover letter `.docx` files.
   - Record each approval with `node tools/tracker.mjs approve <#> resume|cover-letter`, and only after the user's explicit approval. `docgen build` refuses to build a job's DOCX until both drafts are approved and unchanged since. Never edit `job.json.approvals` by hand.
   - Draft sources (`drafts/*.json`) may be saved so work survives between sessions. They aren't the deliverables.
   - Any later change to the content needs a new approval before the DOCX is rebuilt. Editing a draft invalidates its approval automatically.
   - Silence, "ok I'll check later", or approval of only one document doesn't count as approval of both.
3. **The resume is at most 2 pages, and 1 page is the target.** `tools/docgen.mjs` estimates the page count and refuses to build anything over 2 pages. Aim for 1 page. Go to 2 only when the experience justifies it, and say so when you show the draft. A cover letter is always one page.
4. **Never invent facts.** Resumes and cover letters use only facts from `profile/master-profile.md`, or facts the user tells you (add those to the master profile). You may reword, reorder, emphasize, and cut. Never make up employers, titles, dates, degrees, certifications, metrics, or skills. Report gaps in `analysis.md` and ask the user about them.
   - `sample-resume-content.txt` is **fictional sample content** that shows the section structure. Never use its facts.
   - `sample-resume-template.pdf` is the **visual style reference**.
5. **Every job gets a folder and a tracker row, created together**, with `node tools/tracker.mjs new ...`. Never hand-create `jobs/` folders or pick indices by hand.
6. **The tracker is changed only through `tools/tracker.mjs`** (`new`, `sync`, `update`). If a save fails because Excel has the file open, ask the user to close it and re-run the same command.
7. **Only the user decides the status.** Set `Applied` only when the user says they submitted. Never guess dates.
8. **Keep personal data local.** Salary, notice period, contact details, and resume content never go into web searches or other external services. Researching the *employer* (company name, role, location) on the web is expected.
9. **Cite your research.** Everything in `company.md` gets a source URL and the date you retrieved it. Mark anything you inferred rather than read as *(inferred)*. If a source couldn't be fetched, say so. Don't fill the gap from memory as if it were current fact.

## Workspace layout

```
./
├─ AGENTS.md / CLAUDE.md          AI guideline (CLAUDE.md imports this file)
├─ Resume.pdf                     Base resume (user-provided, read only with approval, never edited)
├─ sample-resume-template.pdf     Visual style reference (simple EU, single column)
├─ sample-resume-content.txt      Section-structure reference (FICTIONAL content)
├─ job-tracker.xlsx               Master tracker (sheets: Applications, Status History, Lists)
├─ profile/
│  ├─ preferences.json            Name, current/expected salary, notice period, joining date, targets
│  └─ master-profile.md           Complete fact base: Resume.pdf (after approval) + user input
├─ templates/
│  ├─ resume.sample.json          Resume JSON schema example (+ sample-resume.docx/.pdf render)
│  └─ cover-letter.sample.json    Cover letter JSON schema example (+ sample render)
├─ tools/
│  ├─ tracker.mjs                 Tracker + job folder CLI
│  ├─ docgen.mjs                  JSON draft -> Markdown preview / page check / DOCX (+ optional PDF)
│  └─ render-pdf.mjs, lib/        HTML -> PDF helper (headless Chrome/Edge)
├─ jobs/
│  └─ NNN_YYYYMMDD-HHMM_company_role/
└─ .claude/skills/job-hunt/       The workflow skill
```

### Job folder (`jobs/NNN_YYYYMMDD-HHMM_company-slug_role-slug/`)

`NNN` is the tracker index (the `#` column) and the timestamp is when the folder was created. `tracker.mjs new` generates the name. Refer to jobs by index ("job 7").

| File | Created when | Purpose |
|---|---|---|
| `job.json` | intake | Structured vacancy and employer facts. Key fields are pushed to the tracker with `sync`, and `update` writes changes to them back here. Also holds `approvals` (timestamps and draft fingerprints, written only by `tracker.mjs approve` and `docgen build`). |
| `job-post.md` | intake | The original post, **verbatim**, with the source URL and capture time |
| `company.md` | intake | Employer research: overview, products, size, locations, funding, leadership, tech stack, culture and reviews, recent news, salary benchmarks, other openings, all with sources |
| `sources/NN_<slug>.md` | intake | One file per fetched page: URL, date, and the extracted content. The raw evidence behind `company.md`. |
| `analysis.md` | intake | Fit matrix, fit score, ATS keywords, gaps, red flags, questions for the user, interview prep |
| `drafts/resume.json` | gate 1 | Resume draft (the source for the DOCX), shown to the user as Markdown |
| `drafts/cover-letter.json` | gate 2 | Cover letter draft |
| `Resume_<Name>_<Company>.docx` | after both approvals | The resume to send |
| `CoverLetter_<Name>_<Company>.docx` | after both approvals | The cover letter to send |
| `cover-letter.md` | after both approvals | Plain-text copy for pasting into application forms |
| `*.pdf` | only if the user asks | PDF copies (`docgen build ... --pdf`) |
| `answers.md` | optional | Answers to application-form questions |
| `notes.md` | intake, then ongoing | Timeline (auto-appended by `update`), contacts, interview notes, feedback |

`<Name>` is `candidate_name` from `profile/preferences.json`, with spaces replaced by `_`. `<Company>` is the company name in CamelCase, for example `Resume_John_Wick_AcmeGmbH.docx`.

## Resume & cover letter format (simple EU style)

The renderer in `tools/docgen.mjs` builds both documents from one JSON draft. The schema is in `templates/*.sample.json`.

- **Page:** A4, single column, Calibri, no photo, icons, tables, or graphics. ATS-safe real text.
- **Header:** name, the candidate's current or most recent designation (not the target role; tailoring goes in the summary), and one contact line (email, phone in international format, city and country, LinkedIn, GitHub or portfolio). Add date of birth, nationality, or a photo only if the user asks or the target country clearly expects it. Ask the user.
- **Resume sections, in this order unless the role suggests otherwise:** Summary · Work Experience · Achievements/Key Projects · Skills · Personal Skills · Education · Certification · Languages · References. Drop any section that doesn't help for this job. "References available on request" is fine when space is tight.
- **Experience:** reverse-chronological. Show each role as Title, then Company | MM/YYYY – MM/YYYY | City, Country. Use 3–5 action-verb bullets for recent roles and fewer for older ones. Quantify results wherever the master profile has numbers.
- **Languages:** use CEFR levels (A1–C2) or descriptive levels, consistently.
- **Cover letter:** same header as the resume, then date ("28 November 2026"), recipient block, a bold subject line ("Application for <Role> (Ref. <id>)"), salutation, 4–6 short paragraphs (250–400 words; the structure is in the skill), and "Best regards,". One page. Specific to the company: cite real details from `company.md` and `job-post.md`. No generic filler.
- Match the post's language and its US or UK spelling.

## Tracker (`job-tracker.xlsx`)

The **Applications** sheet has one row per job. Columns, in order, with the key you pass to `update`:

| Column | Key | | Column | Key |
|---|---|---|---|---|
| # | index *(auto)* | | Company Website | company_website |
| Created | created *(auto)* | | Industry | industry |
| Company | company | | Applied Via | applied_via |
| Job Title | role | | Resume Sent | resume_file |
| Status | status | | Cover Letter Sent | cover_letter_file |
| Fit /10 | fit_score | | Feedback? | feedback |
| Applied On | applied_on | | Feedback Date | feedback_date |
| Offered Salary | offered_salary | | Feedback Summary | feedback_summary |
| Expected Salary | expected_salary | | Next Action | next_action |
| Current Salary | current_salary | | Next Action Date | next_action_date |
| Experience Req. | experience_required | | Notice Period | notice_period |
| Seniority | seniority | | Expected Joining | expected_joining |
| Key Skills Required | key_skills | | Source | source |
| Education Req. | education_required | | Contact | contact |
| Location | location | | Job Folder | job_dir *(auto)* |
| Work Mode | work_mode | | Notes / Remarks | remarks |
| Job Type | job_type | | Last Updated | last_updated *(auto)* |
| Deadline | deadline | | | |
| Job Post Link | job_url | | | |

- **Vacancy facts** (title, offered salary, experience, skills, seniority, education, location, work mode, deadline, link, website, industry, fit score) live in `job.json`. Push them to the tracker with `tracker.mjs sync <#>`. Write the offered salary exactly as the post states it, with currency and period (for example `EUR 60,000–70,000/year`). Write `Not disclosed` if the post doesn't state one.
- **Status values:** `Draft` (research and drafts in progress) → `Ready` (approved DOCX built) → `Applied` → `Screening` → `Assessment` → `Interview` → `Offer` → `Accepted`, plus the endings `Rejected`, `Withdrawn`, `Declined`, `No Response`, and `On Hold`. Every status change is logged to the **Status History** sheet and the job's `notes.md`.
- **Automatic side effects:** `status=Applied` fills `applied_on` with today if it's empty. Setting `feedback_summary` sets `feedback=Yes` and fills `feedback_date`.
- New rows copy the salary, notice period, and joining defaults from `profile/preferences.json`.

## Multi-AI-tool setup

This workspace works with several AI coding tools. They all share this `AGENTS.md` and the same `job-hunt` skill.

| Tool | Reads | Skill / workflow location |
|---|---|---|
| Claude Code | `CLAUDE.md` (imports this file) | `.claude/skills/job-hunt/SKILL.md` ← **source of truth** |
| Codex (CLI / IDE / app) | `AGENTS.md` | `.agents/skills/job-hunt/SKILL.md` |
| Gemini CLI | `GEMINI.md` (imports this file) | `.gemini/skills/job-hunt/SKILL.md` |
| Antigravity | `.agent/rules/job-hunt.md` → this file | `.agent/skills/job-hunt/SKILL.md`, `/job-hunt` workflow in `.agent/workflows/job-hunt.md` |
| ChatGPT / web chat | uploaded files | `ai-exports/chatgpt/` (see `INSTRUCTIONS.md`; you run the commands locally) |

- **Edit the skill only in `.claude/skills/job-hunt/SKILL.md`.** Then run `node tools/sync-skills.mjs` to regenerate every copy. `--check` reports any copy that's out of date.
- When you change a rule in this file, every tool picks it up automatically. Don't duplicate rules into the per-tool files.
- Any tool may work on the same jobs, tracker, and drafts. Read the job's `notes.md` first, and run `docgen check` on its drafts to see their approval state and where the previous session stopped.

## Tool cheat-sheet (run from the workspace root)

```powershell
# tracker
node tools/tracker.mjs new --company "Acme GmbH" --role "Senior Backend Engineer" --url "https://..." --source LinkedIn
node tools/tracker.mjs sync 7                      # job.json -> tracker row
node tools/tracker.mjs update 7 status=Applied applied_via="Company portal" next_action="Follow up" next_action_date=+7d --note "..."
node tools/tracker.mjs update 7 remarks="Recruiter asked for portfolio" --append
node tools/tracker.mjs approve 7 resume            # only after the user explicitly approved it; then later: approve 7 cover-letter
node tools/tracker.mjs list [--active] [--status Interview] | show 7 | followups [--days 7] | check

# documents
node tools/docgen.mjs md    jobs/007_.../drafts/resume.json         # Markdown to show the user
node tools/docgen.mjs check jobs/007_.../drafts/resume.json         # page estimate, word count, placeholders, approval state
node tools/docgen.mjs build jobs/007_.../drafts/resume.json jobs/007_.../Resume_John_Wick_AcmeGmbH.docx [--pdf]
```

Dates accept `YYYY-MM-DD`, `today`, `tomorrow`, `+7d`, or free text. If `tools/node_modules` is missing, run `npm install` in `tools/`. The page count comes from a Chrome preview that uses the same sizes as the DOCX, so it's a close estimate. If the estimate is borderline, trim the content instead of hoping it fits.
