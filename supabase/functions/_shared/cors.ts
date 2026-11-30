// منطق CORS النقي (بلا Deno) ليُختبر بـ node:test.

/** يحوّل ALLOWED_ORIGIN («a,b,c» أو «*») إلى قائمة. الفارغ يعني «*» (للتطوير فقط). */
export function parseAllowedOrigins(value: string | undefined | null): string[] {
  const list = (value ?? "").split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
  return list.length ? list : ["*"];
}

/**
 * قيمة Access-Control-Allow-Origin لهذا الطلب: «*» إن كانت القائمة تسمح بالكل،
 * أو أصل الطلب نفسه إن كان في القائمة، وإلا null (فيحجب المتصفح الرد).
 */
export function allowOriginFor(origin: string | null | undefined, allowed: string[]): string | null {
  if (allowed.includes("*")) return "*";
  if (!origin) return null;
  const o = origin.replace(/\/+$/, "");
  return allowed.includes(o) ? o : null;
}
