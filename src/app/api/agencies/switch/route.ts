import { jsonError } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

export async function GET() {
  return jsonError(
    "Cross-agency workspace switching is disabled for strict privacy isolation.",
    403
  );
}

export async function POST() {
  return jsonError(
    "Cross-agency workspace switching is disabled for strict privacy isolation.",
    403
  );
}
