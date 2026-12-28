import { linkOrderToMember } from "../_lib/rewards.js";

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

const ALLOWED_ORIGINS = [
  "https://asoherbs.com",
  "https://www.asoherbs.com"
];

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

// Validate one cart item using server-controlled prices.
function validateItem(item, index) {
  if (!item || typeof item !== "object") {
    throw new Error(`Invalid product at position ${index + 1}.`);
  }

  const productId = String(item.product_id || "").trim();

  let productName = "";
  let packageLabel = "";
  let packageSize = null;
  let quantity = Number(item.quantity);
  let unitPrice = 0;

  if (productId === "fallosure_kit") {
    productName = "Asoherbs Fallosure Kit";

    // Fallosure package_size identifies the 1, 2 or 3-kit bundle.
    packageSize = Number(item.package_size);

    if (!Number.isInteger(packageSize) || !FALLOSURE_PRICES[packageSize]) {
      throw new Error("Invalid Fallosure Kit package.");
    }

    if (!Number.isInteger(quantity) || quantity !== 1) {
      throw new Error(
        "Please select one Fallosure bundle per cart line."
      );
    }

    packageLabel = `${packageSize}-kit bundle`;
    unitPrice = FALLOSURE_PRICES[packageSize];

  } else if (productId === "fibrocare_tea") {
    productName = "Asoherbs Fibrocare Tea";
    packageSize = Number(item.package_size);

    if (
      !Number.isInteger(packageSize) ||
      !FIBROCARE_PRICES[packageSize]
    ) {
      throw new Error("Invalid Fibrocare Tea package.");
    }

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      throw new Error("Invalid Fibrocare Tea quantity.");
    }

    packageLabel = `${packageSize}-pouch package`;
    unitPrice = FIBROCARE_PRICES[packageSize];

  } else if (productId === "dang_shen_tea") {
    productName = "Asoherbs Dang Shen Tea";
    packageSize = Number(item.package_size);

    if (
      !Number.isInteger(packageSize) ||
      !DANGSHEN_PRICES[packageSize]
    ) {
      throw new Error("Invalid Dang Shen Tea package.");
    }

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      throw new Error("Invalid Dang Shen Tea quantity.");
    }

    packageLabel = `${packageSize}-pouch package`;
    unitPrice = DANGSHEN_PRICES[packageSize];

  } else if (TEA_PRODUCTS[productId]) {
    productName = TEA_PRODUCTS[productId];
    packageSize = Number(item.package_size);

    if (
      !Number.isInteger(packageSize) ||
      !TEA_PRICES[packageSize]
    ) {
      throw new Error(`Invalid ${productName} package.`);
    }

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      throw new Error(`Invalid ${productName} quantity.`);
    }

    packageLabel = `${packageSize}-pouch package`;
    unitPrice = TEA_PRICES[packageSize];

  } else if (productId === "menstrual_cup") {
    productName = "Asoherbs Reusable Menstrual Cup";

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      throw new Error("Invalid menstrual cup quantity.");
    }

    packageLabel = "Single item";
    unitPrice = MENSTRUAL_CUP_PRICE;

  } else {
    throw new Error("Invalid product selected.");
  }

  const lineTotal = unitPrice * quantity;

  return {
    product_id: productId,
    product_name: productName,
    package_label: packageLabel,
    package_size: packageSize,
    quantity,
    unit_price: unitPrice,
    line_total: lineTotal
  };
}

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get("Origin") || "";

  if (!originAllowed(origin, env)) {
    return json({ error: "Origin not allowed." }, 403);
  }

  if (!env.PAYSTACK_SECRET_KEY || !env.ORDERS_DB) {
    return json({
      error: "Payment or order-recording service is not configured."
    }, 500, origin);
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid request." }, 400, origin);
  }

  // Support both the new multi-product format and existing
  // single-product requests.
  const isMultiProduct = Array.isArray(body.items);

  let requestedItems;

  if (isMultiProduct) {
    requestedItems = body.items;

    if (
      requestedItems.length < 1 ||
      requestedItems.length > 10
    ) {
      return json({
        error: "Please select between 1 and 10 cart items."
      }, 400, origin);
    }

  } else {
    const productId = String(body.product_id || "").trim();
    const legacyQuantity = Number(body.quantity);

    requestedItems = [{
      product_id: productId,

      // Old Fallosure requests use quantity as the selected bundle.
      package_size:
        productId === "fallosure_kit"
          ? legacyQuantity
          : body.package_size,

      quantity:
        productId === "fallosure_kit"
          ? 1
          : legacyQuantity
    }];
  }

  let items;

  try {
    items = requestedItems.map((item, index) =>
      validateItem(item, index)
    );
  } catch (error) {
    return json({
      error: error.message || "Invalid cart item."
    }, 400, origin);
  }

  const totalQuantity = isMultiProduct
    ? items.reduce((sum, item) => sum + item.quantity, 0)
    : Number(body.quantity);

  const amountKobo = items.reduce(
    (sum, item) => sum + item.line_total,
    0
  );

  if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) {
    return json({
      error: "Invalid order amount."
    }, 400, origin);
  }

  // Preserve the original single-product description format.
  const productName = !isMultiProduct
    ? (
        items[0].product_id === "fibrocare_tea"
          ? `Asoherbs Fibrocare Tea (${items[0].package_size}-pouch package)`
          : items[0].product_name
      )
    : (
        `Multiple products (${items.length} items): ` +
        [...new Set(items.map(item => item.product_name))].join(", ")
      );

  const deliveryChargeKobo = 0;

  const name = String(body.name || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const phone = String(body.phone || "").trim();
  const address = String(body.address || "").trim();
  const landmark = String(body.landmark || "").trim();
  const city = String(body.city || "").trim();
  const state = String(body.state || "").trim();

  if (!name || name.length > 100) {
    return json({
      error: "Please provide your full name."
    }, 400, origin);
  }

  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254
  ) {
    return json({
      error: "Please provide a valid email address."
    }, 400, origin);
  }

  if (!phone || phone.length > 30) {
    return json({
      error: "Please provide a valid phone number."
    }, 400, origin);
  }

  if (!address || address.length > 300) {
    return json({
      error: "Please provide your complete delivery address."
    }, 400, origin);
  }

  if (!city || city.length > 100) {
    return json({
      error: "Please provide your city or town."
    }, 400, origin);
  }

  if (!state || state.length > 100) {
    return json({
      error: "Please select your state."
    }, 400, origin);
  }

  if (landmark.length > 200) {
    return json({
      error: "Please provide a shorter landmark."
    }, 400, origin);
  }

  const reference = `ASO-${crypto.randomUUID()}`;

  const orderNumber =
    `ASO-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

  // Create one parent order and all its product rows together.
  // Existing orders are not modified.
  try {
    const statements = [];

    statements.push(
      env.ORDERS_DB.prepare(`
        INSERT INTO orders (
          order_number,
          paystack_reference,
          customer_name,
          customer_email,
          customer_phone,
          delivery_address,
          delivery_landmark,
          delivery_state,
          delivery_city,
          product_name,
          quantity,
          amount_expected,
          amount_paid,
          currency,
          payment_status,
          fulfillment_status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'NGN', 'pending', 'awaiting_payment')
      `).bind(
        orderNumber,
        reference,
        name,
        email,
        phone,
        address,
        landmark,
        state,
        city,
        productName,
        totalQuantity,
        amountKobo
      )
    );

    for (const item of items) {
      statements.push(
        env.ORDERS_DB.prepare(`
          INSERT INTO order_items (
            order_number,
            product_id,
            product_name,
            package_label,
            package_size,
            quantity,
            unit_price,
            line_total
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          orderNumber,
          item.product_id,
          item.product_name,
          item.package_label,
          item.package_size,
          item.quantity,
          item.unit_price,
          item.line_total
        )
      );
    }

    await env.ORDERS_DB.batch(statements);
    try {
      await linkOrderToMember(env, request, {
        orderNumber, reference, email, phone,
        referralCode: body.referral_code,
        source: body.rewards_source === "autoship" ? "autoship" : "checkout"
      });
    } catch (e) { console.error("Rewards order link failed:", e?.message || "unknown"); }

  } catch (error) {
    console.error("Order recording failed:", error?.message || "unknown");

    return json({
      error: "We could not record your order. Please try again."
    }, 500, origin);
  }

  // Prepare Paystack metadata.
  const metadata = {
    order_number: orderNumber,
    product_id: isMultiProduct ? "multi_product" : items[0].product_id,
    product: productName,
    quantity: totalQuantity,
    package_size:
      !isMultiProduct && items[0].product_id === "fibrocare_tea"
        ? items[0].package_size
        : null,
    items: items.map(item => ({
      product_id: item.product_id,
      product_name: item.product_name,
      package_size: item.package_size,
      quantity: item.quantity,
      line_total: item.line_total
    })),
    customer_name: name,
    customer_phone: phone,
    delivery_address: address,
    delivery_landmark: landmark,
    delivery_city: city,
    delivery_state: state,
    delivery_charge_kobo: deliveryChargeKobo,
    amount_naira: amountKobo / 100,
    referral_code: String(body.referral_code || "").slice(0, 30) || null
  };

  // Initialize one Paystack transaction for the full order.
  try {
    const response = await fetch(
      "https://api.paystack.co/transaction/initialize",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          email,
          amount: amountKobo,
          currency: "NGN",
          reference,
          callback_url:
            (ALLOWED_ORIGINS.includes(origin)
              ? "https://asoherbs.com"
              : origin) + "/?payment=callback",
          metadata
        })
      }
    );

    const result = await response.json();

    if (
      !response.ok ||
      !result.status ||
      !result.data?.authorization_url
    ) {
      await env.ORDERS_DB.prepare(`
        UPDATE orders
        SET payment_status = 'initialization_failed',
            updated_at = CURRENT_TIMESTAMP
        WHERE paystack_reference = ?
      `).bind(reference).run();

      return json({
        error: "Unable to initialize payment. Please try again."
      }, 502, origin);
    }

    return json({
      authorization_url: result.data.authorization_url,
      reference,
      order_number: orderNumber,
      amount: amountKobo / 100,
      currency: "NGN"
    }, 200, origin);

  } catch (error) {
    console.error("Paystack initialization failed:", error?.message || "unknown");

    try {
      await env.ORDERS_DB.prepare(`
        UPDATE orders
        SET payment_status = 'initialization_failed',
            updated_at = CURRENT_TIMESTAMP
        WHERE paystack_reference = ?
      `).bind(reference).run();
    } catch (updateError) {
      console.error("Order failure status update failed:", updateError?.message || "unknown");
    }

    return json({
      error: "Payment service temporarily unavailable."
    }, 502, origin);
  }
}
