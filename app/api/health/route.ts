import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    return NextResponse.json(
      {
        service: "adbridge-platform",
        commit_sha: process.env.VERCEL_GIT_COMMIT_SHA || null,
        status: "degraded",
        timestamp: new Date().toISOString(),
        dependencies: { supabase: "not_configured" },
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  let databaseStatus: "reachable" | "unreachable" = "unreachable";
  try {
    // Query a real public table rather than relying on the PostgREST root
    // endpoint, which can respond even when the database is unavailable.
    const endpoint = new URL("/rest/v1/profiles?select=id&limit=0", url);
    const response = await fetch(endpoint, {
      method: "GET",
      headers: {
        apikey: key,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    // Any HTTP response proves the Supabase API is reachable. A 4xx response can
    // reflect API-key or RLS policy behavior and must not be mistaken for an
    // unavailable database; only server-side failures indicate dependency loss.
    databaseStatus = response.status < 500 ? "reachable" : "unreachable";
  } catch {
    databaseStatus = "unreachable";
  }

  const healthy = databaseStatus === "reachable";
  return NextResponse.json(
    {
      service: "adbridge-platform",
      commit_sha: process.env.VERCEL_GIT_COMMIT_SHA || null,
      status: healthy ? "ok" : "degraded",
      timestamp: new Date().toISOString(),
      dependencies: { supabase: databaseStatus },
    },
    {
      status: healthy ? 200 : 503,
      headers: {
        "Cache-Control": "no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
