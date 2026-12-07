import { NextRequest } from "next/server";
import { withApi, jsonError, jsonOk } from "@/lib/api-utils";
import { resolveAgency } from "@/lib/tenant";

export const dynamic = "force-dynamic";

/**
 * Workspace switching / impersonation is DISABLED platform-wide.
 * A session is bound to the agency that authenticated; even the Platform Owner
 * cannot open another agency's workspace. This keeps operational data private.
 */
export const POST = withApi(async (req: NextRequest) => {
  const me = await resolveAgency(req);
  return jsonError(
    `Workspace switching is disabled. Your session is bound to “${me.name}”. Each agency signs in to its own workspace (and the Platform Owner can only see billing metadata).`,
    403,
  );
});

export const GET = withApi(async () => jsonOk({ ok: false, switching: "disabled", message: "Cross-agency switching and impersonation are disabled for privacy." }));
