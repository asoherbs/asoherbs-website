// Private admin endpoint for sending WhatsApp text messages.
// Text messages require an active 24-hour customer-service window.
const ADMIN_EMAIL = "bukola@asoherbs.com";
const COOKIE_NAME = "__Host-aso_admin";
const GRAPH_API_VERSION = "v27.0";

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
  if (!env.WHATSAPP_ACCESS_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID) {
    return json({ error: "WhatsApp sending is not fully configured in Production." }, 503);
  }

  let body;
  try { body = await request.json(); }
  catch { return json({ error: "Invalid request body." }, 400); }

  const to = String(body?.to || "").replace(/[^\d]/g, "");
  const message = String(body?.message || "").trim();
  if (!/^\d{8,15}$/.test(to)) {
    return json({ error: "Enter a WhatsApp number with country code, using digits only." }, 400);
  }
  if (!message || message.length > 4096) {
    return json({ error: "Message must contain 1 to 4096 characters." }, 400);
  }
  if (body?.confirmConsent !== true) {
    return json({ error: "Confirm that the recipient agreed to receive this message." }, 400);
  }

  let response;
  try {
    response = await fetch(
      `https://graph.facebook.com/${GRAPH_API_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "text",
          text: { preview_url: false, body: message }
        })
      }
    );
  } catch (error) {
    console.error("WhatsApp Graph API request failed:", error?.message || "unknown");
    return json({ error: "Could not connect to WhatsApp. Please try again." }, 502);
  }

  let result = {};
  try { result = await response.json(); } catch {}
  if (!response.ok) {
    console.error("WhatsApp send rejected:", result?.error?.code || "unknown",
      result?.error?.message || "unknown");
    return json({
      error: result?.error?.message || "Meta rejected the WhatsApp message.",
      meta_code: result?.error?.code || null
    }, response.status >= 400 && response.status < 500 ? 400 : 502);
  }
  return json({
    success: true,
    message_id: result?.messages?.[0]?.id || null,
    recipient: to,
    message: "WhatsApp accepted the message for delivery."
  });
}
