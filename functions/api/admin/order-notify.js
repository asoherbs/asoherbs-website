// Private admin endpoint: save delivery details and mark an order shipped/delivered.
// Route: /api/admin/order-notify
import { ensureTable, notificationsEnabled, notifyShipped, notifyDelivered } from "../../_lib/whatsapp.js";

const ADMIN_EMAIL = "bukola@asoherbs.com";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: {
    "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Pragma": "no-cache"
  }});
}
function clean(value, max) {
  return String(value == null ? "" : value).replace(/[\r\n\t]+/g, " ").trim().slice(0, max);
}
const COOKIE_NAME = "__Host-aso_admin";
function fromBase64Url(value) { const padded=value.replace(/-/g,"+").replace(/_/g,"/"); const raw=atob(padded+"=".repeat((4-(padded.length%4))%4)); return Uint8Array.from(raw,c=>c.charCodeAt(0)); }
async function authorized(request, env, data) {
  if (data && String(data.adminEmail || "").toLowerCase() === ADMIN_EMAIL) return true;
  if (!env.ADMIN_PASSWORD_HASH) return false;
  const cookie=(request.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(COOKIE_NAME+"="));
  if(!cookie)return false;
  try { const parts=cookie.slice(COOKIE_NAME.length+1).split("."); if(parts.length!==2)return false; const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(env.ADMIN_PASSWORD_HASH),{name:"HMAC",hash:"SHA-256"},false,["verify"]); const valid=await crypto.subtle.verify("HMAC",key,fromBase64Url(parts[1]),new TextEncoder().encode(parts[0])); if(!valid)return false; const payload=JSON.parse(new TextDecoder().decode(fromBase64Url(parts[0]))); const now=Math.floor(Date.now()/1000); return payload.sub===ADMIN_EMAIL&&Number.isInteger(payload.iat)&&Number.isInteger(payload.exp)&&payload.iat<=now&&payload.exp>now&&payload.exp-payload.iat<=8*60*60; } catch { return false; }
}
function validOrderNumber(value) {
  return /^ASO-[A-Za-z0-9-]{6,50}$/.test(value);
}

export async function onRequestGet({ request, env, data }) {
  if (!(await authorized(request, env, data))) return json({ error: "Administrator sign-in required." }, 401);
  if (!env.ORDERS_DB) return json({ error: "Order database is not configured." }, 503);
  const orderNumber = clean(new URL(request.url).searchParams.get("order_number"), 60);
  if (!validOrderNumber(orderNumber)) return json({ error: "A valid order number is required." }, 400);
  await ensureTable(env);
  const delivery = await env.ORDERS_DB.prepare(`SELECT * FROM order_delivery_details WHERE order_number = ?`).bind(orderNumber).first();
const notifications = await env.ORDERS_DB.prepare(`
  SELECT ref, kind, phone, status, message_id,
         error_code AS error, error_code,
         status_timestamp, sent_at, delivered_at, read_at, failed_at, created_at, updated_at
  FROM whatsapp_notifications WHERE ref = ? ORDER BY created_at DESC
`).bind(orderNumber).all();
  return json({ success: true, order_number: orderNumber, delivery: delivery || null, notifications: notifications?.results || [] });
}

export async function onRequestPost({ request, env, data }) {
  if (!(await authorized(request, env, data))) return json({ error: "Administrator sign-in required." }, 401);
  if (!env.ORDERS_DB) return json({ error: "Order database is not configured." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid request body." }, 400); }

  const orderNumber = clean(body?.order_number, 60);
  const action = body?.action;
  if (!validOrderNumber(orderNumber)) return json({ error: "Invalid order number." }, 400);
  if (!["shipped", "delivered", "tracking_link"].includes(action)) return json({ error: "Action must be shipped, delivered or tracking_link." }, 400);

  const order = await env.ORDERS_DB.prepare(`
    SELECT order_number, customer_name, customer_phone, delivery_city,
           payment_status, fulfillment_status, tracking_number
    FROM orders WHERE order_number = ? LIMIT 1
  `).bind(orderNumber).first();
  if (!order) return json({ error: "Order not found." }, 404);
  if (order.payment_status !== "paid") return json({ error: "Only paid orders can be marked " + action + "." }, 400);
  const siteOrigin = new URL(request.url).origin;   // staging link on staging, live link on live

  if (action === "tracking_link") {
    // Return the same order-specific private link on every request. The token is
    // deterministically derived with a server-side secret; only its hash is stored.
    const rawToken = await stableTrackingToken(env, orderNumber);
    if (!rawToken) return json({ error: "Tracking links are not configured. Add the TRACKING_TOKEN_SECRET production secret (at least 32 characters)." }, 503);
    await saveTrackingToken(env, orderNumber, rawToken);
    return json({ success: true, order_number: orderNumber, tracking_url: `${siteOrigin}/track-order/?token=${rawToken}`, note: "This is the stable private tracking link for this order." });
  }
  if (action === "shipped" && order.fulfillment_status === "delivered") return json({ error: "This order is already marked delivered." }, 400);

  let delivery = null;
  let trackingUrl = null;
  const deliveryTime = clean(body?.delivery_time, 80) || "3-7 working days";
  if (action === "shipped") {
    const method = clean(body?.delivery_method, 30).toLowerCase().replace(/[ -]+/g, "_");
    if (!["courier", "registered_park", "direct_delivery", "other"].includes(method)) {
      return json({ error: "Select a valid delivery method." }, 400);
    }
    delivery = {
      delivery_method: method,
      delivery_company: clean(body?.delivery_company, 120),
      tracking_number: clean(body?.tracking_number, 120),
      transport_park: clean(body?.transport_park, 160),
      driver_name: clean(body?.driver_name, 120),
      driver_phone: clean(body?.driver_phone, 40),
      delivery_time: deliveryTime
    };
    if (delivery.driver_phone && !/^\+?[0-9 ()-]{7,25}$/.test(delivery.driver_phone)) {
      return json({ error: "Enter a valid driver contact number or leave it blank." }, 400);
    }
    await ensureTable(env);
    // Derive the same high-entropy bearer token for this order on every dispatch
    // attempt. This prevents retries or delivery-detail edits from invalidating
    // a tracking URL already sent to the customer. Only the token hash is stored.
    const rawToken = await stableTrackingToken(env, orderNumber);
    if (!rawToken) return json({ error: "Tracking links are not configured. Add the TRACKING_TOKEN_SECRET production secret (at least 32 characters)." }, 503);
    await saveTrackingToken(env, orderNumber, rawToken);
    trackingUrl = `${siteOrigin}/track-order/?token=${rawToken}`;
    await env.ORDERS_DB.prepare(`
      INSERT INTO order_delivery_details
        (order_number, delivery_method, delivery_company, tracking_number, transport_park, driver_name, driver_phone, delivery_time, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(order_number) DO UPDATE SET
        delivery_method = excluded.delivery_method,
        delivery_company = excluded.delivery_company,
        tracking_number = excluded.tracking_number,
        transport_park = excluded.transport_park,
        driver_name = excluded.driver_name,
        driver_phone = excluded.driver_phone,
        delivery_time = excluded.delivery_time,
        updated_at = CURRENT_TIMESTAMP
    `).bind(orderNumber, delivery.delivery_method, delivery.delivery_company, delivery.tracking_number,
      delivery.transport_park, delivery.driver_name, delivery.driver_phone, delivery.delivery_time).run();

    // Preserve the legacy orders.tracking_number field for existing dashboard integrations.
    await env.ORDERS_DB.prepare(`
      UPDATE orders SET fulfillment_status = 'shipped',
        tracking_number = CASE WHEN ? <> '' THEN ? ELSE tracking_number END,
        updated_at = CURRENT_TIMESTAMP WHERE order_number = ?
    `).bind(delivery.tracking_number, delivery.tracking_number, orderNumber).run();
    if (delivery.tracking_number) order.tracking_number = delivery.tracking_number;
    await addHistory(env, orderNumber, "shipped", `Dispatch method: ${delivery.delivery_method}; ETA: ${deliveryTime}`);
  } else {
    await env.ORDERS_DB.prepare(`UPDATE orders SET fulfillment_status = 'delivered', updated_at = CURRENT_TIMESTAMP WHERE order_number = ?`)
      .bind(orderNumber).run();
    await addHistory(env, orderNumber, "delivered", "Order marked delivered by administrator.");
  }
  order.fulfillment_status = action;

  let whatsapp = { sent: false, skipped: true, reason: "not_requested" };
  if (body?.notify !== false) {
    if (!notificationsEnabled(env)) whatsapp = { sent: false, skipped: true, reason: "disabled" };
    else {
      const resend = body?.resend === true;
      whatsapp = action === "shipped"
        ? await notifyShipped(env, order, deliveryTime, delivery, resend, trackingUrl)
        : await notifyDelivered(env, order, resend);
    }
  }
  return json({
    success: true, order_number: orderNumber, fulfillment_status: action,
    delivery, tracking_url: trackingUrl, whatsapp: { sent: Boolean(whatsapp.sent), message_id: whatsapp.messageId || null,
      reason: whatsapp.reason || null, error: whatsapp.error || null }
  });
}

async function saveTrackingToken(env, orderNumber, rawToken) {
  await env.ORDERS_DB.prepare(`CREATE TABLE IF NOT EXISTS order_tracking_tokens (order_number TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, revoked_at TEXT)`).run();
  await env.ORDERS_DB.prepare(`INSERT INTO order_tracking_tokens(order_number,token_hash,revoked_at) VALUES(?,?,NULL) ON CONFLICT(order_number) DO UPDATE SET token_hash=excluded.token_hash,created_at=CURRENT_TIMESTAMP,revoked_at=NULL`).bind(orderNumber, await sha256(rawToken)).run();
}
async function stableTrackingToken(env, orderNumber) {
  const secret = String(env.TRACKING_TOKEN_SECRET || "");
  if (secret.length < 32) return null;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`asoherbs-order-tracking:v1:${orderNumber}`));
  return [...new Uint8Array(signature)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
async function addHistory(env, orderNumber, status, note) {
  try { await env.ORDERS_DB.prepare(`INSERT INTO order_status_history (order_number, status, note) VALUES (?, ?, ?)`).bind(orderNumber, status, note).run(); }
  catch (error) { console.error("Status history not recorded:", error?.message || "unknown"); }
}
async function sha256(value) { const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)); return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join(""); }
