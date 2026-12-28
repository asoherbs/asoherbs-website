// Preview stub only. Rewards, autoship charges and payouts are disabled.
export async function onRequest() {
  return Response.json({
    ok: false,
    preview: true,
    enabled: false,
    message: "Aso Herbs Rewards is in preview. No real points, charges or payouts are enabled.",
    rules: {
      pointValueNaira: 100,
      minimumWithdrawalPoints: 100,
      minimumWithdrawalNaira: 10000,
      qualifyingFirstOrderNaira: 47000,
      selfPurchasePercent: 2,
      referralPercents: [2.5, 0.5, 0.25],
      autoship: "Teas only, minimum 2 packs. Fallosure Kit is not on autoship.",
      payout: "Admin approval required before any Paystack transfer."
    }
  }, { status: 503, headers: { "Cache-Control": "no-store" } });
}
