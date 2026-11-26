export const dynamic = "force-dynamic";

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const headers = { "Cache-Control": "no-store" };

  if (url && publishableKey) {
    try {
      const response = await fetch(new URL("/auth/v1/settings", url), {
        headers: { apikey: publishableKey },
        signal: AbortSignal.timeout(5000),
        next: { revalidate: 60 },
      });

      if (response.ok) {
        return Response.json({ status: "connected" }, { headers });
      }
    } catch {
      // Keep upstream details and configuration out of the public response.
    }
  }

  return Response.json({ status: "unavailable" }, { status: 503, headers });
}
