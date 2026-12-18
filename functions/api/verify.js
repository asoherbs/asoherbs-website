import { notificationsEnabled, notifyPaymentReceived } from "../_lib/whatsapp.js";
const ALLOWED_ORIGINS = [
  "https://asoherbs.com",
  "https://www.asoherbs.com"
];

// Staging only: the Preview environment sets PREVIEW_ALLOWED_ORIGIN to its own
// https://<name>.pages.dev address so test checkout can run there. It is never set
// in Production, so Production behaviour is unchanged.
function originAllowed(origin, env) {
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  const extra = String((env && env.PREVIEW_ALLOWED_ORIGIN) || "").trim();
  return Boolean(extra) && /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.pages\.dev$/.test(extra) && origin === extra;
}

function json(data, status = 200, origin = "") {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Vary": "Origin"
  };

  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
  }

  return new Response(JSON.stringify(data), { status, headers });
}

export async function onRequestOptions({ request, env }) {
  const origin = request.headers.get("Origin") || "";

  if (!originAllowed(origin, env)) {
    return new Response(null, { status: 403 });
  }

  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin"
    }
  });
}

export async function onRequestPost({ request, env, waitUntil }) {
  const origin = request.headers.get("Origin") || "";

  if (!originAllowed(origin, env)) {
    return json({ error: "Origin not allowed." }, 403);
  }

  if (!env.PAYSTACK_SECRET_KEY || !env.ORDERS_DB) {
    return json({
      error: "Payment verification or order-recording service is not configured."
    }, 500, origin);
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid request." }, 400, origin);
  }

  const reference = String(body.reference || "").trim();

  if (!/^ASO-[0-9a-f-]{36}$/i.test(reference)) {
    return json({ error: "Invalid transaction reference." }, 400, origin);
  }

  try {
    // Verify the transaction directly with Paystack.
    const response = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: {
          Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`
        }
      }
    );

    const result = await response.json();

    if (!response.ok || !result.status || !result.data) {
      return json({
        error: "Unable to verify this transaction."
      }, 502, origin);
    }

    const transaction = result.data;
    const metadata = transaction.metadata || {};

    if (
      transaction.status !== "success" ||
      transaction.reference !== reference ||
      transaction.currency !== "NGN"
    ) {
      return json({
        verified: false,
        message: "Payment has not been confirmed."
      }, 400, origin);
    }

    // Find the original order in D1.
    const order = await env.ORDERS_DB.prepare(`
      SELECT
        order_number,
        paystack_reference,
        customer_name,
        customer_email,
        customer_phone,
        product_name,
        quantity,
        amount_expected,
        amount_paid,
        payment_status
      FROM orders
      WHERE paystack_reference = ?
      LIMIT 1
    `).bind(reference).first();

    if (!order) {
      return json({
        error: "No matching order was found."
      }, 404, origin);
    }

    // Confirm the payment matches the recorded order.
    const metadataOrderNumber = metadata.order_number;

   const isValid =
  Number(transaction.amount) === Number(order.amount_expected) &&
  Number(transaction.amount) > 0 &&
  Number(metadata.quantity) === Number(order.quantity) &&
  String(metadata.product || "") === String(order.product_name) &&
  (
    metadata.product_id !== "fibrocare_tea" ||
    [1, 2, 3, 6, 9].includes(Number(metadata.package_size))
  ) &&
  (!metadataOrderNumber ||
    metadataOrderNumber === order.order_number);

    if (!isValid) {
      return json({
        verified: false,
        message: "Payment details do not match the recorded order."
      }, 400, origin);
    }

    // Update the existing order. Repeated verification is safe.
    await env.ORDERS_DB.prepare(`
      UPDATE orders
      SET payment_status = 'paid',
          amount_paid = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE paystack_reference = ?
    `).bind(
      transaction.amount,
      reference
    ).run();

    // Status history is a convenience record. If its table is missing or D1 hiccups,
    // the verified payment above must still be reported as successful.
    if (order.payment_status !== "paid") {
      try {
        await env.ORDERS_DB.prepare(`INSERT INTO order_status_history (order_number, status, note) VALUES (?, 'payment_confirmed', 'Paystack payment verified successfully.')`).bind(order.order_number).run();
      } catch (historyError) {
        console.error("Status history not recorded:", historyError?.message || "unknown");
      }
    }

    // Optional WhatsApp "payment received" message. It runs in the background,
    // is switched on by WHATSAPP_NOTIFICATIONS_ENABLED, is sent only once per
    // order, and can never change or delay the payment result below.
    if (notificationsEnabled(env)) {
      const notice = notifyPaymentReceived(env, {
        order_number: order.order_number,
        customer_name: order.customer_name,
        customer_phone: order.customer_phone,
        amount_paid: transaction.amount
      }).catch(() => {});
      if (typeof waitUntil === "function") waitUntil(notice);
    }

    return json({
      verified: true,
      reference: transaction.reference,
      order_number: order.order_number,
      product: order.product_name,
      quantity: order.quantity,
      amount: transaction.amount / 100,
      currency: "NGN",
      payment_status: "paid",
      customer: {
        name: order.customer_name,
        email: order.customer_email,
        phone: order.customer_phone
      },
      message: "Payment successfully verified and order updated."
    }, 200, origin);

  } catch (error) {
    return json({
      error: "Verification service temporarily unavailable."
    }, 502, origin);
  }
}
