# AI_PROJECT_CONTEXT.md

> ملف سياق للمساعدات الذكية والمطوّرين الجدد. مكتوب بالإنجليزية لأن وكلاء البرمجة يتعاملون معها بدقة أعلى، ونصوص الواجهة كلها بالعربية.

Last updated: 2026-11-30 · Owner: the clinic's doctor (product owner) · Status: scaffold, phase 0 not started.

## 1. What Tamheed is

Tamheed (تمهيد, "paving the way") is a pre-appointment patient interview system for clinics in Yemen.

1. Reception registers an appointment and sends the patient a private link (WhatsApp, sent manually).
2. The patient opens the link on a phone, confirms birth year, and **describes the problem freely** by text or voice, in Yemeni dialect.
3. An AI loop understands the description, keeps a structured **case state**, and generates **one follow-up question at a time** about whatever important information is still missing. Every answer is understood and merged into the case state.
4. Mandatory questions (medications, allergies, chronic conditions, plus any the doctor adds) are always asked if not already covered.
5. Red flags are detected by **deterministic doctor-authored rules**; the AI may *add* an alert but can never remove one. A red flag immediately shows the patient an emergency screen and notifies the doctor.
6. The doctor gets a structured summary where **every statement cites the turn(s) it came from** (t1, t3…), labelled "AI draft" until the doctor approves it.

Diagnosis and medical decisions always stay with the doctor. The system never diagnoses, never advises the patient, never reassures.

## 2. Confirmed requirements (from the product owner)

| # | Requirement |
| --- | --- |
| 1 | Patient does a preliminary consultation interview before the appointment |
| 2 | Doctor gets a clear summary of the complaint and its details before the consultation |
| 3 | Helps the patient recall and describe symptoms better |
| 4 | Doctor gets organized, reviewable information |
| 5 | Understands Yemeni dialects |
| 6 | Patient chooses input: choices, typing, or voice |
| 7 | Final medical decision and diagnosis stay with the doctor |
| 8 | Online, AI-powered, free tools, zero budget |
| 9 | Patient describes first; AI generates the questions and understands the answers |
| 10 | Backend on Supabase |
| 11 | Owner has a ChatGPT subscription (NOT usable as an API — see §6) |
| 12 | General specialty: must work for any clinic without specialty setup |
| 13 | No consent screen; consent is recorded silently when the patient taps "Start" (one small privacy line + link remains on the welcome screen) |
| 14 | No fixed question limit: the AI decides dynamically when the picture is complete |
| 15 | Doctor account and admin account are one: roles are only `doctor` (full rights) and `reception` |
| 16 | Professional logo, attractive colors, modern icons across the system |
| 17 | Built by AI coding tools (Claude Code, Codex): keep context docs current every session |
| 18 | Reception enters appointments manually in v1; keep the design open to automated booking later |
| 19 | **Adult patients only.** No pediatric/guardian questions |
| 20 | **No OpenAI API** (owner cannot fund it). STT is Groq Whisper → Workers AI only |
| 21 | No integration with an external medical-records system |

Assumptions still open (ask the owner before building on them): single clinic at launch; Arabic UI only.

## 3. Architecture

```text
Patient phone / Doctor PC
        │
        ▼
React PWA (static files on Cloudflare, free)
        │  supabase-js (staff, RLS)            fetch (patient, token in body)
        ▼                                       ▼
Supabase Auth + PostgreSQL (RLS)  ◄──────  Supabase Edge Functions (Deno)
                                              │  patient-session, interview-turn,
                                              │  transcribe, summarize
                                              ▼
                                   AI router → Groq (primary, free)
                                             → Cloudflare Workers AI (STT fallback)
GitHub Actions: CI + daily encrypted pg_dump → Cloudflare R2
```

- Patients never touch the database directly. Every patient call goes through an Edge Function using the service role, authenticated by the link token (stored only as a SHA-256 hash).
- Staff use supabase-js with RLS. Reception can see appointments and statuses but **not** medical content (turns, case state, summaries).
- Audio is never stored: it is forwarded to STT and discarded; only the patient-confirmed text is kept.
- AI providers never receive the patient's name or phone; only age, sex and the answers.

## 4. The interview loop (core logic)

One Edge Function call per answer (`interview-turn`):

1. Save the answer on the open turn.
2. Run red-flag rules on all answers + symptom tags → emergency if any fires.
3. One LLM call returns JSON: updated `case_state` (every field with `sources`), `completeness` 0–100, `stop` + `stop_reason` (`complete` | `no_new_info` | `patient_fatigue`), `next_question` (text + target field + 2–6 options), optional `ai_red_flag`.
4. Validate: Zod schema, banned phrases (no diagnosis/advice), not a repeat of an earlier question. One retry with feedback, then the next model, then a doctor-authored fallback question.
5. If `stop`: ask any missing mandatory question; then mark completed and generate the summary in the background.

There is **no product limit on the number of questions** (requirement 14). `MAX_TURNS_GUARD` (env, default 50, 0 disables) exists only to stop a runaway bug from burning the free quota; it is not a product rule.

Details: `docs/AI_DESIGN.md`. Prompts: `supabase/functions/_shared/prompts/`.

## 5. Data model (summary)

`clinics`, `staff` (role doctor|reception), `appointments` (token_hash, birth_year, link_expires_at, failed_attempts, verified_at, consent_recorded_at, status), `turns` (seq, kind, question, options, answer, input_mode, field, model), `case_states` (jsonb + completeness), `summaries` (jsonb content, status draft|approved, rating), `mandatory_questions`, `red_flag_rules` (keyword groups + tags, `reviewed` flag), `fallback_questions`, `red_flag_events`, `audit_log`, `ai_usage`. Full SQL: `supabase/migrations/`.

## 6. Providers, limits and hard constraints

- **Groq free plan** (checked 2026-11-30): GPT-OSS 120B and Qwen 3.8 27B each 30 RPM, 1K RPD, 8K TPM, 200K TPD; Whisper Large v3 20 RPM, 2K RPD, 28,800 audio-seconds/day, 25 MB/file. Cached tokens do not count toward limits. Groq does not retain inference data by default; enable Zero Data Retention in console settings.
- **Cloudflare Workers AI**: 10,000 neurons/day free; Whisper Large v3 Turbo ≈ 47 neurons/min.
- **Supabase free**: 500 MB DB, 1 GB storage, 5 GB egress, 500K function invocations/month, 2 s CPU per request, 150 s wall clock, project paused after 7 days of low activity, **no automatic backups** (hence our daily dump).
- **Gemini free tier: never with real patient data** (unpaid-service data may be read by human reviewers). Development with fake data only.
- **ChatGPT subscription is not API access**; it is billed separately. Use it only for prompt experiments and coding help with fake data.
- **Vercel Hobby is non-commercial only** → frontend goes to Cloudflare static hosting.
- Yemen has no comprehensive data-protection law; we apply international good practice voluntarily.
- Yemeni dialect STT is the weakest link (Whisper Large v3 ≈ 49.5% WER on a Gulf/Yemeni benchmark). Patients always confirm/correct transcripts; uncertain words are highlighted.

Capacity on free tiers ≈ 10–20 interviews/day (estimate; measure in phase 0).

## 7. Design identity

Name: تمهيد · tagline: «ادخل على طبيبك وهو يعرف قصتك». Logo: a speech bubble holding the letter «ت»; white dot = patient voice, coral dot = AI help. Colors: primary #0E7C72, deep #0B3B37, coral #F2765A (accents only), AI violet #6D4AE0 (everything AI-generated), mint #E8F6F3, ground #F6F8F7, ink #102A27, danger #C62828 (red flags only), warning #B45309, success #15803D. Fonts: Readex Pro (headings), IBM Plex Sans Arabic (text). Icons: lucide-react, 1.8 stroke. Full spec: `docs/DESIGN_TOKENS.md`; visual reference: the design canvas linked in README.

## 8. Where things are decided

`docs/DECISIONS.md` is the decision log. Add an entry for every decision that changes behaviour, providers, data handling or cost.
