
const PRICES = {
  1: 16700000,
  2: 32700000,
  3: 46700000
};

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get("Origin") || "";

  const allowedOrigins = [
    "https://asoherbs.com",
    "https://www.asoherbs.com"
  ];

  if (!allowedOrigins.includes(origin)) {
    return Response.json(
      { error: "Origin not allowed." },
      { status: 403 }
    );
  }

  const headers = {
    "Access-Control-Allow-Origin": origin,
    "Vary": "Origin",
    "Cache-Control": "no-store"
  };

  if (!env.PAYSTACK_SECRET_KEY) {
    return Response.json(
      { error: "Payment service is not configured." },
      { status: 500, headers }
    );
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Invalid request." },
      { status: 400, headers }
    );
  }

  const reference = String(body.reference || "").trim();

  if (!/^ASO-[0-9a-f-]{36}$/i.test(reference)) {
    return Response.json(
      { error: "Invalid transaction reference." },
      { status: 400, headers }
    );
  }

  try {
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
      return Response.json(
        { error: "Unable to verify this transaction." },
        { status: 502, headers }
      );
    }

    const transaction = result.data;
    const quantity = Number(transaction.metadata?.quantity);
    const expectedAmount = PRICES[quantity];

    const isValid =
      transaction.status === "success" &&
      transaction.reference === reference &&
      transaction.currency === "NGN" &&
      expectedAmount !== undefined &&
      transaction.amount === expectedAmount &&
      transaction.metadata?.product === "Asoherbs Fallosure Kit";

    if (!isValid) {
      return Response.json(
        {
          verified: false,
          message: "Payment has not been confirmed."
        },
        { status: 400, headers }
      );
    }

    return Response.json(
      {
        verified: true,
        reference: transaction.reference,
        product: "Asoherbs Fallosure Kit",
        quantity,
        amount: transaction.amount / 100,
        currency: "NGN",
        customer: {
          name: transaction.metadata.customer_name,
          email: transaction.customer.email,
          phone: transaction.metadata.customer_phone
        },
        message: "Payment successfully verified."
      },
      { status: 200, headers }
    );

  } catch {
    return Response.json(
      { error: "Verification service temporarily unavailable." },
      { status: 502, headers }
    );
  }
}
