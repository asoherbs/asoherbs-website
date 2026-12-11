// Meta WhatsApp Cloud API webhook.
// Route: /api/webhooks/whatsapp
//
// Required Cloudflare Pages production secrets:
//   WHATSAPP_VERIFY_TOKEN  - a private random string entered in Meta webhook setup
//   WHATSAPP_APP_SECRET    - Meta App Secret (used to verify X-Hub-Signature-256)
//
// Uses the existing ORDERS_DB D1 binding. It creates a separate event table and
// does not modify the existing orders table or checkout/payment code.

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

function bytesToHex(bytes) {
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function verifyMetaSignature(rawBody, signatureHeader, appSecret) {
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;
  const supplied = signatureHeader.slice(7).toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(supplied)) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const digest = new Uint8Array(await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(rawBody)
  ));
  return safeEqual(bytesToHex(digest), supplied);
}

function extractFirstEvent(payload) {
  const entry = Array.isArray(payload.entry) ? payload.entry : [];
  for (const item of entry) {
    const changes = Array.isArray(item.changes) ? item.changes : [];
    for (const change of changes) {
      const value = change.value || {};
      const message = Array.isArray(value.messages) ? value.messages[0] : null;
      const status = Array.isArray(value.statuses) ? value.statuses[0] : null;
      return {
        eventType: message ? "message" : status ? "status" : String(change.field || "change"),
        phoneNumberId: value.metadata?.phone_number_id || null,
        senderWaId: message?.from || status?.recipient_id || null,
        messageId: message?.id || status?.id || null
      };
    }
  }
  return { eventType: String(payload.object || "unknown"), phoneNumberId: null, senderWaId: null, messageId: null };
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  if (!env.WHATSAPP_VERIFY_TOKEN) {
    return new Response("Webhook verification is not configured.", { status: 503 });
  }

  if (mode === "subscribe" && safeEqual(token || "", env.WHATSAPP_VERIFY_TOKEN) && challenge) {
    return new Response(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
    });
  }

  return new Response("Verification failed.", { status: 403 });
}

export async function onRequestPost({ request, env }) {
  if (!env.WHATSAPP_APP_SECRET || !env.ORDERS_DB) {
    return json({ error: "WhatsApp webhook is not configured." }, 503);
  }

  // Verify the exact raw request body before parsing it.
  const rawBody = await request.text();
  let signatureValid = false;
  try {
    signatureValid = await verifyMetaSignature(
      rawBody,
      request.headers.get("X-Hub-Signature-256") || "",
      env.WHATSAPP_APP_SECRET
    );
  } catch (error) {
    console.error("WhatsApp signature verification error:", error?.message || "unknown");
  }
  if (!signatureValid) return json({ error: "Invalid webhook signature." }, 401);

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json({ error: "Invalid JSON payload." }, 400);
  }

  if (!payload || payload.object !== "whatsapp_business_account") {
    return json({ error: "Unsupported webhook object." }, 400);
  }

  try {
    await env.ORDERS_DB.prepare(`
      CREATE TABLE IF NOT EXISTS whatsapp_webhook_events (
        event_hash TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        phone_number_id TEXT,
        sender_wa_id TEXT,
        message_id TEXT,
        payload_json TEXT NOT NULL,
        received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `).run();

    const event = extractFirstEvent(payload);
    const digest = new Uint8Array(await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(rawBody)
    ));
    const eventHash = bytesToHex(digest);

    await env.ORDERS_DB.prepare(`
      INSERT OR IGNORE INTO whatsapp_webhook_events
        (event_hash, event_type, phone_number_id, sender_wa_id, message_id, payload_json)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(
      eventHash,
      event.eventType,
      event.phoneNumberId,
      event.senderWaId,
      event.messageId,
      rawBody
    ).run();

    // Meta expects a prompt 200 response. Message handling/replies can be added
    // as a separate step after confirming webhook delivery and event storage.
    return json({ received: true });
  } catch (error) {
    console.error("WhatsApp webhook persistence failed:", error?.message || "unknown");
    return json({ error: "Unable to store webhook event." }, 500);
  }
}
