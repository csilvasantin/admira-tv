// Cloudflare Pages Function · Reloj común admira-clock-v1 para sincro de precisión (ms).
export async function onRequestGet() {
  const now = Date.now();
  return Response.json(
    { ok: true, serverReceivedAt: now, serverSentAt: Date.now(), protocol: "admira-clock-v1" },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "Access-Control-Allow-Origin": "*",
        "X-Content-Type-Options": "nosniff",
      },
    }
  );
}
