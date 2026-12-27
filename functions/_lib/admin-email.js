// Admin email alerts for Asoherbs (new paid order, new review).
// Sends through Resend. If RESEND_API_KEY is not set yet, alerts are
// skipped quietly: a missing email setup must never break a customer
// payment or review submission.
//
// Env vars (Cloudflare Pages > Settings > Variables, Production + Preview):
//   RESEND_API_KEY    - secret key from resend.com (required to send)
//   ADMIN_ALERT_EMAIL - where alerts go (default bukola@asoherbs.com,
//                       comma-separate for more than one inbox)
//   ADMIN_ALERT_FROM  - verified sender (default alerts@asoherbs.com)

const DEFAULT_TO = "bukola@asoherbs.com";
const DEFAULT_FROM = "alerts@asoherbs.com";
const ADMIN_URL = "https://www.asoherbs.com/admin/";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatNaira(kobo) {
  const naira = Number(kobo || 0) / 100;
  return "₦" + naira.toLocaleString("en-NG", {
    minimumFractionDigits: Number.isInteger(naira) ? 0 : 2,
    maximumFractionDigits: 2
  });
}

// Low-level sender. Never throws.
// Returns { sent, skipped?, id?, error? }.
export async function sendAdminEmail(env, { subject, text, html, idempotencyKey } = {}) {
  try {
    const apiKey = String(env?.RESEND_API_KEY || "").trim();
    if (!apiKey) {
      console.warn("Admin email skipped: RESEND_API_KEY is not set.");
      return { sent: false, skipped: true, error: "RESEND_API_KEY is not set." };
    }

    const to = String(env?.ADMIN_ALERT_EMAIL || DEFAULT_TO)
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    if (!to.length) to.push(DEFAULT_TO);

    const fromRaw = String(env?.ADMIN_ALERT_FROM || DEFAULT_FROM).trim() || DEFAULT_FROM;
    const from = fromRaw.includes("<") ? fromRaw : `Asoherbs Alerts <${fromRaw}>`;

    const headers = {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    };
    // Resend de-duplicates retries with the same key for 24 hours, so a
    // repeated payment callback cannot send the same alert twice.
    if (idempotencyKey) headers["Idempotency-Key"] = String(idempotencyKey).slice(0, 256);

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers,
      body: JSON.stringify({ from, to, subject, text, html })
    });

    let result = {};
    try { result = await response.json(); } catch {}

    if (!response.ok) {
      const message = result?.message || result?.name || `Resend error ${response.status}`;
      console.error("Admin email rejected:", response.status, message);
      return { sent: false, error: String(message) };
    }

    return { sent: true, id: result?.id || null };
  } catch (error) {
    console.error("Admin email failed:", error?.message || "unknown");
    return { sent: false, error: error?.message || "unknown" };
  }
}

function layout(title, rows, note) {
  const textRows = rows.map(([label, value]) => `${label}: ${value}`).join("\n");
  const htmlRows = rows.map(([label, value]) =>
    `<tr><td style="padding:6px 12px 6px 0;color:#68756b;font-size:14px;vertical-align:top">${escapeHtml(label)}</td>` +
    `<td style="padding:6px 0;font-size:14px;color:#243329">${escapeHtml(value)}</td></tr>`
  ).join("");
  return {
    text: `${title}\n\n${textRows}\n\n${note}\nOpen admin: ${ADMIN_URL}\n`,
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px">` +
      `<h2 style="color:#008037;margin:0 0 16px">${escapeHtml(title)}</h2>` +
      `<table style="border-collapse:collapse">${htmlRows}</table>` +
      `<p style="font-size:14px;color:#243329">${escapeHtml(note)}</p>` +
      `<p><a href="${ADMIN_URL}" style="display:inline-block;background:#008037;color:#ffffff;` +
      `text-decoration:none;padding:11px 18px;border-radius:6px;font-weight:bold">Open Asoherbs admin</a></p>` +
      `</div>`
  };
}

export function notifyAdminOrderPaid(env, order = {}) {
  const items = Array.isArray(order.items) && order.items.length
    ? order.items.map((item) =>
        `${item.product_name}${item.package_label ? ` (${item.package_label})` : ""} x ${item.quantity}`
      ).join(", ")
    : (order.product_name || "—");
  const place = [order.delivery_city, order.delivery_state].filter(Boolean).join(", ") || "—";
  const amount = formatNaira(order.amount_paid ?? order.amount_expected);

  const { text, html } = layout("New paid order 🎉", [
    ["Order", order.order_number || "—"],
    ["Product", items],
    ["Quantity", String(order.quantity ?? "—")],
    ["Amount paid", amount],
    ["Customer", order.customer_name || "—"],
    ["Phone", order.customer_phone || "—"],
    ["Email", order.customer_email || "—"],
    ["City / State", place]
  ], "Payment confirmed. Please prepare this order for delivery.");

  return sendAdminEmail(env, {
    subject: `New paid order ${order.order_number || ""} — ${amount}`.trim(),
    text,
    html,
    idempotencyKey: order.order_number ? `admin-order-paid-${order.order_number}` : undefined
  });
}

export function notifyAdminReviewSubmitted(env, review = {}) {
  const stars = "★".repeat(Math.min(5, Math.max(0, Number(review.rating) || 0)));
  const excerpt = String(review.review_text || "").slice(0, 300);

  const { text, html } = layout("New review to approve ⭐", [
    ["Name", review.customer_name || "—"],
    ["Product", review.product_name || "—"],
    ["Rating", `${review.rating || "—"}/5 ${stars}`],
    ["Review", excerpt || "—"]
  ], "This review is pending. Approve or reject it in admin before it shows on the website.");

  return sendAdminEmail(env, {
    subject: `New ${review.rating || ""}-star review for ${review.product_name || "Asoherbs"} — approval needed`,
    text,
    html,
    idempotencyKey: review.id ? `admin-review-${review.id}` : undefined
  });
}

export function sendAdminTestEmail(env) {
  const { text, html } = layout("Asoherbs admin email test ✅", [
    ["Result", "Email alerts are configured correctly."],
    ["Time", new Date().toISOString()]
  ], "You will now receive an email here for every new paid order and every new review waiting for approval.");

  return sendAdminEmail(env, {
    subject: "Asoherbs admin email alerts are working ✅",
    text,
    html
    // No idempotency key: every test press should send a fresh email.
  });
}
