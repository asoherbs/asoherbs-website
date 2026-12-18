const FALLOSURE_PRICES = {
  1: 16700000,
  2: 32700000,
  3: 46700000
};

const FIBROCARE_PRICES = {
  1: 2700000,
  2: 4899900,
  3: 6699900,
  6: 12299900,
  9: 17499900
};

const MENSTRUAL_CUP_PRICE = 500000; // ₦5,000 in kobo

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

  const productId = String(body.product_id || "").trim();
  const quantity = Number(body.quantity);

  let productName;
  let amountKobo;
  const deliveryChargeKobo = 0;

  if (productId === "menstrual_cup") {
    productName = "Asoherbs Reusable Menstrual Cup";

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      return json({ error: "Please select a valid quantity." }, 400, origin);
    }

    amountKobo = MENSTRUAL_CUP_PRICE * quantity;

 } else if (productId === "fibrocare_tea") {
  const packageSize = Number(body.package_size);

  productName = `Asoherbs Fibrocare Tea (${packageSize}-pouch package)`;

  if (
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 20 ||
    !FIBROCARE_PRICES[packageSize]
  ) {
    return json({ error: "Please select a valid Fibrocare package and quantity." }, 400, origin);
  }

  amountKobo = FIBROCARE_PRICES[packageSize] * quantity; } else if (productId === "fallosure_kit") {
    productName = "Asoherbs Fallosure Kit";

    if (!Number.isInteger(quantity) || !FALLOSURE_PRICES[quantity]) {
      return json({ error: "Invalid Fallosure Kit quantity." }, 400, origin);
    }

    amountKobo = FALLOSURE_PRICES[quantity];

  } else {
    return json({ error: "Invalid product selected." }, 400, origin);
  }

  const name = String(body.name || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const phone = String(body.phone || "").trim();
  const address = String(body.address || "").trim();
  const landmark = String(body.landmark || "").trim();
  const city = String(body.city || "").trim();
  const state = String(body.state || "").trim();

  if (!name || name.length > 100) {
    return json({ error: "Please provide your full name." }, 400, origin);
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return json({ error: "Please provide a valid email address." }, 400, origin);
  }

  if (!phone || phone.length > 30) {
    return json({ error: "Please provide a valid phone number." }, 400, origin);
  }

  if (!address || address.length > 300) {
    return json({ error: "Please provide your complete delivery address." }, 400, origin);
  }

  if (!city || city.length > 100) {
    return json({ error: "Please provide your city or town." }, 400, origin);
  }

  if (!state || state.length > 100) {
    return json({ error: "Please select your state." }, 400, origin);
  }

  if (landmark.length > 200) {
    return json({ error: "Please provide a shorter landmark." }, 400, origin);
  }

  const reference = `ASO-${crypto.randomUUID()}`;

  const orderNumber =
    `ASO-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

  // Record the order before sending the customer to Paystack.
  try {
    await env.ORDERS_DB.prepare(`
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
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'NGN', 'pending', 'pending')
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
      quantity,
      amountKobo
    ).run();

  } catch (error) {
    return json({
      error: "We could not record your order. Please try again."
    }, 500, origin);
  }

  // Initialize Paystack using the server-calculated amount.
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
          callback_url: (ALLOWED_ORIGINS.includes(origin) ? "https://asoherbs.com" : origin) + "/?payment=callback",
          metadata: {
            order_number: orderNumber,
            product_id: productId,
            product: productName,
            quantity,
           package_size: productId === "fibrocare_tea" ? Number(body.package_size) : null,
            customer_name: name,
            customer_phone: phone,
            delivery_address: address,
            delivery_landmark: landmark,
            delivery_city: city,
            delivery_state: state,
            delivery_charge_kobo: deliveryChargeKobo,
            amount_naira: amountKobo / 100
          }
        })
      }
    );

    const result = await response.json();

    if (!response.ok || !result.status || !result.data?.authorization_url) {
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
      order_number: orderNumber
    }, 200, origin);

  } catch (error) {
    await env.ORDERS_DB.prepare(`
      UPDATE orders
      SET payment_status = 'initialization_failed',
          updated_at = CURRENT_TIMESTAMP
      WHERE paystack_reference = ?
    `).bind(reference).run();

    return json({
      error: "Payment service temporarily unavailable."
    }, 502, origin);
  }
}
