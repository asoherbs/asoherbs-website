
import {
  notificationsEnabled,
  notifyPaymentReceived
} from "../_lib/whatsapp.js";
import { notifyAdminOrderPaid } from "../_lib/admin-email.js";
import { awardPointsForPaidOrder } from "../_lib/rewards.js";

const ALLOWED_ORIGINS = [
  "https://asoherbs.com",
  "https://www.asoherbs.com"
];

const FALLOSURE_PRICES = {
  1: 16700000,
  2: 32700000,
  3: 46700000
};

const FIBROCARE_PRICES = {
  1: 2700000,
  2: 4699900,
  3: 6699900,
  6: 12299900,
  9: 17499900
};

const DANGSHEN_PRICES = {
  1: 2700000,
  2: 4699900,
  3: 6699900,
  6: 12299900,
  9: 17499900
};

// Standard tea prices (kobo), shared by the teas below.
// Keys are the product_id values the tea pages send.
const TEA_PRICES = {
  1: 2700000,
  2: 4699900,
  3: 6699900,
  6: 12299900,
  9: 17499900
};

const TEA_PRODUCTS = {
  cang_zhu_tea: "Asoherbs Cang Zhu Tea",
  liver_comfort_tea: "Asoherbs Liver Comfort Tea",
  dong_quai_tea: "Asoherbs Dong Quai Tea",
  kidney_care_tea: "Asoherbs Kidney Care Tea",
  an_ho_tea: "Asoherbs AN HO Tea",
  brain_cleansing: "Asoherbs Brain Cleansing Tea",
  stress_relief_tea: "Asoherbs Stress Relief Tea"
};

const MENSTRUAL_CUP_PRICE = 500000;

function originAllowed(origin, env) {
  if (ALLOWED_ORIGINS.includes(origin)) return true;

  const extra = String(
    (env && env.PREVIEW_ALLOWED_ORIGIN) || ""
  ).trim();

  return Boolean(extra) &&
    /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.pages\.dev$/.test(extra) &&
    origin === extra;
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

  return new Response(JSON.stringify(data), {
    status,
    headers
  });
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

// Confirm that every stored order item has a valid
// product, package, quantity and server-approved price.
function validateStoredItem(item) {
  const productId = String(item.product_id || "");
  const packageSize =
    item.package_size === null
      ? null
      : Number(item.package_size);

  const quantity = Number(item.quantity);
  const unitPrice = Number(item.unit_price);
  const lineTotal = Number(item.line_total);

  if (
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    !Number.isSafeInteger(unitPrice) ||
    unitPrice <= 0 ||
    !Number.isSafeInteger(lineTotal) ||
    lineTotal <= 0 ||
    lineTotal !== unitPrice * quantity
  ) {
    return false;
  }

  let expectedPrice;

  if (productId === "fallosure_kit") {
    expectedPrice = FALLOSURE_PRICES[packageSize];

    if (quantity !== 1) return false;

  } else if (productId === "fibrocare_tea") {
    expectedPrice = FIBROCARE_PRICES[packageSize];

  } else if (productId === "dang_shen_tea") {
    expectedPrice = DANGSHEN_PRICES[packageSize];

  } else if (TEA_PRODUCTS[productId]) {
    expectedPrice = TEA_PRICES[packageSize];

  } else if (productId === "menstrual_cup") {
    expectedPrice = MENSTRUAL_CUP_PRICE;

    if (packageSize !== null) return false;

  } else {
    return false;
  }

  return Number.isInteger(expectedPrice) &&
    unitPrice === expectedPrice &&
    typeof item.product_name === "string" &&
    item.product_name.trim().length > 0;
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
    return json({
      error: "Invalid transaction reference."
    }, 400, origin);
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

    // Find the parent order in D1.
    const order = await env.ORDERS_DB.prepare(`
      SELECT
        id,
        order_number,
        paystack_reference,
        customer_name,
        customer_email,
        customer_phone,
        delivery_city,
        delivery_state,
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

    // Confirm the order number and parent order details.
    const metadataOrderNumber = metadata.order_number;

    const metadataMatches =
      String(metadata.product || "") === String(order.product_name) &&
      Number(metadata.quantity) === Number(order.quantity) &&
      (
        !metadataOrderNumber ||
        metadataOrderNumber === order.order_number
      );

    if (!metadataMatches) {
      return json({
        verified: false,
        message: "Payment details do not match the recorded order."
      }, 400, origin);
    }

    // Retrieve the actual products saved for this order.
    const itemResult = await env.ORDERS_DB.prepare(`
      SELECT
        product_id,
        product_name,
        package_label,
        package_size,
        quantity,
        unit_price,
        line_total
      FROM order_items
      WHERE order_number = ?
      ORDER BY id ASC
    `).bind(order.order_number).all();

    const items = itemResult.results || [];

    const isMultiProduct =
      metadata.product_id === "multi_product";

    let verifiedItems = [];

    if (items.length > 0) {
      // Every new order containing item records must
      // pass validation against the stored item records.
      const allItemsValid = items.every(validateStoredItem);

      if (!allItemsValid) {
        return json({
          verified: false,
          message: "One or more recorded order items are invalid."
        }, 400, origin);
      }

      const calculatedTotal = items.reduce(
        (sum, item) => sum + Number(item.line_total),
        0
      );

      if (
        !Number.isSafeInteger(calculatedTotal) ||
        calculatedTotal !== Number(order.amount_expected)
      ) {
        return json({
          verified: false,
          message: "Order item totals do not match the recorded order amount."
        }, 400, origin);
      }

      // Multi-product orders must have an exact order-number
      // match and the item quantities must match the parent.
      if (
        isMultiProduct &&
        (
          metadataOrderNumber !== order.order_number ||
          items.reduce(
            (sum, item) => sum + Number(item.quantity), 0
          ) !== Number(order.quantity)
        )
      ) {
        return json({
          verified: false,
          message: "Combined order details do not match."
        }, 400, origin);
      }

      verifiedItems = items.map(item => ({
        product_id: item.product_id,
        product_name: item.product_name,
        package_label: item.package_label,
        package_size: item.package_size,
        quantity: Number(item.quantity),
        unit_price: Number(item.unit_price),
        line_total: Number(item.line_total)
      }));

    } else {
      // A multi-product payment must never be accepted
      // without its recorded order_items.
      if (isMultiProduct) {
        return json({
          verified: false,
          message: "The products for this combined order could not be found."
        }, 400, origin);
      }

      // Backward compatibility for historical orders
      // created before order_items was populated.
      if (
        Number(transaction.amount) !== Number(order.amount_expected) ||
        Number(transaction.amount) <= 0
      ) {
        return json({
          verified: false,
          message: "Payment amount does not match the recorded order."
        }, 400, origin);
      }

      if (
        metadata.product_id === "fibrocare_tea" &&
        ![1, 2, 3, 6, 9].includes(Number(metadata.package_size))
      ) {
        return json({
          verified: false,
          message: "Invalid Fibrocare package details."
        }, 400, origin);
      }
    }

    // Verify the actual Paystack amount against the parent order.
    if (
      !Number.isSafeInteger(Number(order.amount_expected)) ||
      Number(order.amount_expected) <= 0 ||
      Number(transaction.amount) !== Number(order.amount_expected)
    ) {
      return json({
        verified: false,
        message: "Paystack payment amount does not match the recorded order."
      }, 400, origin);
    }

    // Mark the order paid only once.
    // The conditional update protects against repeated callbacks.
    const updateResult = await env.ORDERS_DB.prepare(`
      UPDATE orders
      SET payment_status = 'paid',
          amount_paid = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE paystack_reference = ?
        AND payment_status != 'paid'
    `).bind(
      transaction.amount,
      reference
    ).run();

    const newlyPaid = Number(updateResult.meta?.changes || 0) > 0;

    // Record status history only on the first successful payment update.
    if (newlyPaid) {
      try {
        await env.ORDERS_DB.prepare(`
          INSERT INTO order_status_history (
            order_number,
            status,
            note
          )
          VALUES (
            ?,
            'payment_confirmed',
            'Paystack payment verified successfully.'
          )
        `).bind(order.order_number).run();

      } catch (historyError) {
        console.error(
          "Status history not recorded:",
          historyError?.message || "unknown"
        );
      }
    }

    // Send notifications only on the first successful
    // transition to paid: WhatsApp to the customer (when enabled)
    // and an email alert to the admin. Neither may fail the payment.
    if (newlyPaid) {
      const notices = [];

      if (notificationsEnabled(env)) {
        notices.push(notifyPaymentReceived(env, {
          order_number: order.order_number,
          customer_name: order.customer_name,
          customer_phone: order.customer_phone,
          amount_paid: transaction.amount
        }).catch(error => {
          console.error(
            "Payment notification failed:",
            error?.message || "unknown"
          );
        }));
      }

      notices.push(notifyAdminOrderPaid(env, {
        order_number: order.order_number,
        product_name: order.product_name,
        quantity: order.quantity,
        items: verifiedItems,
        amount_paid: transaction.amount,
        customer_name: order.customer_name,
        customer_email: order.customer_email,
        customer_phone: order.customer_phone,
        delivery_city: order.delivery_city,
        delivery_state: order.delivery_state
      }).catch(error => {
        console.error(
          "Admin order email failed:",
          error?.message || "unknown"
        );
      }));

      if (typeof waitUntil === "function") {
        waitUntil(Promise.allSettled(notices));
      }
    }

    // Automatic rewards points: pending until delivery. Idempotent, so
    // verify callback and Paystack webhook cannot double-award.
    let rewards = null;
    try {
      rewards = await awardPointsForPaidOrder(env, {
        ...order, amount_paid: transaction.amount
      });
    } catch (e) {
      console.error("Rewards points award failed:", e?.message || "unknown");
    }

    return json({
      verified: true,
      rewards_points: rewards ? "pending_delivery" : null,
      reference: transaction.reference,
      order_number: order.order_number,
      product: order.product_name,
      quantity: order.quantity,
      items: verifiedItems,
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
    console.error(
      "Payment verification error:",
      error?.message || "unknown"
    );

    return json({
      error: "Verification service temporarily unavailable."
    }, 502, origin);
  }
}
