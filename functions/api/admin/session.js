
const ALLOWED_ORIGINS = new Set([
  "https://asoherbs.com",
  "https://www.asoherbs.com"
]);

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
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
  const raw = atob(padded);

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

export async function onRequestGet({ request, env, data }) {
  const origin = request.headers.get("Origin") || "";

  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return json({ authenticated: false }, 403);
  }

  // Cloudflare Access login (verified by _middleware.js before this code runs).
  if (data && data.adminEmail) {
    return json({
      authenticated: true,
      auth: "cloudflare-access",
      email: data.adminEmail,
      expires_at: data.adminExpires
    });
  }

  if (!env.ADMIN_PASSWORD_HASH) {
    return json({
      authenticated: false,
      error: "Administrator authentication is not configured."
    }, 503);
  }

  try {
    const cookieHeader = request.headers.get("Cookie") || "";

    const cookie = cookieHeader
      .split(";")
      .map(item => item.trim())
      .find(item => item.startsWith(COOKIE_NAME + "="));

    if (!cookie) {
      return json({ authenticated: false }, 401);
    }

    const token = cookie.slice(COOKIE_NAME.length + 1);
    const parts = token.split(".");

    if (parts.length !== 2) {
      return json({ authenticated: false }, 401);
    }

    const [payloadPart, signaturePart] = parts;

    const payloadBytes = fromBase64Url(payloadPart);
    const signatureBytes = fromBase64Url(signaturePart);

    const validSignature = await verifySignature(
      payloadPart,
      signatureBytes,
      env.ADMIN_PASSWORD_HASH
    );

    if (!validSignature) {
      return json({ authenticated: false }, 401);
    }

    const payload = JSON.parse(
      new TextDecoder().decode(payloadBytes)
    );

    const now = Math.floor(Date.now() / 1000);

    if (
      payload.sub !== ADMIN_EMAIL ||
      !Number.isFinite(payload.exp) ||
      payload.exp <= now ||
      !Number.isFinite(payload.iat) ||
      payload.iat > now + 60 ||
      typeof payload.nonce !== "string"
    ) {
      return json({ authenticated: false }, 401);
    }

    return json({
      authenticated: true,
      auth: "legacy",
      email: ADMIN_EMAIL,
      expires_at: payload.exp
    });

  } catch {
    return json({ authenticated: false }, 401);
  }
}
