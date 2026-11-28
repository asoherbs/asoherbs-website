
const PRICES = {
  1: 167000,
  2: 327000,
  3: 467000
};

const ALLOWED_ORIGINS = [
  "https://asoherbs.com",
  "https://www.asoherbs.com"
];

function json(data, status = 200, origin = "") {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": origin,
      "Vary": "Origin"
    }
  });
}

export async function onRequestOptions({ request }) {
  const origin = request.headers.get("Origin") || "";
  if (!ALLOWED_ORIGINS.includes(origin)) {
    return new Response(null, { status: 403 });
  }

  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400"
    }
  });
}

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get("Origin") || "";

  if (!ALLOWED_ORIGINS.includes(origin)) {
    return json({ error: "Origin not allowed." }, 403);
  }

  if (!env.PAYSTACK_SECRET_KEY) {
    return json({ error: "Payment service is not configured." }, 500, origin);
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid request." }, 400, origin);
  }

  const bundle = Number(body.bundle);
  const amountNaira = PRICES[bundle];

  if (!amountNaira) {
    return json({ error: "Invalid product quantity." }, 400, origin);
  }

  const name = String(body.name || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const phone = String(body.phone || "").trim();

  if (!name || name.length > 100) {
    return json({ error: "Please provide your full name." }, 400, origin);
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return json({ error: "Please provide a valid email address." }, 400, origin);
  }

  if (phone.length > 30) {
    return json({ error: "Invalid phone number." }, 400, origin);
  }

  const reference = `ASO-${crypto.randomUUID()}`;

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
          amount: amountNaira * 100,
          currency: "NGN",
          reference,
          callback_url: "https://asoherbs.com/?payment=callback",
          metadata: {
            customer_name: name,
            customer_phone: phone,
            product: "Asoherbs Fallosure Kit",
            quantity: bundle,
            amount_naira: amountNaira
          }
        })
      }
    );

    const result = await response.json();

    if (!response.ok || !result.status) {
      return json({
        error: "Unable to initialize payment. Please try again."
      }, 502, origin);
    }

    return json({
      authorization_url: result.data.authorization_url,
      reference: result.data.reference
    }, 200, origin);

  } catch {
    return json({
      error: "Payment service temporarily unavailable."
    }, 502, origin);
  }
}
