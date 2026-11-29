import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!url || !key) console.warn("VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY missing: see .env.example");

/** للفريق فقط. المريض لا يستخدم هذا العميل. */
export const supabase = createClient(url, key);
export const functionsUrl = `${url}/functions/v1`;
export const anonKey = key;
