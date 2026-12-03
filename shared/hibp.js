/**
 * Have I Been Pwned k-anonymity range API.
 * Only the first 5 hex characters of the SHA-1 hash leave the device.
 * SHA-1 is required by that API. The vault itself is not hashed with SHA-1.
 * This runs only after the user opts in and presses the check button.
 */

export async function sha1Hex(text) {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export async function hibpRange(password, fetchImpl = fetch) {
  const hash = await sha1Hex(password);
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  if (prefix.length !== 5) throw new Error("hibp-prefix");
  const response = await fetchImpl(`https://api.pwnedpasswords.com/range/${prefix}`, {
    headers: { "Add-Padding": "true" },
  });
  if (!response.ok) throw new Error(`Breach check failed (${response.status})`);
  const body = await response.text();
  let count = 0;
  for (const line of body.split(/\r?\n/)) {
    const [tail, times] = line.split(":");
    if (tail && tail.trim().toUpperCase() === suffix) {
      count = Number(times) || 0;
      break;
    }
  }
  return { count, prefix };
}
