import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!url || !key) console.warn("VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY missing: see .env.example");

/** للفريق فقط. تبقى جلسة الموظف في ذاكرة الصفحة لتناسب الأجهزة المشتركة. */
export const supabase = createClient(url, key, {
  auth: { persistSession: false },
});
export const functionsUrl = `${url}/functions/v1`;
export const anonKey = key;
