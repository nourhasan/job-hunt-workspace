# Using the job-hunt workflow in ChatGPT (or another web chat)

Web chat apps can't see this folder or run `node`, so the setup is split: the chat does the research and writing, and you run the local commands yourself. A coding agent with folder access (Codex, Claude Code, Gemini CLI, Antigravity) can do the whole workflow on its own instead.

## One-time setup (ChatGPT Project or Custom GPT)

1. Create a **Project** (or a Custom GPT) named "Job Hunt".
2. Upload these files as project files / knowledge:
   - `AGENTS.md` (workspace root)
   - `ai-exports/chatgpt/job-hunt-skill.md`
   - `profile/master-profile.md` and `profile/preferences.json`, once they exist
   - `templates/resume.sample.json` and `templates/cover-letter.sample.json`
3. Paste the block below into the project's **Instructions** field.

```
You are my job-hunting assistant. Follow AGENTS.md and job-hunt-skill.md from the project files exactly.
You cannot access my computer, so:
- Do the research (browse the job post and the employer) and give me the contents of job-post.md, company.md, job.json, and analysis.md as separate code blocks, each labeled with its file name.
- Approval gates still apply: show the resume draft (readable Markdown) and wait for my approval. Then show the cover letter draft and wait. Only after I approve both, output drafts/resume.json and drafts/cover-letter.json as JSON code blocks that follow the templates/*.sample.json schema.
- Give me the exact local commands to run, in order (tracker.mjs new/sync/approve/update, docgen.mjs check/build), with the job index and folder placeholders clearly marked.
- Use only facts from master-profile.md or that I tell you. Never invent experience. Resume max 2 pages (1 preferred), cover letter 1 page, simple EU format.
- Keep my personal data out of web searches.
```

## Per job

1. Paste the job link or text into the project chat.
2. Run the `tracker.mjs new ...` command it gives you, then tell it the printed index and folder.
3. Save the files it outputs into that job folder.
4. Approve the drafts and save the two JSON files to `drafts/`. Run `node tools/tracker.mjs approve <#> resume`, then `approve <#> cover-letter`. Then run the `docgen.mjs build` and `tracker.mjs update` commands. `build` refuses until both drafts are approved, and again if a draft changes after approval.

After the skill changes, run `node tools/sync-skills.mjs` and re-upload `job-hunt-skill.md`.
