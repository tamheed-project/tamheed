import { allowOriginFor, parseAllowedOrigins } from "./cors.ts";

// ALLOWED_ORIGIN: أصل واحد أو عدة أصول مفصولة بفواصل، مثل
// "http://localhost:5173,http://localhost:5174" أو رابط الواجهة المنشورة.
const allowedOrigins = parseAllowedOrigins(Deno.env.get("ALLOWED_ORIGIN"));

function corsHeadersFor(origin: string | null, extraOrigins: readonly string[] = []): Record<string, string> {
  const h: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  const allow = allowOriginFor(origin, [...allowedOrigins, ...extraOrigins]);
  if (allow) h["Access-Control-Allow-Origin"] = allow;
  return h;
}

/**
 * Deno.serve مع CORS لكل طلب حسب أصله، والرد على OPTIONS، وتحويل أي خطأ غير متوقع
 * إلى رسالة عامة (لا يصل نص الخطأ للعميل، ولا يُسجَّل نص المريض).
 */
export function serve(handler: (req: Request) => Response | Promise<Response>, extraOrigins: readonly string[] = []): void {
  Deno.serve(async (req) => {
    const cors = corsHeadersFor(req.headers.get("origin"), extraOrigins);
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    let res: Response;
    try {
      res = await handler(req);
    } catch (e) {
      logEvent("unhandled_error", { name: e instanceof Error ? e.name : "unknown" });
      res = fail(500, "server");
    }
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  });
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

/** خطأ عام للعميل، والتفاصيل في السجل دون نصوص المريض. */
export function fail(status: number, code: string, message = "حدث خطأ. حاول مرة أخرى بعد قليل."): Response {
  return json({ error: code, message }, status);
}

/** يبقى للتوافق: `serve` يرد على OPTIONS قبل وصولها للمعالج، فهذه لا تعمل إلا خارج `serve`. */
export function preflight(req: Request): Response | null {
  return req.method === "OPTIONS" ? new Response("ok", { headers: corsHeadersFor(req.headers.get("origin")) }) : null;
}

export function logEvent(event: string, data: Record<string, string | number | boolean | null | undefined> = {}) {
  // ممنوع تمرير نصوص المريض هنا.
  console.log(JSON.stringify({ event, ...data, at: new Date().toISOString() }));
}
