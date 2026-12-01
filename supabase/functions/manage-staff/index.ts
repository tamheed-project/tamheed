// إدارة فريق العيادة بطلب الطبيب: عرض، إضافة موظف استقبال، حذفه.
// التسجيل العام مغلق، فإنشاء الحساب يتم هنا بمفتاح الخدمة بعد التحقق أن المتصل طبيب.
// لا يُسجَّل بريد ولا كلمة مرور في السجلات: المعرّفات والحالة فقط.
import { serviceClient, userClient } from "../_shared/db.ts";
import { fail, json, logEvent, serve } from "../_shared/http.ts";
import { type StaffMember, StaffRequest } from "../_shared/schemas.ts";
import { canRemoveStaff, generateTempPassword, type StaffRow } from "../_shared/staff.ts";

serve(async (req) => {
  if (req.method !== "POST") return fail(405, "method");
  const auth = req.headers.get("Authorization");
  if (!auth) return fail(401, "unauthorized");

  let raw: unknown;
  try { raw = await req.json(); } catch { return fail(400, "bad_request"); }
  const parsed = StaffRequest.safeParse(raw);
  if (!parsed.success) return fail(400, "bad_request", "البيانات غير صحيحة. تأكد من البريد والاسم.");
  const body = parsed.data;

  // هوية المتصل من رمزه، ودوره من جدول staff (لا من الطلب).
  const { data: { user: me } } = await userClient(auth).auth.getUser();
  if (!me) return fail(401, "unauthorized");
  const db = serviceClient();
  const { data: caller } = await db.from("staff").select("user_id, clinic_id, role").eq("user_id", me.id).maybeSingle();
  if (!caller || caller.role !== "doctor") return fail(403, "forbidden");
  const clinicId = (caller as StaffRow).clinic_id;
  const audit = (action: string, target: string) =>
    db.from("audit_log").insert({ clinic_id: clinicId, actor: me.id, action, target });

  if (body.action === "list") {
    const { data: rows, error } = await db.from("staff")
      .select("user_id, role, display_name, created_at").eq("clinic_id", clinicId).order("created_at");
    if (error) { logEvent("staff_list_failed", { clinic: clinicId }); return fail(500, "server"); }
    const members: StaffMember[] = await Promise.all((rows ?? []).map(async (r) => {
      const { data } = await db.auth.admin.getUserById(r.user_id);
      return { ...r, email: data.user?.email ?? null } as StaffMember;
    }));
    return json({ members });
  }

  if (body.action === "add") {
    const password = generateTempPassword();
    const { data: created, error } = await db.auth.admin.createUser({
      email: body.email, password, email_confirm: true,
      // الواجهة تطلب تغيير الكلمة المؤقتة عند أول دخول (تنبيه للواجهة، لا ضابط أمني).
      user_metadata: { must_change_password: true },
    });
    if (error || !created.user) {
      // البريد مستخدم: لا نربط حسابًا موجودًا بالعيادة (قد يكون من عيادة أخرى).
      const taken = error?.status === 422 || /already|exists|registered/i.test(error?.message ?? "");
      logEvent("staff_add_failed", { clinic: clinicId, taken });
      return taken
        ? fail(409, "email_taken", "هذا البريد مسجّل مسبقًا. استخدم بريدًا آخر.")
        : fail(500, "server");
    }
    const userId = created.user.id;
    const { error: insErr } = await db.from("staff").insert({ user_id: userId, clinic_id: clinicId, role: "reception", display_name: body.display_name });
    if (insErr) {
      await db.auth.admin.deleteUser(userId); // لا نترك حسابًا بلا عيادة
      logEvent("staff_insert_failed", { clinic: clinicId });
      return fail(500, "server");
    }
    await audit("add_staff", userId);
    logEvent("staff_added", { clinic: clinicId, user: userId });
    // كلمة المرور تظهر هنا مرة واحدة فقط ولا تُحفظ في أي مكان آخر.
    return json({ user_id: userId, email: body.email, temp_password: password });
  }

  // remove
  const { data: target } = await db.from("staff").select("user_id, clinic_id, role").eq("user_id", body.user_id).maybeSingle();
  const verdict = canRemoveStaff(caller as StaffRow, (target as StaffRow) ?? null);
  if (verdict === "not_found") return fail(404, "not_found", "العضو غير موجود.");
  if (verdict === "forbidden") return fail(403, "forbidden", "لا يمكن حذف هذا العضو.");
  const { error: delErr } = await db.auth.admin.deleteUser(body.user_id); // staff يُحذف تبعًا (on delete cascade)
  if (delErr) { logEvent("staff_remove_failed", { clinic: clinicId }); return fail(500, "server"); }
  await audit("remove_staff", body.user_id);
  logEvent("staff_removed", { clinic: clinicId, user: body.user_id });
  return json({ ok: true });
});
