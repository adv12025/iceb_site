// ============================================================================
// reset-password Edge Function
//   action "create": active CR asks for a one-time code for a roll number
//   action "reset":  public, redeems roll + code + new password
// The service key exists only inside this function; the browser never sees it.
// ============================================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const normalizeRoll = (value: unknown) => String(value ?? "").trim().toUpperCase().replace(/\s+/g, "");
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_TTL_MINUTES = 15;
const MAX_ATTEMPTS = 5;

function makeCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return [...bytes].map(byte => ALPHABET[byte % ALPHABET.length]).join("");
}

async function sha256(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

const passwordError = (password: unknown) => {
  if (typeof password !== "string" || password.length < 8) return "Use at least 8 characters.";
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return "Use letters and numbers.";
  return "";
};

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY") || "";
  if (!supabaseUrl || !serviceKey) return json({ error: "Server is not configured." }, 500);
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return json({ error: "Bad request." }, 400); }
  const action = body.action;
  const rollNo = normalizeRoll(body.rollNo);

  if (action === "create") {
    const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Log in as the class rep first." }, 401);
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData?.user) return json({ error: "Log in as the class rep first." }, 401);

    const { data: requester } = await admin
      .from("profiles")
      .select("id, role, is_active")
      .eq("id", authData.user.id)
      .maybeSingle();
    if (!requester || requester.role !== "cr" || requester.is_active !== true) {
      return json({ error: "Only an active class rep can create a reset code." }, 403);
    }
    if (!rollNo) return json({ error: "Enter a roll number." }, 400);

    const { data: target } = await admin
      .from("profiles")
      .select("id, roll_no")
      .eq("roll_no", rollNo)
      .maybeSingle();
    if (!target) return json({ error: "No account with that roll number." }, 404);

    const { data: latest } = await admin
      .from("password_reset_codes")
      .select("created_at")
      .eq("user_id", target.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latest && Date.now() - new Date(latest.created_at).getTime() < 60_000) {
      return json({ error: "Wait a minute before creating another code for this student." }, 429);
    }

    const code = makeCode();
    const codeHash = await sha256(code);
    const expiresAt = new Date(Date.now() + CODE_TTL_MINUTES * 60_000).toISOString();

    await admin.from("password_reset_codes").delete().eq("user_id", target.id).is("used_at", null);
    const { error: insertError } = await admin.from("password_reset_codes").insert({
      user_id: target.id,
      code_hash: codeHash,
      expires_at: expiresAt,
      created_by: authData.user.id,
    });
    if (insertError) return json({ error: "Could not create the code. Try again." }, 500);

    return json({ ok: true, rollNo, code, expiresAt, ttlMinutes: CODE_TTL_MINUTES });
  }

  if (action === "reset") {
    const code = String(body.code ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    const password = body.password;
    if (!rollNo || code.length !== 8) return json({ error: "Invalid or expired reset code." }, 400);
    const invalidPassword = passwordError(password);
    if (invalidPassword) return json({ error: invalidPassword }, 400);

    const { data: target } = await admin
      .from("profiles")
      .select("id")
      .eq("roll_no", rollNo)
      .maybeSingle();
    if (!target) return json({ error: "Invalid or expired reset code." }, 400);

    const { data: row } = await admin
      .from("password_reset_codes")
      .select("id, code_hash, attempts")
      .eq("user_id", target.id)
      .is("used_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!row) return json({ error: "Invalid or expired reset code." }, 400);

    const matches = (await sha256(code)) === row.code_hash;
    if (!matches) {
      const attempts = Number(row.attempts || 0) + 1;
      await admin.from("password_reset_codes").update({
        attempts,
        ...(attempts >= MAX_ATTEMPTS ? { used_at: new Date().toISOString() } : {}),
      }).eq("id", row.id);
      return json({ error: "Invalid or expired reset code." }, 400);
    }

    await admin.from("password_reset_codes").update({ used_at: new Date().toISOString() }).eq("id", row.id);
    const { error: updateError } = await admin.auth.admin.updateUserById(target.id, { password });
    if (updateError) return json({ error: "Could not set the new password. Ask your CR." }, 500);
    await admin.from("profiles").update({ must_change_password: false }).eq("id", target.id);
    return json({ ok: true });
  }

  return json({ error: "Unknown action." }, 400);
});
