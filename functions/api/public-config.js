// Public browser configuration. Only public IDs are returned here:
// the Clarity project ID and the Turnstile site key. Never add secrets.
export async function onRequestGet({ env }) {
  return new Response(JSON.stringify({
    clarity_project_id: env.CLARITY_PROJECT_ID || null,
    turnstile_site_key: env.TURNSTILE_SITE_KEY || null,
  }), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
