# Asoherbs website — staging feature package

This package includes the storefront, order tracking page, customer reviews page, admin review page, Cloudflare Pages Functions, WhatsApp webhook/notification helpers, and an explicit D1 migration.

## Important environment separation
- Deploy the `staging-upgrade` branch to a Cloudflare Pages **Preview** deployment only.
- Preview `ORDERS_DB` must point to `asoherbs-staging`.
- Do not merge to `main`, run migrations against production, or change production bindings/secrets as part of this staging exercise.
- Keep `WHATSAPP_NOTIFICATIONS_ENABLED` unset or `false` until the controlled tests are approved.
- Use Paystack test credentials in Preview only.

See `docs/STAGING-DEPLOYMENT-GUIDE.md` before deployment.


Homepage catalogue update (16 December 2026):
- Added an interactive three-slide homepage product carousel for Fallosure Kit, Fibrocare Tea and Dang Shen Tea using the supplied images.
- Carousel images link to their corresponding product information areas on the homepage.
- Added a Products dropdown for the three currently featured product destinations; remaining catalogue links are to be added as their dedicated pages are prepared.
- Added Fibrocare Tea and Dang Shen Tea enquiry cards. Their checkout has not been connected to Paystack because the current payment endpoint only validates Fallosure Kit and the legacy menstrual cup.
- Added the CEO's membership of the Association of Integrative Medicine Practitioners, Abuja, Nigeria.
- Preserved existing Cloudflare Pages Functions, D1 migrations, checkout logic, admin, reviews and order tracking files.
- The legacy menstrual cup content/payment code remains in the source package but is not part of the new featured product carousel or catalogue cards.
- This ZIP has not been deployed. Preview testing is required before deployment.
