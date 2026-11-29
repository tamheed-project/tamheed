# AGENTS.md

> تعليمات لوكلاء البرمجة بالذكاء الاصطناعي (Claude Code وCodex وغيرهما) وللمطوّرين. مكتوبة بالإنجليزية عمدًا.

## Read first, every session

1. `AI_PROJECT_CONTEXT.md` — what the product is, decisions, constraints.
2. `CURRENT_STATUS_HANDOVER.md` — where work stopped and what is next.
3. `docs/PHASES.md` — the phase you are in and its acceptance criteria.

Work only inside the current phase unless the owner asks otherwise. At the end of every session, update `CURRENT_STATUS_HANDOVER.md` (what you did, what is verified, what is not, next steps). Log new decisions in `docs/DECISIONS.md`.

## Stack and layout

- `apps/web` — React 19 + Vite + TypeScript (strict) + Tailwind v4 + lucide-react, PWA. Arabic, RTL.
- `supabase/migrations` — SQL schema, RLS, SQL functions. Never edit an applied migration; add a new one.
- `supabase/functions/*` — Deno Edge Functions. Shared code in `supabase/functions/_shared`. npm packages via `npm:` specifiers with pinned major versions.
- `tests/` — Node `node:test` tests for pure shared modules (no network, no Deno APIs).
- `scripts/` — phase-0 tools (STT evaluation, prompt lab).

## Commands

```bash
npm install                   # root workspaces
npm run dev                   # web dev server
npm run typecheck             # web types
npm run build                 # web production build
npm run test:shared           # node --test for _shared pure modules
supabase start                # local Supabase (Docker)
supabase db reset             # re-apply migrations from scratch (local only)
supabase functions serve --env-file supabase/functions/.env
deno check supabase/functions/*/index.ts
```

## Hard rules (safety and privacy) — never break these

1. **No diagnosis, no advice, no reassurance** in anything a patient sees. Generated questions pass `validateQuestion()`; do not weaken the banned-phrase list without the doctor's approval.
2. **Red flags are rules first.** The AI may add an alert (`ai_red_flag`), never remove or suppress one. A red flag ends the interview with the emergency screen.
3. **Mandatory questions are always asked** unless the case state already contains the answer with sources.
4. **No question limit as a product rule.** Stopping is decided by the AI (`stop`, `stop_reason`) plus the no-repeat check. `MAX_TURNS_GUARD` is only a runaway-bug guard.
5. **No PII to AI providers.** Never send patient name or phone to any model. Only age, sex, answers.
6. **No patient text in logs.** Log ids, statuses, model names, token counts, durations. Never answers, transcripts, summaries.
7. **Audio is never stored.** Forward to STT, discard.
8. **Every table has RLS enabled.** Patients never use the DB directly; they go through Edge Functions with the link token. Reception must not read `turns`, `case_states`, `summaries`, `red_flag_events`.
9. **Every summary statement has sources** that exist (`t<seq>`). Reject and regenerate otherwise; fall back to the template summary.
10. **Real patient data never goes to Gemini free tier or a personal ChatGPT account.** Fake data only there.
11. **Secrets never committed.** Use `.env` files (git-ignored) and Supabase secrets.
12. **Link tokens are stored only as SHA-256 hashes.** The raw token exists once: in the response to `create_appointment`.

## Code conventions

- TypeScript strict everywhere. Validate all external input (requests, AI output) with Zod.
- UI strings live in `apps/web/src/i18n/ar.ts`. No hard-coded Arabic in components except tiny one-offs.
- RTL: use logical utilities (`ms-`, `me-`, `ps-`, `pe-`, `start`, `end`), never `left/right`. Arrows: "next" points left (`ArrowLeft`), "back" points right (`ArrowRight`).
- Colors and fonts only from tokens in `apps/web/src/styles.css` (`bg-primary`, `text-ink`, …). Red (`danger`) only for red flags. Violet (`ai`) marks AI-generated content.
- Icons: `lucide-react` only, `strokeWidth={1.8}`. No emoji anywhere.
- Patient UI: text ≥ 18px, touch targets ≥ 48px, one question per screen, save every answer immediately.
- Edge Functions: `Deno.serve`, handle `OPTIONS`, return JSON via `json()` from `_shared/http.ts`, never throw raw errors to the client (log id + generic Arabic message).
- Keep `apps/web/src/lib/types.ts` in sync with `supabase/functions/_shared/schemas.ts`.

## Definition of done (per task)

- Type checks pass (`npm run typecheck`, `deno check`).
- Shared tests pass (`npm run test:shared`) and new pure logic has tests.
- RLS impact considered; new tables have policies.
- No hard rule broken (re-read the list above).
- `CURRENT_STATUS_HANDOVER.md` updated.

## Commits and branches

- One branch per phase: `phase-1-foundation`, `phase-2-links`, … Small commits, imperative messages (`Add red-flag keyword groups`).
- Do not push or merge without CI passing. Do not commit `.env*` except `.env.example`.
