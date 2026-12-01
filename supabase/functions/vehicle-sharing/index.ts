import { createClient } from 'npm:@supabase/supabase-js@2.106.1';
import { createSharingHandler } from '../_shared/vehicleSharingHandler.js';

const projectUrl = Deno.env.get('SUPABASE_URL')!;
const db = createClient(projectUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const emailKey = Deno.env.get('RESEND_API_KEY')?.trim();
const emailFrom = Deno.env.get('MANAGER_VALUATION_EMAIL_FROM')?.trim();
const sendManagerEmail = emailKey && emailFrom ? async (message: { to: string[]; subject: string; text: string }, idempotencyKey: string) => {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${emailKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify({ ...message, from: emailFrom }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Email provider rejected the request (${response.status}).`);
} : undefined;

Deno.serve(createSharingHandler({ db, projectUrl, sendManagerEmail }));
