/**
 * Detects Supabase password-recovery callbacks delivered in the URL fragment.
 * /campo normally loads the field-assistance experience, but recovery callbacks
 * must run the main auth client so it can validate the OTP token and reset the
 * account password instead of showing the field welcome screen.
 */
export function isRecoveryCallback(hash) {
  if (typeof hash !== "string" || !hash.startsWith("#") || hash.length < 2) {
    return false;
  }

  const params = new URLSearchParams(hash.slice(1));
  return params.get("type") === "recovery" ||
    params.has("error") ||
    params.has("error_code");
}
