export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { ensureSchema } = await import("@/db/init");
    await ensureSchema();
  } catch (e) {
    console.error("[db-init] failed:", e instanceof Error ? e.message : e);
  }
  try {
    const { ensurePlatformOwner } = await import("@/lib/bootstrap");
    await ensurePlatformOwner(true);
  } catch (e) {
    // Tables may not exist yet on first boot; login retries lazily.
    console.error("[bootstrap] platform owner seed skipped:", e instanceof Error ? e.message : e);
  }
}
