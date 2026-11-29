# Architecture

```text
Patient phone ──► React PWA (Cloudflare static) ──fetch──► Edge Functions ──► Groq / Workers AI
Doctor PC     ──► React PWA ──supabase-js (RLS)──► Supabase Auth + PostgreSQL
Edge Functions ──service role──► PostgreSQL
GitHub Actions ──► CI, daily encrypted pg_dump ──► Cloudflare R2
```

## Edge Functions

| Function | JWT | Caller | Does |
| --- | --- | --- | --- |
| `patient-session` | off (token in body) | patient | `action: "open"` returns clinic name + status; `action: "verify"` checks birth year (5 attempts), records hidden consent, returns current state/question |
| `interview-turn` | off (token in body) | patient | saves the answer, red-flag rules, AI turn, validation, fallback, mandatory questions, completion; summary in background (`EdgeRuntime.waitUntil`) |
| `transcribe` | off (token in form) | patient | audio → text via Groq Whisper, then Workers AI; marks low-confidence spans; never stores audio |
| `summarize` | on | doctor | regenerates a summary for an appointment of the doctor's clinic |

Patient functions re-check the token hash, expiry and `verified_at` on every call.

## Request flow for one answer

```text
POST interview-turn {token, answer, input_mode}
  → load appointment by sha256(token), check verified & not expired
  → update open turn with answer
  → evaluateRedFlags(rules, all answers, symptom_tags) → emergency? stop
  → runInterviewTurn(model chain) → validate → retry/fallback
  → stop? → next missing mandatory question or complete
  → insert next turn → return {status, question, completeness}
```

## Environments

- Local: `supabase start` (Docker) + `vite`.
- Production: one Supabase project (free) + Cloudflare static site. A second free Supabase project can serve as staging.
