import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { supabase } from "./supabase";

export interface StaffInfo {
  user_id: string;
  clinic_id: string;
  role: "doctor" | "reception";
  display_name: string;
  clinic: { name: string; phone: string | null };
}

export function useStaff() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [staff, setStaff] = useState<StaffInfo | null | undefined>(undefined);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setStaff(session === null ? null : undefined); return; }
    supabase
      .from("staff")
      .select("user_id, clinic_id, role, display_name, clinic:clinics(name, phone)")
      .eq("user_id", session.user.id)
      .maybeSingle()
      .then(({ data }) => setStaff((data as unknown as StaffInfo) ?? null));
  }, [session]);

  return { session, staff, loading: session === undefined || (session !== null && staff === undefined) };
}
