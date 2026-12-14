# Asoherbs staging deployment guide

## Scope and safety
This package is for a Cloudflare Pages **Preview** deployment from branch `staging-upgrade` only. The Preview D1 binding `ORDERS_DB` must point to database `asoherbs-staging`. The production branch is `main`; production must not be deployed, migrated, or modified during this procedure.

The supplied migration creates only the feature tables and indexes. It does not alter the existing `orders` table and does not copy production customer data.

## 1. Check the Preview branch and binding
1. Open Cloudflare Dashboard → Workers & Pages → `asoherbs-website`.
2. Confirm `staging-upgrade` is configured as a Preview branch.
3. Under Settings → Bindings, open the **Preview** configuration (not Production).
4. Confirm the D1 binding named `ORDERS_DB` points to `asoherbs-staging`.
5. Confirm the existing Preview `DB` binding is unchanged unless the application explicitly requires it. Do not change Production bindings.
6. Confirm Preview variables/secrets are separate from Production.

## 2. Apply the migration to staging only
The migration file is `migrations/0001_staging_features.sql`.

Preferred route: Cloudflare Dashboard → Storage & Databases → D1 → `asoherbs-staging` → Console. Paste and execute the SQL file there. Verify the selected database name is exactly `asoherbs-staging` before running it.

Alternative using Wrangler from the project directory:

```bash
npx wrangler d1 execute asoherbs-staging --remote --file=migrations/0001_staging_features.sql
```

Do not substitute the production database name. Do not run this command against a generic database binding or `asoherbs-orders`.

### Verify tables
Run this in the `asoherbs-staging` D1 console:

```sql
SELECT name FROM sqlite_master
WHERE type = 'table'
  AND name IN (
    'orders',
    'order_status_history',
    'order_tracking_tokens',
    'order_delivery_details',
    'customer_reviews',
    'whatsapp_notifications',
    'whatsapp_webhook_events'
  )
ORDER BY name;
```

Expected: all seven names, including the pre-existing `orders` table. If `orders` is absent, stop; do not create or import it from this migration. Confirm the feature tables' columns with `PRAGMA table_info(table_name);` as needed.

## 3. Preview-only variables and secrets
Configure these only in the **Preview** environment. Never paste secret values into GitHub source files or this guide.

- `PREVIEW_ALLOWED_ORIGIN`: exact `https://<your-preview-host>.pages.dev` origin.
- `PAYSTACK_SECRET_KEY`: Paystack **test** secret key for Preview only.
- `ADMIN_PASSWORD_HASH`: the existing Preview admin authentication secret/hash, if the current cookie login is being used.
- `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD`: configure both together only after the Cloudflare Access application and its single-admin policy have been verified. If one is set without the other, admin requests intentionally fail closed.
- `WHATSAPP_NOTIFICATIONS_ENABLED`: leave unset or `false` during initial testing.
- `TRACKING_TOKEN_SECRET`: add a Preview secret containing at least 32 random characters. Keep it unchanged across deployments; changing it invalidates existing private tracking links.
- WhatsApp credentials (`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, and any verify token used by the webhook): leave unset until the test recipient, Meta app, callback URL, signature validation and approved templates are ready.

Do not reuse production secrets in Preview. Do not put any credentials in the repository.

## 4. Deploy the Preview build
1. Upload/commit the contents of this package to the existing `staging-upgrade` branch, preserving the repository's existing project files and configuration that are not replaced by this package.
2. Do not upload this package to `main`.
3. Wait for Cloudflare Pages to finish the Preview deployment.
4. Open the Preview URL and confirm the homepage, checkout, `/track-order/`, `/reviews/`, and `/admin/reviews.html` load.

## 5. Staging test checklist
Use test customer details and Paystack test payment methods only. Do not copy production customer records into staging.

- [ ] Preview pages load; no missing assets or browser-console errors.
- [ ] Existing checkout initializes a Paystack test transaction.
- [ ] Paystack test verification creates/updates the expected staging order and reports paid only after Paystack verification.
- [ ] Repeating verification does not duplicate the order or corrupt payment status.
- [ ] A non-existent or malformed tracking token returns no order information.
- [ ] Dispatching a paid test order issues a private tracking URL; only that URL can retrieve the limited tracking response.
- [ ] Retrieving the tracking link again or repeating dispatch does not change the active URL for that order.
- [ ] The `order_shipped_tracking` WhatsApp template receives six body parameters in this order: customer name, order number, delivery method, destination, estimated delivery, and delivery/contact details.
- [ ] The dynamic `Track Shipment` URL button receives only the private tracking token as its URL suffix; Meta supplies the static `https://asoherbs.com/track-order/?token=` prefix.
- [ ] Test courier, registered park, and direct delivery fields save and display as expected.
- [ ] Marking delivered updates fulfillment status.
- [ ] Customer review submission accepts valid 1–5 ratings and stores them as `pending`.
- [ ] Pending/rejected reviews are not shown publicly; approved reviews are shown.
- [ ] Unauthenticated admin review and dispatch requests are rejected.
- [ ] The single authorized administrator can moderate reviews and manage dispatch.
- [ ] WhatsApp webhook rejects missing/invalid signatures; duplicate event delivery is de-duplicated.
- [ ] WhatsApp sends remain disabled unless a deliberate, approved test is being performed.
- [ ] Confirm production site, production D1 records, production Paystack settings, and production admin access remain unchanged.

Record test order numbers and outcomes in a separate test report. Never include tokens, access credentials, or customer personal data in that report.

## 6. WhatsApp activation gate
Do not set `WHATSAPP_NOTIFICATIONS_ENABLED=true` until all of the following are complete:
- a dedicated test recipient has opted in;
- Preview webhook callback and verification are configured;
- Meta signature verification has been tested;
- message status callbacks are received and de-duplicated;
- the required message templates are approved, including `order_shipped_tracking` with six body variables and a dynamic URL button;
- a controlled send has been explicitly authorized.

Meta Quick Reply buttons are not website URL buttons. A tracking/review URL must be sent as a plain message URL or through an approved URL-button template; do not assume an existing quick reply opens a web page.

## 7. Known limitations / cautions
- Review photo upload is not implemented. `photo_url` is a database field only; no R2 upload/storage workflow is included. Do not enable a photo-upload UI without implementing and securing storage.
- The review moderation page is separate at `/admin/reviews.html` and relies on the same admin authentication boundary.
- Tracking links are bearer secrets. Share them only with the matching customer. The same order retains the same HMAC-derived token across retries; changing `TRACKING_TOKEN_SECRET` invalidates all existing links.
- Tracking displays limited order and delivery information; it is not a substitute for courier-provider live tracking.
- WhatsApp sending is intentionally gated and should remain disabled in initial Preview tests.
- This guide does not authorize production deployment or production database migration.
