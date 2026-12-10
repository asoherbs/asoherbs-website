const ALLOWED_ORIGINS = new Set(["https://asoherbs.com", "https://www.asoherbs.com"]);
const ADMIN_EMAIL = "bukola@asoherbs.com";
const COOKIE_NAME = "__Host-aso_admin";
const SESSION_SECONDS = 8 * 60 * 60;
const PBKDF2_ITERATIONS = 310000;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store", "Pragma": "no-cache", ...headers
  }});
}
function b64urlBytes(s) {
  const b = s.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b + "=".repeat((4 - b.length % 4) % 4));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
function toB64url(bytes) {
  let raw = ""; for (const b of bytes) raw += String.fromCharCode(b);
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
async function derive(password, salt) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" }, material, 256
  ));
}
function equalBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0; for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
async function makeToken(payload, secret) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const part = toB64url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(part)));
  return part + "." + toB64url(sig);
}

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get("Origin") || "";
  if (!ALLOWED_ORIGINS.has(origin)) return json({ error: "Request not allowed." }, 403);
  if (!env.ADMIN_PASSWORD_HASH || !env.ORDERS_DB) return json({ error: "Administrator authentication is not configured." }, 503);

  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
  const email = String(body.email || "").trim().toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  if (email !== ADMIN_EMAIL || !password || password.length > 1024)
    return json({ error: "Invalid email or password." }, 401);

  try {
    const parts = String(env.ADMIN_PASSWORD_HASH).split("$");
    if (parts.length !== 4 || parts[0] !== "pbkdf2-sha256" || Number(parts[1]) !== PBKDF2_ITERATIONS)
      return json({ error: "Administrator authentication is not configured correctly." }, 503);
    const salt = b64urlBytes(parts[2]);
    const expected = b64urlBytes(parts[3]);
    if (salt.length !== 16 || expected.length !== 32)
      return json({ error: "Administrator authentication is not configured correctly." }, 503);

    const actual = await derive(password, salt);
    if (!equalBytes(actual, expected)) return json({ error: "Invalid email or password." }, 401);

    const now = Math.floor(Date.now() / 1000);
    const token = await makeToken({ sub: ADMIN_EMAIL, iat: now, exp: now + SESSION_SECONDS,
      nonce: toB64url(crypto.getRandomValues(new Uint8Array(16))) }, env.ADMIN_PASSWORD_HASH);

    return json({ authenticated: true, email: ADMIN_EMAIL }, 200, {
      "Set-Cookie": `${COOKIE_NAME}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_SECONDS}`
    });
   } catch (error) {
    console.error("Admin sign-in failure:", error);
    return json({ error: "Unable to sign in right now." }, 500);
  }
}
