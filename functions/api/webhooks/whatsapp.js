// Meta WhatsApp Cloud API webhook: /api/webhooks/whatsapp
import { applyMessageStatus, handleInboundMessage } from "../../_lib/whatsapp.js";

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
function json(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS }); }
function bytesToHex(bytes) { return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join(""); }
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
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(appSecret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody)));
  return safeEqual(bytesToHex(digest), supplied);
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  if (!env.WHATSAPP_VERIFY_TOKEN) return new Response("Webhook verification is not configured.", { status: 503 });
  if (mode === "subscribe" && safeEqual(token || "", env.WHATSAPP_VERIFY_TOKEN) && challenge) {
    return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
  return new Response("Verification failed.", { status: 403 });
}

export async function onRequestPost({ request, env, waitUntil }) {
  if (!env.WHATSAPP_APP_SECRET || !env.ORDERS_DB) return json({ error: "WhatsApp webhook is not configured." }, 503);
  const rawBody = await request.text();
  let valid = false;
  try { valid = await verifyMetaSignature(rawBody, request.headers.get("X-Hub-Signature-256") || "", env.WHATSAPP_APP_SECRET); }
  catch (error) { console.error("WhatsApp signature verification error:", error?.message || "unknown"); }
  if (!valid) return json({ error: "Invalid webhook signature." }, 401);

  let payload;
  try { payload = JSON.parse(rawBody); } catch { return json({ error: "Invalid JSON payload." }, 400); }
  if (!payload || payload.object !== "whatsapp_business_account") return json({ error: "Unsupported webhook object." }, 400);

  try {
    await env.ORDERS_DB.prepare(`
      CREATE TABLE IF NOT EXISTS whatsapp_webhook_events (
        event_hash TEXT PRIMARY KEY, event_type TEXT NOT NULL, phone_number_id TEXT,
        sender_wa_id TEXT, message_id TEXT, payload_json TEXT NOT NULL,
        received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `).run();

    const workItems = [];
    for (const entry of Array.isArray(payload.entry) ? payload.entry : []) {
      for (const change of Array.isArray(entry.changes) ? entry.changes : []) {
        const value = change.value || {};
        const phoneNumberId = value.metadata?.phone_number_id || null;
        for (const message of Array.isArray(value.messages) ? value.messages : []) {
          workItems.push({ type: "message", phoneNumberId, sender: message.from || null, id: message.id || null, value: message });
        }
        for (const status of Array.isArray(value.statuses) ? value.statuses : []) {
          workItems.push({ type: "status", phoneNumberId, sender: status.recipient_id || null, id: status.id || null, value: status });
        }
      }
    }

    const backgroundTasks = [];
    for (const item of workItems) {
      const serialized = JSON.stringify({ type: item.type, phoneNumberId: item.phoneNumberId, value: item.value });
      const hash = bytesToHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(serialized))));
      const stored = await env.ORDERS_DB.prepare(`
        INSERT OR IGNORE INTO whatsapp_webhook_events
          (event_hash, event_type, phone_number_id, sender_wa_id, message_id, payload_json)
        VALUES (?, ?, ?, ?, ?, ?)
      `).bind(hash, item.type, item.phoneNumberId, item.sender, item.id, serialized).run();
      if (!(stored?.meta?.changes > 0)) continue;
      if (item.type === "status") {
        backgroundTasks.push(applyMessageStatus(env, item.value));
      } else {
        backgroundTasks.push(handleInboundMessage(env, item.value));
      }
    }

    const work = Promise.all(backgroundTasks).catch(error => {
      console.error("WhatsApp webhook background processing failed:", error?.message || "unknown");
    });
    if (typeof waitUntil === "function") waitUntil(work); else await work;
    return json({ received: true, events_processed: backgroundTasks.length });
  } catch (error) {
    console.error("WhatsApp webhook persistence failed:", error?.message || "unknown");
    return json({ error: "Unable to store webhook event." }, 500);
  }
}
