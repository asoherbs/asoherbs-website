import { releasePointsForDeliveredOrder, voidPointsForOrder } from "../../_lib/rewards.js";

const ADMIN_EMAIL = "bukola@asoherbs.com";
const COOKIE_NAME = "__Host-aso_admin";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Pragma": "no-cache"
    }
  });
}

function fromBase64Url(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded + "=".repeat((4 - padded.length % 4) % 4));
  return Uint8Array.from(raw, character => character.charCodeAt(0));
}

async function verifySignature(part, signature, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );

  return crypto.subtle.verify(
    "HMAC",
    key,
    signature,
    new TextEncoder().encode(part)
  );
}

async function authenticate(request, env) {
  if (!env.ADMIN_PASSWORD_HASH) return false;

  const cookieHeader = request.headers.get("Cookie") || "";
  const cookie = cookieHeader
    .split(";")
    .map(item => item.trim())
    .find(item => item.startsWith(COOKIE_NAME + "="));

  if (!cookie) return false;

  try {
    const token = cookie.slice(COOKIE_NAME.length + 1);
    const parts = token.split(".");

    if (parts.length !== 2) return false;

    const [payloadPart, signaturePart] = parts;

    const valid = await verifySignature(
      payloadPart,
      fromBase64Url(signaturePart),
      env.ADMIN_PASSWORD_HASH
    );

    if (!valid) return false;

    const payload = JSON.parse(
      new TextDecoder().decode(fromBase64Url(payloadPart))
    );

    const now = Math.floor(Date.now() / 1000);

    return (
      payload.sub === ADMIN_EMAIL &&
      Number.isInteger(payload.iat) &&
      Number.isInteger(payload.exp) &&
      payload.iat <= now &&
      payload.exp > now &&
      payload.exp - payload.iat <= 8 * 60 * 60
    );
  } catch {
    return false;
  }
}

export async function onRequestGet({ request, env, data }) {
  // data.adminEmail is set by _middleware.js only after a valid Cloudflare Access token.
  const accessVerified = Boolean(data && data.adminEmail);
  if (!accessVerified && !(await authenticate(request, env))) {
    return json({ error: "Please sign in to access orders." }, 401);
  }

  if (!env.ORDERS_DB) {
    return json({ error: "Order database is not configured." }, 503);
  }

  try {
    const url = new URL(request.url);
    const requestedLimit = Number(url.searchParams.get("limit") || 50);
    const limit = Number.isInteger(requestedLimit)
      ? Math.min(Math.max(requestedLimit, 1), 100)
      : 50;

    const search = (url.searchParams.get("search") || "").trim().slice(0, 100);

    let orders;

    if (search) {
      const term = `%${search}%`;

      orders = await env.ORDERS_DB.prepare(`
        SELECT
          id,
          order_number,
          paystack_reference,
          customer_name,
          customer_email,
          customer_phone,
          product_name,
          quantity,
          amount_expected,
          amount_paid,
          currency,
          payment_status,
          fulfillment_status,
          delivery_address,
          delivery_city,
          delivery_state,
          delivery_landmark,
          delivery_instructions,
          tracking_number,
          created_at,
          updated_at
        FROM orders
        WHERE order_number LIKE ?
           OR customer_name LIKE ?
           OR customer_email LIKE ?
           OR customer_phone LIKE ?
        ORDER BY created_at DESC
        LIMIT ?
      `).bind(term, term, term, term, limit).all();
    } else {
      orders = await env.ORDERS_DB.prepare(`
        SELECT
          id,
          order_number,
          paystack_reference,
          customer_name,
          customer_email,
          customer_phone,
          product_name,
          quantity,
          amount_expected,
          amount_paid,
          currency,
          payment_status,
          fulfillment_status,
          delivery_address,
          delivery_city,
          delivery_state,
          delivery_landmark,
          delivery_instructions,
          tracking_number,
          created_at,
          updated_at
        FROM orders
        ORDER BY created_at DESC
        LIMIT ?
      `).bind(limit).all();
    }

    const summary = await env.ORDERS_DB.prepare(`
      SELECT
        COUNT(*) AS total_orders,
        SUM(CASE WHEN payment_status = 'paid' THEN 1 ELSE 0 END) AS paid_orders,
        SUM(CASE WHEN payment_status = 'pending' THEN 1 ELSE 0 END) AS pending_payments,
        SUM(CASE WHEN payment_status = 'paid' THEN amount_paid ELSE 0 END) AS total_revenue
      FROM orders
    `).first();

    return json({
      success: true,
      orders: orders.results || [],
      summary: {
        total_orders: Number(summary?.total_orders || 0),
        paid_orders: Number(summary?.paid_orders || 0),
        pending_payments: Number(summary?.pending_payments || 0),
        total_revenue: Number(summary?.total_revenue || 0)
      }
    });

  } catch (error) {
    return json({ error: "Unable to retrieve orders right now." }, 500);
  }
}


const FULFILMENT_STATUSES = [
  "pending",
  "processing",
  "ready_for_dispatch",
  "shipped",
  "delivered",
  "cancelled"
];

export async function onRequestPost({ request, env, data }) {
  const accessVerified = Boolean(data && data.adminEmail);
  if (!accessVerified && !(await authenticate(request, env))) {
    return json({ error: "Please sign in to update orders." }, 401);
  }
  if (!env.ORDERS_DB) return json({ error: "Order database is not configured." }, 503);

  try {
    const body = await request.json();
    const orderNumber = String(body.order_number || "").trim().slice(0, 80);
    const status = String(body.fulfillment_status || "").trim().toLowerCase();
    const note = String(body.note || "").trim().slice(0, 500);
    if (!orderNumber || !FULFILMENT_STATUSES.includes(status)) {
      return json({ error: "A valid order number and fulfilment status are required." }, 400);
    }

    const order = await env.ORDERS_DB.prepare(
      "SELECT order_number, payment_status, fulfillment_status FROM orders WHERE order_number = ?"
    ).bind(orderNumber).first();
    if (!order) return json({ error: "Order not found." }, 404);

    const current = String(order.fulfillment_status || "pending").toLowerCase();
    if ((status === "shipped" || status === "delivered") && order.payment_status !== "paid") {
      return json({ error: "Only paid orders can be marked shipped or delivered." }, 409);
    }
    if (status === "delivered" && !["shipped", "delivered"].includes(current)) {
      return json({ error: "An order must be shipped before it can be marked delivered." }, 409);
    }
    if (current === status) {
      return json({ success: true, unchanged: true, fulfillment_status: status, message: "The order already has this status." });
    }

    await env.ORDERS_DB.batch([
      env.ORDERS_DB.prepare(
        "UPDATE orders SET fulfillment_status = ?, updated_at = CURRENT_TIMESTAMP WHERE order_number = ?"
      ).bind(status, orderNumber),
      env.ORDERS_DB.prepare(
        "INSERT INTO order_status_history (order_number, status, note) VALUES (?, ?, ?)"
      ).bind(orderNumber, status, note || ("Fulfilment status changed from " + current + " to " + status + " by administrator."))
    ]);

    let rewards = null;
    try {
      if (status === "delivered") rewards = await releasePointsForDeliveredOrder(env, orderNumber);
      if (status === "cancelled") rewards = await voidPointsForOrder(env, orderNumber, "Order cancelled by admin");
    } catch (e) { console.error("Rewards release failed:", e?.message || "unknown"); }
    return json({ success: true, order_number: orderNumber, previous_status: current, fulfillment_status: status, rewards });
  } catch (error) {
    return json({ error: "Unable to update fulfilment status." }, 500);
  }
}
