import { LIVE } from "./config";

/* Public redemption of a one-time reset code. It calls the Edge Function,
   which holds the service key; no secret ever reaches this file. */
export async function redeemPasswordReset({ rollNo, code, password }) {
  if (!LIVE) throw new Error("Password reset needs the live site. Ask your CR for a temporary password.");
  const { supabase } = await import("./supabaseClient");
  const { data, error } = await supabase.functions.invoke("reset-password", {
    body: { action: "reset", rollNo, code, password },
  });
  if (error) {
    let message = "Invalid or expired reset code.";
    try {
      const payload = error.context && typeof error.context.json === "function" ? await error.context.json() : null;
      if (payload?.error) message = payload.error;
    } catch { /* keep the generic message */ }
    throw new Error(message);
  }
  if (!data?.ok) throw new Error("Invalid or expired reset code.");
  return true;
}
