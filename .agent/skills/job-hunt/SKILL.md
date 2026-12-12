---
name: job-hunt
description: Job-hunting workflow for this workspace. Use when the user shares a job post (link or pasted text), asks to research an employer, wants a tailored resume or cover letter (draft, approve, then DOCX), reports applying, an interview, feedback, rejection, or offer, asks what to follow up on, or wants job-tracker.xlsx updated or summarized.
---

<!-- GENERATED from .claude/skills/job-hunt/SKILL.md by tools/sync-skills.mjs. Do not edit here: edit the source and re-run the script. -->

# job-hunt

Follow `AGENTS.md`. Above all: no reading `Resume.pdf` without approval, no invented facts, **no DOCX before both drafts are approved**, and tracker changes only via `tools/tracker.mjs`. Run commands from the workspace root.

**Resuming a job from an earlier session (or another AI tool):** read its `notes.md` timeline, then run `node tools/docgen.mjs check <dir>/drafts/<draft>.json`. The `approval` field shows each draft as `missing`, `not approved`, `changed since approval`, or `approved`. Continue at the first gate that isn't `approved`.

| User says | Workflow |
|---|---|
| Gives a job link / pastes a post / "apply to this" | **A. Intake & research**, then **B. Drafts & approvals**, then **C. Build** |
| "Approved" / "looks good" / asks for changes to a draft | Continue **B** at the current gate |
| "I applied", "got a call", "interview", "rejected", "offer" | **D. Status & feedback** |
| "What should I follow up on?", "status", "summary" | **E. Review & follow-ups** |
| "Change the resume for #7" | **F. Revise** |
| First run, or master profile/preferences missing | **0. Setup** |

---

## 0. Setup (once, or whenever a prerequisite is missing)

1. If `tools/node_modules` is missing, run `npm install` in `tools/`. If `job-tracker.xlsx` is missing, run `node tools/tracker.mjs init`.
2. **Master profile.** If `profile/master-profile.md` doesn't exist, ask: *"May I read Resume.pdf to build your master profile?"* Once the user clearly approves, write down **every** fact: contact details, headline, summary, every role (title, company, location, MM/YYYY dates, all bullets), projects and achievements, skills by category, personal skills, education (with grades), certifications, languages (with levels), references, and links. Then ask what's missing or understated (metrics, tools, domains) and add the answers.
3. **Preferences.** Fill in any empty fields of `profile/preferences.json` by asking the user: `candidate_name`, `current_salary`, `expected_salary` (with currency and period), `notice_period`, `expected_joining`, target roles, locations, and work mode. Also ask whether to include date of birth, nationality, or a photo line for EU applications. The default is no.

## A. Intake & research (no approval needed; nothing here is a resume or cover letter)

**A1. Capture the post.**
- **Link:** fetch it with your page-fetch tool (see *Web tools* below). LinkedIn, Indeed, Glassdoor, and other login-walled sites often return a shell page. If key content is missing, ask the user to paste the full text, and still keep whatever you got.
- **Pasted text:** use it verbatim. Then try to find the original posting online (company careers page or job board) for the URL and any extra details.

**A2. Create the folder and row.**
`node tools/tracker.mjs new --company "<Company>" --role "<Title>" --url "<url>" --source "<LinkedIn|Company site|BDJobs|Referral|...>"`
If it reports a possible duplicate, stop and ask the user. Use `--force` only if it's a different posting. Note the printed `index` and `dir`.

**A3. `job-post.md`:** the full post, verbatim, under this header:
```
# <Role> — <Company>
- Source: <url or "pasted by user">   - Captured: <YYYY-MM-DD HH:MM>   - Platform: <source>   - Ref: <job id if any>
---
```

**A4. Research the employer and the vacancy.** Gather everything useful you can from public sources about the company and the role. Never put the user's personal data in a query.
- **Web tools:** use whatever search and page-fetch tools your environment provides. Independent fetches can run in parallel.
  - Claude Code: WebSearch (load it with ToolSearch `select:WebSearch` if it's deferred), plus WebFetch or the `web-fetch` agent.
  - Codex: web search (needs to be enabled in config or with `--search`).
  - Gemini CLI / Antigravity: `google_web_search` and `web_fetch`.
  - ChatGPT: browsing / search.
  - If you have no web access, say so and ask the user to paste the post and any company pages. Never fill gaps from memory as if they were current.
- **Cover:**
  - Official website (about, products and services, customers, locations, careers page, the other open roles there, engineering blog or tech stack).
  - The company's LinkedIn page (size, HQ, industry, growth).
  - Registry or Crunchbase-type facts (founded, ownership, funding).
  - Recent news from the last 12–18 months (layoffs, funding, acquisitions, launches).
  - Employee reviews (Glassdoor, Kununu, Indeed): themes, rating, interview experiences.
  - Salary benchmarks for this role, seniority, and location (Glassdoor, Levels.fyi, StepStone, Payscale, or local boards). Note the currency.
  - The hiring manager or team, if the post names them (public professional info only).
  - Visa or relocation support, if the job is abroad.
- **Save each useful page** as `<dir>/sources/NN_<slug>.md`, with a header (`URL`, `Retrieved: YYYY-MM-DD`) and the extracted relevant content, not full HTML. Note failed or blocked sources at the end of `company.md`.
- **Write `<dir>/company.md`** with these sections:
  - Snapshot (what they do, founded, HQ, size, ownership/funding, industry)
  - Products & customers
  - Tech stack & engineering culture
  - Team / hiring manager
  - Recent news
  - Reputation & reviews (rating, pros/cons themes, interview process reports)
  - Salary benchmarks (each figure with its source)
  - Other open roles
  - Red flags
  - Talking points for the cover letter and interview
  - Sources (URL + date)

  Mark anything inferred as *(inferred)*.

**A5. `job.json`:** fill in every field from the post and the research: `job_ref`, `seniority`, `experience_required` (for example "5+ years"), `education_required`, `key_skills` (5–10 must-haves as an array), `offered_salary` (exactly as posted, with currency and period, or `Not disclosed`), `location`, `work_mode`, `job_type`, `deadline`, `contact`, `vacancies`, `company_website`, `industry`, `company_size`, `company_hq`, `company_about`, `role_summary`, `responsibilities`, `requirements_must`, `requirements_nice`, `tech_stack`, `benefits`, `keywords` (10–25 ATS terms in the post's own wording), `how_to_apply`, `application_questions`. Leave unknown fields empty.

**A6. `analysis.md`:**
- Fit matrix: Requirement | Must or Nice | Evidence from master profile | Strong/Partial/Gap
- Fit score X/10 with reasoning. Write the score into `job.json` → `fit_score`.
- Keywords you can claim truthfully
- Gaps & mitigation
- Red flags or unknowns
- Questions for the user (expected salary for this role, relocation, whether to mention X)
- Interview prep: likely questions, and a STAR outline for each top requirement

**A7.** Run `node tools/tracker.mjs sync <#>`. Give the user a short research briefing (company snapshot, key facts, fit score, top gaps, questions), then move straight on to B1.

## B. Drafts & approvals (two gates; strictly in order)

**Gate 1: Resume draft**
1. Make sure the master profile exists (setup step 2).
2. Write `<dir>/drafts/resume.json` using the schema in `templates/resume.sample.json`. Tailor it from the master profile only:
   - **Header designation:** `header.title` (the bold line below the name) is the candidate's **current or most recent designation** from the master profile (e.g. "Senior Software Engineer"), **not** the target role and not a keyword list. Role-specific tailoring goes in the summary.
   - **Years of experience:** count from the start date of the first role in the master profile to today. If the remainder is 0.8 years or more (e.g. 8.8 years), write **"nearly 9 years"**; otherwise write "8+ years". Never reuse a number from an older draft. Use the same figure in the resume and the cover letter.
   - a summary written for this role;
   - skills ordered so the post's must-haves come first, in the post's wording where that's true;
   - experience bullets selected, reordered, and rephrased for relevance (facts unchanged), with irrelevant ones dropped;
   - sections ordered and trimmed to what helps.

   Put `"meta": {"job_index": N, "company": ..., "role": ..., "status": "draft"}` at the top.
3. Run `node tools/docgen.mjs check <dir>/drafts/resume.json`.
   - `OVER LIMIT`: trim, then check again. Never show a draft that's over 2 pages.
   - Estimated 2 pages: try to reach 1 page first. Keep 2 only if cutting would remove relevant evidence, and tell the user why.
   - Fix any listed placeholders.
4. Show the user the output of `node tools/docgen.mjs md <dir>/drafts/resume.json` **in full**, followed by:
   - estimated pages and word count;
   - key tailoring choices (what you emphasized, what you dropped);
   - anything you need the user to confirm (for example, a rephrased claim);
   - the question: *"Approve this resume, or tell me what to change."*
5. **Stop and wait.** Apply requested changes to the JSON, re-run `check`, and show the updated draft (the changed sections, or the whole draft if the changes are large). Repeat until the user explicitly approves.
6. Once the user explicitly approves, run `node tools/tracker.mjs approve <#> resume`. It records the real time and a fingerprint of the draft in `job.json.approvals`, sets `meta.status` to `approved`, and logs it in `notes.md`. Never write approvals or `meta.status` by hand, and never run `approve` on silence or a partial "ok".

**Gate 2: Cover letter draft (only after gate 1 is approved)**
1. Write `<dir>/drafts/cover-letter.json` using the schema in `templates/cover-letter.sample.json`:
   - the same header as the resume;
   - today's date in the format "28 November 2026";
   - the recipient (hiring manager if known, otherwise "Hiring Team", plus the company and city);
   - the subject "Application for <Role> (Ref. <id>)";
   - 4–6 short paragraphs, 250–400 words in total, following this **preferred structure**. Merge neighbouring points when the letter runs long.
     - **Opening:** "I am writing to express my interest in the [Role] position. With [nearly N / N+] years of professional software engineering experience, I bring a strong combination of [3–5 key skills or areas from the master profile that this post asks for]."
     - **Current role:** the current role's scope and tech stack, leading with the parts this post asks for (e.g. C#/.NET Core, Azure, React), and key achievements such as modernization, microservices, event-driven systems, and enterprise-grade solutions for international clients. Include numbers where the master profile has them.
     - **Leadership / previous role:** leadership experience from the master profile (e.g. Assistant Team Lead): sprint planning, design reviews, code reviews, mentoring, production delivery. Connect it to balancing engineering excellence with business objectives.
     - **Company-specific motivation:** what attracts the candidate to *this* opportunity, citing specific details from `company.md` and `job-post.md` (who they'd work with, the team's stage, the market or product). Show an understanding of the business problem, not just the tech.
     - **International / distributed experience:** international clients, distributed teams, professional English, and the cloud background that enables cross-border collaboration. Skip or shorten this when the role is purely local.
     - **Close:** enthusiasm for contributing both as a hands-on engineer and as a technical leader. "Thank you for considering my application. I would welcome the opportunity to discuss how my technical experience, leadership background, and ownership-driven approach could contribute to [Company]'s continued growth."
   - Closing: "Best regards," (the renderer's default).

   Every `[...]` above is a slot to fill: `docgen check` reports any bracket left in the draft as a placeholder. Use only facts from the approved resume or the master profile, and the same years-of-experience figure as the resume.
2. Run `docgen check`. It must be 1 page, with `body_words` between 250 and 400 and no `warnings` (the header must match the resume). Show the `docgen md` output in full, with the word count, and ask: *"Approve this cover letter, or tell me what to change."*
3. **Stop and wait.** Iterate until the user explicitly approves. Then run `node tools/tracker.mjs approve <#> cover-letter`. It refuses if the resume isn't approved, or changed after its approval.

## C. Build (only when both drafts are approved)

1. Build both:
   `node tools/docgen.mjs build <dir>/drafts/resume.json "<dir>/Resume_<Name>_<Company>.docx"`
   `node tools/docgen.mjs build <dir>/drafts/cover-letter.json "<dir>/CoverLetter_<Name>_<Company>.docx"`
   Add `--pdf` only if the user asks for PDFs. `build` refuses unless both drafts are approved and unchanged since approval. If it refuses for that reason, or for placeholders or the page limit, fix the problem and **show the change for re-approval**. Don't silently alter approved content, and never edit `job.json.approvals` to get past the check.
2. Save the plain-text cover letter for forms: write the `docgen md` output of the cover letter to `<dir>/cover-letter.md`.
3. If the post has screening questions, draft `<dir>/answers.md`. Use salary and notice values from the tracker or preferences. Ask the user before using any you don't have.
4. `build` has already stamped `approvals.docx_built` and logged the files in `notes.md`. Now run:
   `node tools/tracker.mjs update <#> status=Ready resume_file=<dir>/Resume_....docx cover_letter_file=<dir>/CoverLetter_....docx next_action="Submit application" next_action_date=<deadline or +2d>`
   Add `expected_salary=...` and similar fields if this role needs values different from the defaults.
5. Run `node tools/tracker.mjs check`. Then report the files created and how to apply (from `job.json.how_to_apply`), and add: *"Tell me when you've applied (and how) and I'll mark it Applied."*

## D. Status & feedback

| Event | Command (examples) |
|---|---|
| Applied | `update <#> status=Applied applied_on=today applied_via="LinkedIn Easy Apply" next_action="Follow up" next_action_date=+7d` |
| Recruiter call / screening | `update <#> status=Screening contact="Name, email/phone" next_action="..." next_action_date=...` |
| Test or assignment | `update <#> status=Assessment next_action="Submit assignment" next_action_date=<due>` |
| Interview | `update <#> status=Interview next_action="Round 2 interview" next_action_date=<date> --note "Round 2 with CTO"` |
| Feedback | `update <#> feedback_summary="..." feedback_date=<date>` |
| Rejected | `update <#> status=Rejected feedback_summary="<reason if given>" next_action= next_action_date=` |
| Offer | `update <#> status=Offer offered_salary="<actual offer>" remarks="Offer: joining <date>" --append`, and save the details in `notes.md` |
| No reply after follow-ups | `update <#> status="No Response"` |
| Salary, notice, or joining discussed | `update <#> expected_salary="..." notice_period="..." expected_joining=YYYY-MM-DD` |

Use `--note` to record why the status changed. Put longer material (interview questions, names, impressions) in `<dir>/notes.md`. Save forwarded emails and offer letters in the job folder. Before an interview, offer to refresh `company.md` (news) and the prep section of `analysis.md`.

## E. Review & follow-ups

- `followups` lists due next-actions, active applications untouched for 7+ days, and unsubmitted jobs with deadlines. `list --active` gives the overview.
- Summarize for the user: counts by status, what's due today or this week, and suggested follow-ups. Draft any follow-up the user wants in the job folder as `followup_<date>.md`.
- Follow up at day 7 and day 14. At day 30 with no reply, suggest `No Response`.
- Run `check` and fix any inconsistencies. For a *tracker differs from job.json* line, decide which value is right: run `sync` if `job.json` is right, or fix `job.json` if the tracker is right. `update` keeps both in step, so drift usually means someone edited one of them by hand.

## F. Revise

- Edit `drafts/*.json` and show the change. Any edit invalidates that draft's approval automatically. After the user approves the change, run `approve <#> resume|cover-letter` again, then rebuild. If the resume changed, re-check the cover letter for consistency (years, header, claims).
- Jobs approved before the `approve` command existed have no fingerprints, so `tracker.mjs check` lists them under *Notes*. They need an `approve` only if they're rebuilt.
- If the application has **already been submitted**, rename the sent DOCX to `<name>_v1-sent.docx` before rebuilding, so the tracker always points at what the employer actually received.
- If the user corrects a fact, update `profile/master-profile.md` too.
