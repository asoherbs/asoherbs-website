// Shared WhatsApp helper for Asoherbs order notifications.
// Uses the existing ORDERS_DB binding and does not alter the orders schema.

export const GRAPH_API_VERSION = "v27.0";

export function notificationsEnabled(env) {
  return String(env.WHATSAPP_NOTIFICATIONS_ENABLED || "").toLowerCase() === "true";
}

function isConfigured(env) {
  return Boolean(env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID && env.ORDERS_DB);
}

export function normalizePhone(raw) {
  if (raw == null) return null;
  const text = String(raw).trim();
  let digits = text.replace(/[^\d]/g, "");
  if (!digits) return null;
  const international = text.startsWith("+") || digits.startsWith("00");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (!international) {
    if (/^0[789]\d{9}$/.test(digits)) return "234" + digits.slice(1);
    if (/^[789]\d{9}$/.test(digits)) return "234" + digits;
    if (/^234[789]\d{9}$/.test(digits)) return digits;
    if (/^2340[789]\d{9}$/.test(digits)) return "234" + digits.slice(4);
    return null;
  }
  if (/^2340[789]\d{9}$/.test(digits)) return "234" + digits.slice(4);
  return /^\d{8,15}$/.test(digits) ? digits : null;
}

export function formatNaira(kobo) {
  return "₦" + (Number(kobo || 0) / 100).toLocaleString("en-NG", { maximumFractionDigits: 2 });
}

function cleanParam(value, fallback = "-") {
  const text = String(value == null ? "" : value).replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim();
  return (text || fallback).slice(0, 1024);
}

async function ensureColumn(db, table, column, definition) {
  const info = await db.prepare(`PRAGMA table_info(${table})`).all();
  if (!(info?.results || []).some(row => row.name === column)) {
    try {
      await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`).run();
    } catch (error) {
      // Concurrent first requests can race while adding the same migration column.
      const refreshed = await db.prepare(`PRAGMA table_info(${table})`).all();
      if (!(refreshed?.results || []).some(row => row.name === column)) throw error;
    }
  }
}

export async function ensureTable(env) {
  const db = env.ORDERS_DB;
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS whatsapp_notifications (
      ref TEXT NOT NULL,
      kind TEXT NOT NULL,
      phone TEXT,
      status TEXT NOT NULL,
      message_id TEXT,
      error TEXT,
      error_code TEXT,
      status_timestamp INTEGER,
      sent_at TEXT,
      delivered_at TEXT,
      read_at TEXT,
      failed_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (ref, kind)
    )
  `).run();
  await ensureColumn(db, "whatsapp_notifications", "error_code", "TEXT");
  await ensureColumn(db, "whatsapp_notifications", "status_timestamp", "INTEGER");
  await ensureColumn(db, "whatsapp_notifications", "sent_at", "TEXT");
  await ensureColumn(db, "whatsapp_notifications", "delivered_at", "TEXT");
  await ensureColumn(db, "whatsapp_notifications", "read_at", "TEXT");
  await ensureColumn(db, "whatsapp_notifications", "failed_at", "TEXT");

  await db.prepare(`
    CREATE TABLE IF NOT EXISTS order_delivery_details (
      order_number TEXT PRIMARY KEY,
      delivery_method TEXT,
      delivery_company TEXT,
      tracking_number TEXT,
      transport_park TEXT,
      driver_name TEXT,
      driver_phone TEXT,
      delivery_time TEXT,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `).run();
}

async function claim(env, ref, kind, phone, resend) {
  const inserted = await env.ORDERS_DB.prepare(`
    INSERT OR IGNORE INTO whatsapp_notifications (ref, kind, phone, status)
    VALUES (?, ?, ?, 'sending')
  `).bind(ref, kind, phone).run();
  if (inserted?.meta?.changes > 0) return true;
  const allowed = resend ? "('failed','sent')" : "('failed')";
  const retried = await env.ORDERS_DB.prepare(`
    UPDATE whatsapp_notifications
    SET status = 'sending', phone = ?, error = NULL, error_code = NULL,
        status_timestamp = NULL, updated_at = CURRENT_TIMESTAMP
    WHERE ref = ? AND kind = ? AND status IN ${allowed}
  `).bind(phone, ref, kind).run();
  return retried?.meta?.changes > 0;
}

async function finish(env, ref, kind, status, messageId, error, errorCode) {
  await env.ORDERS_DB.prepare(`
    UPDATE whatsapp_notifications
    SET status = ?, message_id = ?, error = ?, error_code = ?,
        sent_at = CASE WHEN ? = 'sent' THEN CURRENT_TIMESTAMP ELSE sent_at END,
        updated_at = CURRENT_TIMESTAMP
    WHERE ref = ? AND kind = ?
  `).bind(status, messageId || null, error ? String(error).slice(0, 500) : null,
    errorCode == null ? null : String(errorCode), status, ref, kind).run();

  // A very fast Meta status callback can arrive before the send response has
  // stored its message_id. Reconcile any already-persisted callback now.
  if (messageId) {
    try {
      const pending = await env.ORDERS_DB.prepare(`
        SELECT payload_json FROM whatsapp_webhook_events
        WHERE event_type = 'status' AND message_id = ? ORDER BY received_at ASC
      `).bind(messageId).all();
      for (const row of pending?.results || []) {
        try {
          const saved = JSON.parse(row.payload_json || "{}");
          if (saved.value) await applyMessageStatus(env, saved.value);
        } catch {}
      }
    } catch {
      // The webhook event table may not exist yet; the normal callback path
      // will update the row when Meta retries or sends its next status event.
    }
  }
}

async function callGraph(env, payload) {
  let response;
  try {
    response = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { "Authorization": `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...payload })
    });
  } catch {
    return { ok: false, error: "Could not connect to WhatsApp." };
  }
  let result = {};
  try { result = await response.json(); } catch {}
  if (!response.ok) return {
    ok: false,
    error: result?.error?.message || "Meta rejected the message.",
    code: result?.error?.code || null
  };
  return { ok: true, messageId: result?.messages?.[0]?.id || null };
}

export async function sendTemplateOnce(env, { ref, kind, to, template, params, resend = false, urlButtonSuffix = null }) {
  try {
    if (!isConfigured(env)) return { sent: false, skipped: true, reason: "not_configured" };
    const phone = normalizePhone(to);
    if (!phone) return { sent: false, skipped: true, reason: "invalid_phone" };
    await ensureTable(env);
    if (!(await claim(env, ref, kind, phone, resend))) return { sent: false, skipped: true, reason: "already_sent" };
    const result = await callGraph(env, {
      to: phone,
      type: "template",
      template: {
        name: template,
        language: { code: env.WHATSAPP_TEMPLATE_LANGUAGE || "en" },
        components: [
          { type: "body", parameters: (params || []).map(value => ({ type: "text", text: cleanParam(value) })) },
          // Only used once a Meta-approved template with a dynamic URL button exists.
          ...(urlButtonSuffix ? [{ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: String(urlButtonSuffix).slice(0, 200) }] }] : [])
        ]
      }
    });
    if (!result.ok) {
      await finish(env, ref, kind, "failed", null, result.error, result.code);
      return { sent: false, error: result.error, code: result.code };
    }
    await finish(env, ref, kind, "sent", result.messageId, null, null);
    return { sent: true, messageId: result.messageId };
  } catch (error) {
    console.error("WhatsApp notification error:", error?.message || "unknown");
    return { sent: false, error: "Unexpected notification error." };
  }
}

export async function sendTextOnce(env, { ref, kind, to, body }) {
  try {
    if (!isConfigured(env)) return { sent: false, skipped: true, reason: "not_configured" };
    const phone = normalizePhone(to);
    if (!phone) return { sent: false, skipped: true, reason: "invalid_phone" };
    await ensureTable(env);
    if (!(await claim(env, ref, kind, phone, false))) return { sent: false, skipped: true, reason: "already_sent" };
    const result = await callGraph(env, { to: phone, type: "text", text: { preview_url: false, body: String(body).slice(0, 4000) } });
    if (!result.ok) {
      await finish(env, ref, kind, "failed", null, result.error, result.code);
      return { sent: false, error: result.error };
    }
    await finish(env, ref, kind, "sent", result.messageId, null, null);
    return { sent: true, messageId: result.messageId };
  } catch (error) {
    console.error("WhatsApp reply error:", error?.message || "unknown");
    return { sent: false, error: "Unexpected reply error." };
  }
}

export function notifyPaymentReceived(env, order) {
  return sendTemplateOnce(env, {
    ref: order.order_number, kind: "payment_received", to: order.customer_phone,
    template: "payment_received",
    params: [order.customer_name, formatNaira(order.amount_paid), order.order_number]
  });
}

function deliverySummary(details, deliveryTime) {
  const parts = [];
  const method = String(details?.delivery_method || "").toLowerCase();
  if (method === "courier") {
    if (details.delivery_company) parts.push(`Courier: ${details.delivery_company}`);
    if (details.tracking_number) parts.push(`Tracking number: ${details.tracking_number}`);
  } else if (method === "registered_park") {
    if (details.transport_park) parts.push(`Transport park: ${details.transport_park}`);
    if (details.driver_name) parts.push(`Driver: ${details.driver_name}`);
    if (details.driver_phone) parts.push(`Driver contact: ${details.driver_phone}`);
  } else if (method === "direct_delivery") {
    if (details.driver_name) parts.push(`Delivery contact: ${details.driver_name}`);
    if (details.driver_phone) parts.push(`Contact number: ${details.driver_phone}`);
  } else {
    if (details.delivery_company) parts.push(`Delivery partner: ${details.delivery_company}`);
    if (details.transport_park) parts.push(`Transport park: ${details.transport_park}`);
    if (details.tracking_number) parts.push(`Tracking number: ${details.tracking_number}`);
    if (details.driver_name) parts.push(`Driver: ${details.driver_name}`);
    if (details.driver_phone) parts.push(`Contact: ${details.driver_phone}`);
  }
  const eta = deliveryTime || details?.delivery_time || "3-7 working days";
  return [eta, ...parts].filter(Boolean).join(". ");
}

function deliveryMethodLabel(details) {
  const method = String(details?.delivery_method || "").toLowerCase();
  return ({
    courier: "Courier",
    registered_park: "Registered motor park",
    direct_delivery: "Direct delivery",
    other: "Other delivery arrangement"
  })[method] || "Delivery service";
}

function dispatchContactDetails(details) {
  const method = String(details?.delivery_method || "").toLowerCase();
  const parts = [];
  if (method === "courier") {
    if (details?.delivery_company) parts.push(`Courier: ${details.delivery_company}`);
    if (details?.tracking_number) parts.push(`Courier tracking number: ${details.tracking_number}`);
  } else if (method === "registered_park") {
    if (details?.transport_park) parts.push(`Transport park: ${details.transport_park}`);
    if (details?.driver_name) parts.push(`Driver: ${details.driver_name}`);
    if (details?.driver_phone) parts.push(`Driver contact: ${details.driver_phone}`);
  } else if (method === "direct_delivery") {
    if (details?.driver_name) parts.push(`Delivery contact: ${details.driver_name}`);
    if (details?.driver_phone) parts.push(`Contact: ${details.driver_phone}`);
  } else {
    if (details?.delivery_company) parts.push(`Delivery partner: ${details.delivery_company}`);
    if (details?.transport_park) parts.push(`Transport park: ${details.transport_park}`);
    if (details?.tracking_number) parts.push(`Tracking number: ${details.tracking_number}`);
    if (details?.driver_name) parts.push(`Driver: ${details.driver_name}`);
    if (details?.driver_phone) parts.push(`Contact: ${details.driver_phone}`);
  }
  return parts.join(". ") || "Please contact Asoherbs for delivery assistance.";
}

function trackingButtonToken(trackingUrl) {
  try {
    const url = new URL(trackingUrl);
    return url.searchParams.get("token") || null;
  } catch {
    return null;
  }
}

export function notifyShipped(env, order, deliveryTime, deliveryDetails, resend, trackingUrl) {
  // Meta's approved URL-button format expects only the dynamic suffix/token;
  // the static https://asoherbs.com/track-order/?token= prefix is in the template.
  const token = trackingButtonToken(trackingUrl);
  if (!token) return Promise.resolve({ sent: false, skipped: true, reason: "tracking_token_missing" });
  return sendTemplateOnce(env, {
    ref: order.order_number, kind: "order_shipped", to: order.customer_phone,
    template: "order_shipped_tracking",
    params: [
      order.customer_name,
      order.order_number,
      deliveryMethodLabel(deliveryDetails),
      order.delivery_city || "-",
      deliveryTime || deliveryDetails?.delivery_time || "3-7 working days",
      dispatchContactDetails(deliveryDetails)
    ],
    resend,
    urlButtonSuffix: token
  });
}

export function notifyDelivered(env, order, resend) {
  return sendTemplateOnce(env, {
    ref: order.order_number, kind: "order_delivered", to: order.customer_phone,
    template: "order_delivered", params: [order.customer_name, order.order_number], resend
  });
}

function describeOrder(order) {
  const first = String(order.customer_name || "").trim().split(/\s+/)[0] || "there";
  const num = order.order_number;
  if (order.payment_status !== "paid") {
    return `Hello ${first}, we have not yet confirmed payment for order ${num}. If you have paid, contact info@asoherbs.com and we will check it.`;
  }
  const status = String(order.fulfillment_status || "pending").toLowerCase();
  if (status === "delivered") {
    return `Hello ${first}, order ${num} has been marked as delivered. If anything is wrong, reply here or email info@asoherbs.com.`;
  }
  if (status === "shipped") {
    const detail = deliverySummary(order, order.delivery_time);
    return `Hello ${first}, order ${num} has been dispatched${order.delivery_city ? ` to ${order.delivery_city}` : ""}. ` +
      (detail ? `Delivery details: ${detail}. ` : "") +
      `For help, reply here or email info@asoherbs.com.`;
  }
  return `Hello ${first}, payment for order ${num} is confirmed and we are preparing it. We will message you when it ships.`;
}

async function findOrderByOriginalMessage(env, originalMessageId) {
  if (!originalMessageId) return null;
  await ensureTable(env);
  const row = await env.ORDERS_DB.prepare(`
    SELECT o.order_number, o.customer_name, o.customer_phone, o.delivery_city,
           o.payment_status, o.fulfillment_status, o.tracking_number,
           d.delivery_method, d.delivery_company, d.tracking_number AS detail_tracking_number,
           d.transport_park, d.driver_name, d.driver_phone, d.delivery_time
    FROM whatsapp_notifications n
    JOIN orders o ON o.order_number = n.ref
    LEFT JOIN order_delivery_details d ON d.order_number = o.order_number
    WHERE n.message_id = ? AND n.kind IN ('payment_received','order_shipped','order_delivered')
    LIMIT 1
  `).bind(originalMessageId).first();
  if (row && row.detail_tracking_number) row.tracking_number = row.detail_tracking_number;
  return row || null;
}

export async function handleInboundMessage(env, message) {
  try {
    if (!message || !message.id || !message.from) return;
    const tapped = String(
      (message.type === "button" && (message.button?.text || message.button?.payload)) ||
      (message.type === "interactive" && (message.interactive?.button_reply?.title || message.interactive?.button_reply?.id)) || ""
    ).trim().toLowerCase();
    if (!tapped) return;

    if (tapped === "track shipment") {
      const originalMessageId = message.context?.id || null;
      const order = await findOrderByOriginalMessage(env, originalMessageId);
      const body = order
        ? describeOrder(order)
        : "We could not identify the exact order linked to this tracking request. Please reply with your Asoherbs order number or email info@asoherbs.com for assistance.";
      await sendTextOnce(env, { ref: message.id, kind: "auto_reply_track", to: message.from, body });
    } else if (tapped === "leave a review") {
      await sendTextOnce(env, {
        ref: message.id, kind: "auto_reply_review", to: message.from,
        body: "Thank you for choosing Asoherbs! We would love to hear about your experience. Tap here to leave your review:\nhttps://asoherbs.com/reviews/"
      });
    }
  } catch (error) {
    console.error("WhatsApp inbound handling error:", error?.message || "unknown");
  }
}

// Apply Meta's asynchronous message status callback to the exact message row.
// Older/out-of-order callbacks cannot downgrade a later delivered/read status.
export async function applyMessageStatus(env, statusEvent) {
  const messageId = statusEvent?.id;
  const status = String(statusEvent?.status || "").toLowerCase();
  const timestamp = Number(statusEvent?.timestamp || 0);
  if (!messageId || !["sent", "delivered", "read", "failed"].includes(status)) return;
  await ensureTable(env);
  const current = await env.ORDERS_DB.prepare(`
    SELECT status, status_timestamp FROM whatsapp_notifications WHERE message_id = ? LIMIT 1
  `).bind(messageId).first();
  if (!current) return;

  const rank = { sending: 0, sent: 1, delivered: 2, read: 3, failed: -1 };
  const currentStatus = String(current.status || "sending").toLowerCase();
  const currentTs = Number(current.status_timestamp || 0);
  if (timestamp && currentTs && timestamp < currentTs) return;
  if (status === "failed" && ["delivered", "read"].includes(currentStatus)) return;
  if (status !== "failed" && rank[status] < rank[currentStatus]) return;

  const errors = Array.isArray(statusEvent.errors) ? statusEvent.errors : [];
  const firstError = errors[0] || {};
  const errorText = firstError.error_data?.details || firstError.message || firstError.title || null;
  const errorCode = firstError.code == null ? null : String(firstError.code);
  const eventDate = timestamp ? new Date(timestamp * 1000).toISOString() : new Date().toISOString();
  await env.ORDERS_DB.prepare(`
    UPDATE whatsapp_notifications
    SET status = ?, status_timestamp = ?,
        delivered_at = CASE WHEN ? = 'delivered' THEN ? ELSE delivered_at END,
        read_at = CASE WHEN ? = 'read' THEN ? ELSE read_at END,
        failed_at = CASE WHEN ? = 'failed' THEN ? ELSE failed_at END,
        error = CASE WHEN ? = 'failed' THEN ? ELSE error END,
        error_code = CASE WHEN ? = 'failed' THEN ? ELSE error_code END,
        updated_at = CURRENT_TIMESTAMP
    WHERE message_id = ?
  `).bind(status, timestamp || null,
    status, eventDate, status, eventDate, status, eventDate,
    status, errorText ? String(errorText).slice(0, 500) : "Delivery failed",
    status, errorCode, messageId).run();
}
