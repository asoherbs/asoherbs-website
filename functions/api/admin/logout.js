const ALLOWED_ORIGINS = new Set(["https://asoherbs.com", "https://www.asoherbs.com"]);
const COOKIE_NAME = "__Host-aso_admin";
export async function onRequestPost({ request }) {
  const origin = request.headers.get("Origin") || "";
  if (!ALLOWED_ORIGINS.has(origin)) return new Response(JSON.stringify({ error: "Request not allowed." }), {
    status: 403, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
  return new Response(JSON.stringify({ authenticated: false }), { status: 200, headers: {
    "Content-Type": "application/json", "Cache-Control": "no-store",
    "Set-Cookie": `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`
  }});
}
