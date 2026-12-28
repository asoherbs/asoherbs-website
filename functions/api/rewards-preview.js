// Preview stub only. Rewards, autoship charges and payouts are disabled.
export async function onRequest() {
  return Response.json({
    ok: false,
    preview: true,
    enabled: false,
    message: "Asoherbs Rewards is in preview. No real points, charges or payouts are enabled.",
    rules: {
      pointValueNaira: 100,
      minimumWithdrawalPoints: 100,
      minimumWithdrawalNaira: 10000,
      qualifyingFirstOrderNaira: 46999,
      selfPurchasePercent: 2,
      firstOrderSelfPoints: "2% only on amount above 46999; later self purchase 2% on full amount",
      referralPercents: [2.5, 0.5, 0.25],
      referralEarning: "Referrer earns on first qualifying order, then recurring only while referred member stays on autoship",
      autoship: "Teas only, minimum 2 packs. Fallosure Kit is not on autoship.",
      payout: "Admin approval required before any Paystack transfer."
    }
  }, { status: 503, headers: { "Cache-Control": "no-store" } });
}
