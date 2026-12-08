export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { ensurePlatformOwner } = await import("@/lib/bootstrap");
    await ensurePlatformOwner(true);
  } catch (e) {
    // Tables may not exist yet on first boot; login retries lazily.
    console.error("[bootstrap] platform owner seed skipped:", e instanceof Error ? e.message : e);
  }
}
