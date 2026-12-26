import { createClient } from "@supabase/supabase-js";

import {supabaseUrl,supabaseAnonKey} from "./studio/public-config.js";
const runtimeEnv = import.meta.env || {};
const configuredUrl = runtimeEnv.VITE_SUPABASE_URL;
const configuredKey = runtimeEnv.VITE_SUPABASE_ANON_KEY;
if (Boolean(configuredUrl) !== Boolean(configuredKey)) {
  throw new Error('Nastavte společně VITE_SUPABASE_URL a VITE_SUPABASE_ANON_KEY.');
}
if (!['production','valuation-test'].includes(runtimeEnv.MODE) && configuredUrl?.includes('mncpsdrckkgkujatvlwb')) {
  throw new Error('Testovací režim nesmí používat produkční Supabase.');
}
export const supabase = createClient(
  configuredUrl || (runtimeEnv.MODE === 'production' ? supabaseUrl : 'http://127.0.0.1:54321'),
  configuredKey || (runtimeEnv.MODE === 'production' ? supabaseAnonKey : 'local-test-not-configured'),
  runtimeEnv.MODE === 'valuation-test' ? {auth:{storageKey:'autovykup-valuation-test-auth'}} : {},
);
