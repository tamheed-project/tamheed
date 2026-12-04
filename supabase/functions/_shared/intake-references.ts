import { containsPhrase, normalizeArabicClauses } from "./arabic.ts";
import { hasNegation } from "./findings.ts";
import { isScreeningField, normalizeFieldKey } from "./validators.ts";

// Paraphrased history-taking topics. No diagnosis, advice or triage rules.
const references = [
  {
    id: "CG150",
    url: "https://www.nice.org.uk/guidance/cg150/chapter/recommendations#assessment",
    aliases: ["صداع", "وجع راس", "وجع الراس", "راسي يوجعني", "راسي يؤلمني", "الام الراس"],
    topics: [
      ["duration", "length of each episode if the patient describes episodes"],
      ["frequency", "how often it occurs if the patient describes recurrence"],
      ["severity", "perceived intensity"],
      ["associated_symptoms", "anything else the patient noticed around the same time"],
      ["triggers", "circumstances the patient noticed before it started"],
    ],
  },
  {
    id: "NG127",
    url: "https://www.nice.org.uk/guidance/ng127/chapter/recommendations-for-adults-aged-over-16#dizziness-and-vertigo-in-adults",
    aliases: ["دوخة", "دوار", "أدوخ", "تلف بي الدنيا", "الدنيا تدور", "الدنيا تلف", "راسي يدور"],
    topics: [
      ["duration", "length of the episodes if the patient describes episodes"],
      ["frequency", "whether there is a recurring pattern"],
      ["triggers", "connection with movement or position when the patient mentions either"],
    ],
  },
] as const;

type ReferenceTurn = { id: string; answer: string | null; field?: string | null };

function referenceClauses(answer: string): string[] {
  return normalizeArabicClauses(answer).split("\u0000").filter((clause) =>
    clause && !/(?:^| )و?(?:امي|ابوي|ابي|زوجي|زوجتي|ابني|بنتي|اخوي|اختي)(?: |$)/.test(clause)
  );
}

export function intakeReferenceLines(turns: ReferenceTurn[], covered: string[], reserved: string[]): string[] {
  const systemFields = new Set(reserved.map(normalizeFieldKey));
  const excluded = new Set([...systemFields, ...covered.map(normalizeFieldKey), ...turns.map((turn) => normalizeFieldKey(turn.field))]);
  const eligibleTurns = turns.flatMap((turn, index) => {
    const field = normalizeFieldKey(turn.field);
    if (!turn.answer || isScreeningField(field) || field === "danger_details" || systemFields.has(field)) return [];
    return [{ index, id: turn.id, clauses: referenceClauses(turn.answer) }];
  }).reverse();

  return references.flatMap((reference) => {
    const mentions = (clause: string) => reference.aliases.some((alias) => containsPhrase(clause, alias));
    const match = eligibleTurns.find(({ clauses }) => clauses.some(mentions));
    if (!match?.clauses.some((clause) => mentions(clause) && !hasNegation(clause) &&
      !/(?:^| )و?ما (?:هو|هي)(?: |$)/.test(clause))) return [];
    const topics = reference.topics.filter(([field]) => !excluded.has(field));
    return topics.length ? [{ reference, match, topics }] : [];
  }).sort((a, b) => b.match.index - a.match.index).map(({ reference, match, topics }) =>
    `- NICE ${reference.id} (${reference.url}), matched patient turn ${match.id}: ${topics.map(([field, hint]) => `${field} (${hint})`).join("; ")}.`
  );
}
