/**
 * Test preload: when running e2e tests, start a local mock Razorpay API and
 * expose its credentials via process.env *before* any test file imports
 * src/config/env (which snapshots process.env at module load).
 */
if (process.env.E2E === "1") {
  let mockOrderSeq = 0;
  const run = Date.now().toString(36); // provider order ids are unique in the DB, so runs can't share them
  const mockRazorpay = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      if (req.method === "POST" && url.pathname === "/v1/orders") {
        const body = (await req.json()) as { amount: number; currency: string; receipt: string };
        return Response.json({
          id: `order_e2e${run}${++mockOrderSeq}`,
          amount: body.amount,
          currency: body.currency || "INR",
          receipt: body.receipt,
          status: "created",
        });
      }
      return new Response("not found", { status: 404 });
    },
  });
  process.env.RAZORPAY_KEY_ID = "rzp_test_e2e_key";
  process.env.RAZORPAY_KEY_SECRET = "e2e_razorpay_key_secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = "e2e_razorpay_webhook_secret";
  process.env.RAZORPAY_API_BASE_URL = `http://127.0.0.1:${mockRazorpay.port}`;
}
