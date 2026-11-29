const allowed = Deno.env.get("ALLOWED_ORIGIN") ?? "*";

export const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": allowed,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

/** خطأ عام للعميل، والتفاصيل في السجل دون نصوص المريض. */
export function fail(status: number, code: string, message = "حدث خطأ. حاول مرة أخرى بعد قليل."): Response {
  return json({ error: code, message }, status);
}

export function preflight(req: Request): Response | null {
  return req.method === "OPTIONS" ? new Response("ok", { headers: corsHeaders }) : null;
}

export function logEvent(event: string, data: Record<string, string | number | boolean | null | undefined> = {}) {
  // ممنوع تمرير نصوص المريض هنا.
  console.log(JSON.stringify({ event, ...data, at: new Date().toISOString() }));
}
