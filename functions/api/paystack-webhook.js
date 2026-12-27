// Paystack webhook: https://www.asoherbs.com/api/paystack-webhook
//
// Paystack calls this server-to-server when a payment succeeds, even if
// the customer closes the browser tab before the website can verify.
// The signature (HMAC SHA-512 of the raw body with PAYSTACK_SECRET_KEY)
// proves the call really came from Paystack.
//
// On charge.success we run the exact same verification used by
// /api/verify, so order validation, the once-only "newly paid"
// transition, the customer WhatsApp notice and the admin email alert
// all behave identically and cannot double-fire.
import { onRequestPost as verifyPayment } from "./verify.js";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function signatureValid(secret, rawBody, signature) {
  if (!signature) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"]
  );
  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(rawBody)
  );
  const expected = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return timingSafeEqual(expected, String(signature).trim().toLowerCase());
}

export async function onRequestPost({ request, env, waitUntil }) {
  if (!env.PAYSTACK_SECRET_KEY) {
    console.error("Paystack webhook: PAYSTACK_SECRET_KEY is not set.");
    return json({ error: "Webhook is not configured." }, 500);
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-paystack-signature") || "";

  if (!(await signatureValid(env.PAYSTACK_SECRET_KEY, rawBody, signature))) {
    return json({ error: "Invalid signature." }, 401);
  }

  // Signature is valid from here on: always answer 200 so Paystack
  // does not keep retrying events we have already accepted.
  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return json({ received: true });
  }

  if (event?.event !== "charge.success") {
    return json({ received: true });
  }

  const reference = String(event?.data?.reference || "").trim();
  if (!reference) return json({ received: true });

  try {
    // Reuse /api/verify logic with a same-site request. It re-checks the
    // transaction with Paystack, validates the stored order and items,
    // marks paid once only, and fires customer + admin alerts.
    const verifyRequest = new Request("https://www.asoherbs.com/api/verify", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Origin": "https://www.asoherbs.com"
      },
      body: JSON.stringify({ reference })
    });
    const result = await verifyPayment({ request: verifyRequest, env, waitUntil });
    if (!result.ok) {
      console.error("Paystack webhook verify returned", result.status, "for", reference);
    }
  } catch (error) {
    console.error("Paystack webhook handling failed:", error?.message || "unknown");
  }

  return json({ received: true });
}
