# Project Overview (Owner's Manual)

## What This App Does
- Job Application Tracker: paste a job posting link (or click the bookmarklet on a posting) and the app saves a snapshot of the job, then tracks its status from Saved to its outcome.
- Full product rules and features live in `PRD.md`; setup and deploy steps live in `README.md`.

## Active External Services & Keys
- Supabase (Postgres + Google sign-in): `SUPABASE_URL`, `SUPABASE_ANON_KEY`.
- Google Gemini (job extraction, company facts): `GEMINI_API_KEY`.
- Cloudflare Workers hosting on jobs.charliechonguyen.com (Render retired 2026-11-24).
- See `.env.example` and `README.md` for the full list.

## Current Build Status
- **Live & Verified:** v0.16.x on Cloudflare Workers (jobs.charliechonguyen.com): link and paste ingest, one-click capture bookmarklet (with in-place upgrade of **Needs review** stubs), multi-tier extraction (ATS APIs for ten platforms, Schema.org fast path, Gemini, bot-wall short-circuit), company facts, duplicate warning, Google sign-in per account, search across every status, Google Sheets sync, and owner-only Gmail status suggestions.
- **Look:** design playbook refresh shipped 2026-12-07 (PRs #71, #73): square corners, solid fills, dark default, settled motion, Space Grotesk display font. The app keeps its own neon-cyan accent.
- **Harness:** Harness Lite engine from claude-harness-hub (PR #74, 2026-12-14; telemetry log retired in PR #76). The shared rules arrive from the harness plugin.
- **In Progress:** None
- **Up Next:** Nothing queued. The PR #50 consolidation shipped in v0.14.0.
