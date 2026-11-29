import { Gauge, ListChecks, ShieldAlert, SlidersHorizontal, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { Navigate, useOutletContext } from "react-router";
import { Card } from "../../components/ui";
import { ar } from "../../i18n/ar";
import { supabase } from "../../lib/supabase";
import type { ClinicContext } from "./ClinicLayout";

/** هيكل فقط: يُكمَل في المرحلة 6. */
export function Settings() {
  const { staff } = useOutletContext<ClinicContext>();
  const [usageToday, setUsageToday] = useState<number>();
  const [unreviewed, setUnreviewed] = useState<number>();

  useEffect(() => {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    supabase.from("ai_usage").select("id", { count: "exact", head: true }).gte("created_at", start.toISOString())
      .then(({ count }) => setUsageToday(count ?? 0));
    supabase.from("red_flag_rules").select("id", { count: "exact", head: true }).eq("reviewed", false)
      .then(({ count }) => setUnreviewed(count ?? 0));
  }, []);

  if (staff.role !== "doctor") return <Navigate to="/clinic" replace />;

  const sections = [
    { Icon: SlidersHorizontal, title: "بيانات العيادة", body: "الاسم، الهاتف، رقم الطوارئ، ملاحظات للذكاء، مدة الاحتفاظ." },
    { Icon: Users, title: "الفريق", body: "إضافة موظف استقبال (يرى المواعيد فقط)." },
    { Icon: ListChecks, title: "الأسئلة الإلزامية", body: "الأدوية، الحساسية، الأمراض المزمنة، وما تضيفه." },
    { Icon: ShieldAlert, title: "قواعد علامات الخطر", body: unreviewed ? `${unreviewed} قاعدة تحتاج مراجعتك قبل التشغيل.` : "كل القواعد مراجَعة." },
    { Icon: Gauge, title: "الاستهلاك", body: `طلبات الذكاء اليوم: ${usageToday ?? "…"}` },
  ];

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-2xl font-bold text-deep">{ar.clinic.settings}</h1>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {sections.map(({ Icon, title, body }) => (
          <Card key={title}>
            <span className="inline-flex rounded-xl bg-mint p-2 text-primary"><Icon size={22} strokeWidth={1.8} /></span>
            <h2 className="mt-3 font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-muted">{body}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
