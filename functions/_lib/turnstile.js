// Cloudflare Turnstile server-side verification for public forms.
// The secret key lives only in Cloudflare Pages environment variables.
const ALLOWED_HOSTNAMES = new Set([
  "asoherbs.com",
  "www.asoherbs.com",
  "asoherbs-website.pages.dev",
  "localhost",
]);

function hostnameOk(hostname) {
  return ALLOWED_HOSTNAMES.has(hostname) || hostname.endsWith(".asoherbs-website.pages.dev");
}

export async function verifyTurnstile(env, request, token, expectedAction) {
  // Fail closed: public forms must not silently lose bot protection.
  if (!env.TURNSTILE_SECRET_KEY) return { ok: false, error: "Form protection is not configured yet. Please try again later." };
  if (!token || typeof token !== "string" || token.length > 4096) {
    return { ok: false, error: "Please complete the security check and try again." };
  }
  try {
    const body = new URLSearchParams({
      secret: env.TURNSTILE_SECRET_KEY,
      response: token,
      idempotency_key: crypto.randomUUID(),
    });
    const ip = request.headers.get("CF-Connecting-IP");
    if (ip) body.set("remoteip", ip);
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const result = await response.json();
    if (!response.ok || !result.success) {
      return { ok: false, error: "Security check failed. Please try again." };
    }
    if (result.action !== expectedAction || !hostnameOk(String(result.hostname || ""))) {
      return { ok: false, error: "Security check failed. Please try again." };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "Security check is unavailable. Please try again." };
  }
}
