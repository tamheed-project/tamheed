import { CalendarClock, FlaskConical, KeyRound, LogOut, SlidersHorizontal } from "lucide-react";
import { Navigate, NavLink, Outlet, useLocation } from "react-router";
import { Logo, LogoMark } from "../../components/Logo";
import { ar } from "../../i18n/ar";
import { mustChangePassword } from "../../lib/password";
import { supabase } from "../../lib/supabase";
import { type StaffInfo, useStaff } from "../../lib/useStaff";

export type ClinicContext = { staff: StaffInfo };

export function ClinicLayout() {
  const { session, staff, loading } = useStaff();
  const { pathname } = useLocation();
  if (loading) return <div className="flex min-h-dvh items-center justify-center"><LogoMark size={56} className="animate-pulse" /></div>;
  if (!session) return <Navigate to="/clinic/login" replace state={{ returnToEnginePreview: pathname === "/clinic/engine-preview" }} />;
  if (!staff) return <Navigate to="/clinic/setup" replace />;
  // كلمة مرور مؤقتة من الطبيب: تُغيَّر قبل أي شيء آخر.
  if (mustChangePassword(session.user.user_metadata) && pathname !== "/clinic/password") {
    return <Navigate to="/clinic/password" replace />;
  }

  const link = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-xl px-4 py-3 ${isActive ? "bg-white/15 text-white" : "text-white/75 hover:bg-white/10"}`;

  return (
    <div className="flex min-h-dvh">
      <aside className="no-print hidden w-64 shrink-0 flex-col bg-deep p-5 md:flex">
        <Logo light />
        <p className="mt-2 text-sm text-white/60">{staff.clinic.name}</p>
        <nav className="mt-8 space-y-1">
          <NavLink to="/clinic" end className={link}><CalendarClock size={20} strokeWidth={1.8} /> {ar.clinic.today}</NavLink>
          {staff.role === "doctor" && (
            <NavLink to="/clinic/settings" className={link}><SlidersHorizontal size={20} strokeWidth={1.8} /> {ar.clinic.settings}</NavLink>
          )}
          {staff.role === "doctor" && (
            <NavLink to="/clinic/engine-preview" className={link}><FlaskConical size={20} strokeWidth={1.8} /> {ar.enginePreview.title}</NavLink>
          )}
          <NavLink to="/clinic/password" className={link}><KeyRound size={20} strokeWidth={1.8} /> {ar.password.link}</NavLink>
        </nav>
        <div className="mt-auto text-white/75">
          <p className="text-sm">{staff.display_name}</p>
          <button onClick={() => supabase.auth.signOut()} className="mt-2 inline-flex items-center gap-2 text-sm hover:text-white">
            <LogOut size={16} strokeWidth={1.8} /> {ar.clinic.signOut}
          </button>
        </div>
      </aside>
      <main className="flex-1 p-4 md:p-8">
        <Outlet context={{ staff } satisfies ClinicContext} />
      </main>
    </div>
  );
}
