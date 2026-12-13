import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Resolve the public origin even when the app runs behind a proxy. */
function originOf(request: Request): string {
  const headers = request.headers;
  const forwardedHost = headers.get("x-forwarded-host");
  const host = forwardedHost || headers.get("host") || new URL(request.url).host;
  const proto =
    headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`.replace(/\/$/, "");
}

export function GET(request: Request) {
  const origin = originOf(request);

  return NextResponse.json(
    {
      url: origin,
      name: "Botnet Pets",
      iconUrl: `${origin}/tonconnect-icon.png`,
    },
    {
      headers: {
        "Cache-Control": "public, max-age=3600",
        "Access-Control-Allow-Origin": "*",
      },
    },
  );
}
