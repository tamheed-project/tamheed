/**
 * مصادر علامات الخطر في ملخص القالب (منطق خالص بلا شبكة، يُختبر في tests/).
 * المصدر: الإجابات التي أطلقت التنبيه (red_flag_events.turn_seqs)، بعد حذف أي رقم لا يقابل إجابة (القاعدة 9).
 * إن لم يبقَ مصدر (حدث قديم قبل حفظ turn_seqs، أو تنبيه من الذكاء) تُنسب لآخر إجابة، وهي التي أدت للتقييم.
 * لا يُحذف أي تنبيه أبدًا (القاعدة 2).
 */
export function redFlagSources(
  events: { detail: string | null; turn_seqs?: number[] | null }[],
  turns: { seq: number; answer_text: string | null }[],
): { text: string; sources: string[] }[] {
  const answered = turns.filter((t) => t.answer_text);
  const valid = new Set(answered.map((t) => `t${t.seq}`));
  const last = answered.at(-1);
  const fallback = last ? [`t${last.seq}`] : ["t1"];
  return events.map((e) => {
    const sources = [...new Set((e.turn_seqs ?? []).map((n) => `t${n}`))].filter((s) => valid.has(s));
    return { text: e.detail ?? "علامة خطر", sources: sources.length ? sources : fallback };
  });
}
