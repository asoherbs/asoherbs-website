// Private admin endpoint: send a test admin-alert email.
// Use after setting RESEND_API_KEY to confirm alerts arrive.
// Guarded by /api/admin/_middleware.js (Cloudflare Access) plus the
// same endpoint-level check as whatsapp-test.js.
import { sendAdminTestEmail } from "../../_lib/admin-email.js";

const ADMIN_EMAIL = "bukola@asoherbs.com";
const COOKIE_NAME = "__Host-aso_admin";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store", "Pragma": "no-cache"
  }});
}
function fromBase64Url(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded + "=".repeat((4 - padded.length % 4) % 4));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
async function verifyLegacyAdmin(request, secret) {
  if (!secret) return false;
  const cookie = (request.headers.get("Cookie") || "").split(";").map(x => x.trim())
    .find(x => x.startsWith(COOKIE_NAME + "="));
  if (!cookie) return false;
  try {
    const parts = cookie.slice(COOKIE_NAME.length + 1).split(".");
    if (parts.length !== 2) return false;
    const [payloadPart, signaturePart] = parts;
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify("HMAC", key, fromBase64Url(signaturePart),
      new TextEncoder().encode(payloadPart));
    if (!valid) return false;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(payloadPart)));
    const now = Math.floor(Date.now() / 1000);
    return payload.sub === ADMIN_EMAIL && Number.isInteger(payload.iat) &&
      Number.isInteger(payload.exp) && payload.iat <= now && payload.exp > now &&
      payload.exp - payload.iat <= 8 * 60 * 60;
  } catch { return false; }
}

export async function onRequestPost({ request, env, data }) {
  const accessVerified = Boolean(data && data.adminEmail === ADMIN_EMAIL);
  if (!accessVerified && !(await verifyLegacyAdmin(request, env.ADMIN_PASSWORD_HASH))) {
    return json({ error: "Administrator sign-in required." }, 401);
  }
  if (!env.RESEND_API_KEY) {
    return json({
      error: "RESEND_API_KEY is not set in Cloudflare Pages variables yet.",
      configured: false
    }, 503);
  }

  const result = await sendAdminTestEmail(env);
  if (!result.sent) {
    return json({
      error: result.error || "Test email could not be sent.",
      configured: true
    }, 502);
  }
  return json({
    success: true,
    message_id: result.id,
    recipient: env.ADMIN_ALERT_EMAIL || ADMIN_EMAIL,
    message: "Test email sent. Check the inbox (and spam folder)."
  });
}
