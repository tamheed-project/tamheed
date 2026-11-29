# AI design — interview loop, prompts, safety

## Components

| Purpose | Default model (Groq) | Fallback | Code |
| --- | --- | --- | --- |
| Speech to text | `whisper-large-v3` | Workers AI `@cf/openai/whisper-large-v3-turbo`, then typing | `functions/transcribe`, `_shared/ai/groq.ts`, `_shared/ai/workers-ai.ts` |
| Understand answer + next question (one call per turn) | `openai/gpt-oss-120b` | `qwen/qwen3.8-27b`, then doctor fallback bank | `functions/interview-turn`, `_shared/prompts/interview-turn.ts` |
| Doctor summary | `openai/gpt-oss-120b` | `qwen/qwen3.8-27b`, then template summary (no AI) | `_shared/summary.ts`, `_shared/prompts/summary.ts` |

Models are configured by env (`AI_TEXT_MODELS`, `AI_STT_MODEL`), never hard-coded in callers.

## Turn contract (LLM output, validated by `TurnResultSchema`)

```json
{
  "case_state": { "chief_complaint": {"value": "...", "sources": ["t1"]}, "...": "..." , "symptom_tags": ["abdominal_pain"] },
  "completeness": 60,
  "stop": false,
  "stop_reason": "none",
  "next_question": { "text": "أين تشعر بالألم أكثر؟", "target_field": "location", "options": ["أعلى البطن", "حول السرة", "أسفل البطن", "لا أعرف"] },
  "ai_red_flag": null
}
```

Every field in `case_state` carries `sources`: the turn ids (`t1`, `t3`) it came from. The server rejects sources that do not exist.

## Stop logic (no fixed limit)

The model sets `stop: true` with one reason:

- `complete` — a doctor could start the consultation for *this* complaint without re-asking basics.
- `no_new_info` — the last two answers added nothing.
- `patient_fatigue` — repeated "لا أعرف", very short or irritated answers.

The patient can also press «انتهيت» at any time. The server then asks missing mandatory questions and finishes. `MAX_TURNS_GUARD` (default 50) only stops runaway bugs.

## Question validation (`_shared/validators.ts`)

Rejected if: schema invalid; contains a banned phrase (diagnosis, advice, reassurance); longer than 30 words; near-duplicate (Jaccard ≥ 0.8 on normalized words) of an earlier question. On rejection: one retry with the reason appended, then the next model, then a fallback question.

## Red flags

1. Doctor rules (`red_flag_rules`): keyword groups (every group must match at least one phrase in the normalized answers) or canonical `tags_all` (all tags present in `case_state.symptom_tags`).
2. The AI may set `ai_red_flag`; that also triggers the emergency screen and an event with `source = 'ai'`.
3. Nothing can clear a fired flag except the doctor.

## Prompt rules (summarised)

- System prompts in English, patient-facing text in simple Arabic close to everyday Yemeni speech, no medical jargon.
- Never output diagnosis names as conclusions, never advise, never reassure.
- Never repeat personal names the patient mentions.
- JSON only.

## Privacy

Only `age`, `sex` and turns go to providers. No name, phone, clinic name. Audio is not stored. Usage logging records counts only.
