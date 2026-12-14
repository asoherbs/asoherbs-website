# Asoherbs website — staging feature package

This package includes the storefront, order tracking page, customer reviews page, admin review page, Cloudflare Pages Functions, WhatsApp webhook/notification helpers, and an explicit D1 migration.

## Important environment separation
- Deploy the `staging-upgrade` branch to a Cloudflare Pages **Preview** deployment only.
- Preview `ORDERS_DB` must point to `asoherbs-staging`.
- Do not merge to `main`, run migrations against production, or change production bindings/secrets as part of this staging exercise.
- Keep `WHATSAPP_NOTIFICATIONS_ENABLED` unset or `false` until the controlled tests are approved.
- Use Paystack test credentials in Preview only.

See `docs/STAGING-DEPLOYMENT-GUIDE.md` before deployment.
