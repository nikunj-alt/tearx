import "server-only";
import { deliverEmailAlert, type EmailAlert } from "@/lib/next-pack";
import { sendPlainEmail } from "@/lib/server/email";
import type { getSupabaseServer } from "@/lib/services/supabase-server";

/**
 * Best-effort vendor email alerts, after the database write has succeeded.
 * The recipient is always the vendor account's own stored email — never an
 * address from a request body — and tearx_email_claim is the dedupe, so a
 * retried admin action cannot email twice while a failed alert stays
 * claimable. Nothing here throws or rolls a write back, and a failure is
 * recorded as failed, never dressed up as sent.
 */
type Db = ReturnType<typeof getSupabaseServer>;

export async function sendVendorAlert(db: Db, alert: EmailAlert | null): Promise<string> {
  const result = await deliverEmailAlert(alert, {
    recipient: async (vendorAccountId) => {
      const { data } = await db.from("tearx_vendor_accounts")
        .select("email").eq("id", vendorAccountId).maybeSingle();
      return typeof data?.email === "string" && data.email ? data.email : null;
    },
    claim: async (a) => {
      const { data, error } = await db.rpc("tearx_email_claim", {
        p_dedupe_key: a.dedupeKey, p_vendor_account_id: a.vendorAccountId,
        p_kind: a.kind, p_entity_type: a.entityType, p_entity_id: a.entityId,
      });
      if (error) throw new Error(error.message);
      return typeof data === "string" ? data : null;
    },
    mark: async (id, status, errorCode) => {
      const { error } = await db.from("tearx_email_alerts").update({
        status, last_error_code: errorCode, updated_at: new Date().toISOString(),
        sent_at: status === "sent" ? new Date().toISOString() : null,
      }).eq("id", id);
      if (error) console.error("email alert mark error:", error.message);
    },
    send: sendPlainEmail,
  });
  if (result === "failed") console.warn("vendor email alert failed:", alert?.kind);
  return result;
}

/** Several alerts (a coin pool, a bulk plan) without one failure stopping
 *  the rest. Sequential on purpose: SMTP, not a blast. */
export async function sendVendorAlerts(db: Db, alerts: Array<EmailAlert | null>) {
  const results: string[] = [];
  for (const alert of alerts) results.push(await sendVendorAlert(db, alert));
  return results;
}
