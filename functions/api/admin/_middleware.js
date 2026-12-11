// Guards EVERY route under /api/admin/* (orders, session, logout and anything added later).
//
// When Cloudflare Access is configured (CF_ACCESS_TEAM_DOMAIN + CF_ACCESS_AUD set in
// Cloudflare Pages > Settings > Variables), a request is only allowed through if it carries
// a valid, signed Cloudflare Access token (header "Cf-Access-Jwt-Assertion") that:
//   - is signed by your Access team's keys (RS256),
//   - was issued for THIS application (aud) and your team (iss),
//   - has not expired,
//   - belongs to the single authorised administrator email.
// Anything else is rejected before any admin code or database query runs.
//
// While those two variables are NOT set (rollout period), requests are passed on unchanged
// and the existing custom-login cookie check inside each endpoint still applies.

const ADMIN_EMAIL = "bukola@asoherbs.com";
const JWKS_TTL_MS = 60 * 60 * 1000;
const CLOCK_SKEW_SECONDS = 60;

let jwksCache = { url: "", keys: null, fetchedAt: 0 };

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Pragma": "no-cache"
    }
  });
}

function deny(status, error) {
  return json({ authenticated: false, auth: "cloudflare-access", error }, status);
}

function b64urlToBytes(value) {
  const b64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function decodeJson(part) {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(part)));
}

function normaliseTeamDomain(value) {
  let host = String(value || "").trim().toLowerCase();
  host = host.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (!host) return "";
  if (!host.includes(".")) host += ".cloudflareaccess.com";
  return host;
}

async function getKeys(certsUrl, forceRefresh) {
  const fresh =
    jwksCache.keys &&
    jwksCache.url === certsUrl &&
    Date.now() - jwksCache.fetchedAt < JWKS_TTL_MS;
  if (fresh && !forceRefresh) return jwksCache.keys;

  const response = await fetch(certsUrl, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Could not fetch Access signing keys: " + response.status);
  const body = await response.json();
  if (!body || !Array.isArray(body.keys)) throw new Error("Unexpected Access signing keys response");
  jwksCache = { url: certsUrl, keys: body.keys, fetchedAt: Date.now() };
  return body.keys;
}

async function findKey(certsUrl, kid) {
  let keys = await getKeys(certsUrl, false);
  let jwk = keys.find((k) => k.kid === kid);
  if (!jwk) {
    // Cloudflare rotates keys; refresh once in case this token uses a new one.
    keys = await getKeys(certsUrl, true);
    jwk = keys.find((k) => k.kid === kid);
  }
  return jwk || null;
}

// Returns { ok: true, email } or { ok: false, status, error }.
export async function verifyAccessJwt(token, { teamDomain, aud, adminEmail, now }) {
  const fail = (status, error) => ({ ok: false, status, error });

  if (!token || typeof token !== "string") return fail(401, "Sign-in required.");
  const parts = token.split(".");
  if (parts.length !== 3) return fail(401, "Invalid sign-in token.");

  let header, payload;
  try {
    header = decodeJson(parts[0]);
    payload = decodeJson(parts[1]);
  } catch {
    return fail(401, "Invalid sign-in token.");
  }

  // Only RS256 is accepted. This blocks "alg: none" and algorithm-confusion tricks.
  if (header.alg !== "RS256" || typeof header.kid !== "string") {
    return fail(401, "Invalid sign-in token.");
  }

  const certsUrl = `https://${teamDomain}/cdn-cgi/access/certs`;
  let jwk;
  try {
    jwk = await findKey(certsUrl, header.kid);
  } catch (error) {
    console.error("Access key lookup failed:", error && error.message);
    return fail(503, "Unable to verify sign-in right now.");
  }
  if (!jwk || jwk.kty !== "RSA") return fail(401, "Invalid sign-in token.");

  let valid;
  try {
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
    valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      b64urlToBytes(parts[2]),
      new TextEncoder().encode(parts[0] + "." + parts[1])
    );
  } catch {
    return fail(401, "Invalid sign-in token.");
  }
  if (!valid) return fail(401, "Invalid sign-in token.");

  const nowSeconds = Math.floor((now ?? Date.now()) / 1000);

  if (payload.iss !== `https://${teamDomain}`) return fail(401, "Invalid sign-in token.");

  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(aud)) return fail(401, "Invalid sign-in token.");

  if (!Number.isFinite(payload.exp) || payload.exp <= nowSeconds - CLOCK_SKEW_SECONDS) {
    return fail(401, "Your sign-in has expired. Please sign in again.");
  }
  if (Number.isFinite(payload.nbf) && payload.nbf > nowSeconds + CLOCK_SKEW_SECONDS) {
    return fail(401, "Invalid sign-in token.");
  }

  const email = String(payload.email || "").trim().toLowerCase();
  if (!email || email !== adminEmail) return fail(403, "This account is not authorised.");

  return { ok: true, email, exp: payload.exp };
}

export async function onRequest(context) {
  const { request, env, next, data } = context;

  const teamDomain = normaliseTeamDomain(env.CF_ACCESS_TEAM_DOMAIN);
  const aud = String(env.CF_ACCESS_AUD || "").trim();

  // Rollout mode: Access not configured yet -> existing endpoint-level login still applies.
  if (!teamDomain && !aud) return next();

  // Half-configured is a mistake: refuse rather than guess.
  if (!teamDomain || !aud) {
    return deny(503, "Administrator authentication is not configured correctly.");
  }

  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  const result = await verifyAccessJwt(token, { teamDomain, aud, adminEmail: ADMIN_EMAIL });
  if (!result.ok) return deny(result.status, result.error);

  data.adminEmail = result.email;
  data.adminExpires = result.exp;
  data.authMode = "cloudflare-access";
  return next();
}
