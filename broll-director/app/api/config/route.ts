import { integrationStatus } from "@/lib/ai/server";

export const dynamic = "force-dynamic";

/** Which integrations are configured (never returns secret values). */
export function GET(req: Request) {
  const status = integrationStatus();
  const sent = req.headers.get("x-app-token");
  if (status.accessToken.required && sent != null) {
    status.accessToken.valid = sent === process.env.APP_ACCESS_TOKEN?.trim();
  }
  return Response.json(status, { headers: { "Cache-Control": "no-store" } });
}
