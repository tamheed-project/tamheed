# Data model

Source of truth: `supabase/migrations/20261130000000_init.sql`.

| Table | Key columns | RLS |
| --- | --- | --- |
| `clinics` | name, phone, emergency_phone, ai_notes, retention_days | staff read; doctor update |
| `staff` | user_id (auth.users), clinic_id, role (`doctor`/`reception`), display_name | staff read own clinic; doctor manages |
| `appointments` | patient_name, patient_phone, birth_year, sex, scheduled_at, token_hash, link_expires_at, failed_attempts, verified_at, consent_recorded_at, consent_text_version, status | staff of clinic read/insert; doctor update/delete |
| `turns` | appointment_id, seq, kind, field, question_text, options, answer_text, input_mode, low_confidence_spans, model, answered_at | doctor only |
| `case_states` | appointment_id (pk), state jsonb, completeness | doctor only |
| `summaries` | appointment_id (pk), content jsonb, status (`draft`/`approved`), model, edited_content, approved_by/at, doctor_rating | doctor only |
| `mandatory_questions` | clinic_id, field, question_text, options, position, enabled | doctor |
| `red_flag_rules` | clinic_id, label, patient_message, groups jsonb (string[][]), tags_all text[], enabled, reviewed | doctor |
| `fallback_questions` | clinic_id, field, question_text, options, position | doctor |
| `red_flag_events` | appointment_id, rule_id, source (`rule`/`ai`), detail, created_at, acknowledged_at | doctor |
| `audit_log` | clinic_id, actor, action, target, created_at | doctor read |
| `ai_usage` | clinic_id, purpose, provider, model, tokens_in/out, audio_seconds, ok, created_at | doctor read |

Patients have no database role: all patient access is through Edge Functions with the service role.

## Case state shape (jsonb)

```json
{
  "chief_complaint": {"value": "ألم في البطن", "sources": ["t1"]},
  "onset": {"value": "منذ يومين", "sources": ["t1"]},
  "fields": [{"key": "location", "label": "المكان", "value": "أعلى البطن", "sources": ["t2"]}],
  "medications": {"value": "لا شيء", "sources": ["t5"]},
  "allergies": null,
  "chronic_conditions": null,
  "symptom_tags": ["abdominal_pain"],
  "unclear": [{"note": "لم يحدد شدة الألم", "sources": ["t3"]}]
}
```
