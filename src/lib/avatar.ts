/**
 * Builds crisp 2-letter profile initials from a user's first name and surname.
 * - "Aarav Sharma" -> "AS"
 * - "Nikunj Kumar Verma" -> "NV" (first name + surname)
 * - Single word "Madhav" -> "MA"
 * - Empty name -> first 2 letters of email/userId, else "TX"
 */
export function getUserInitials(name?: string | null, fallback?: string | null): string {
  const clean = (name ?? "").trim();
  if (clean) {
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      const first = Array.from(parts[0])[0] ?? "";
      const surname = Array.from(parts[parts.length - 1])[0] ?? "";
      const combined = (first + surname).toUpperCase();
      if (combined) return combined;
    }
    const letters = Array.from(parts[0]).slice(0, 2).join("").toUpperCase();
    if (letters) return letters;
  }

  const fb = (fallback ?? "").replace(/^g_/, "").split("@")[0].replace(/[^a-zA-Z0-9]/g, "");
  if (fb) return fb.slice(0, 2).toUpperCase();
  return "TX";
}

const AVATAR_GRADIENTS = [
  "linear-gradient(135deg, #176B52 0%, #c99730 100%)",
  "linear-gradient(135deg, #0f4c3a 0%, #34a87e 100%)",
  "linear-gradient(135deg, #1e5f4d 0%, #b8821c 100%)",
  "linear-gradient(135deg, #134637 0%, #d4a64a 100%)",
  "linear-gradient(135deg, #1b5c47 0%, #2d8a68 100%)",
];

export function getAvatarBackground(seed?: string | null): string {
  const s = (seed ?? "tearx").trim();
  let hash = 0;
  for (let i = 0; i < s.length; i++) {
    hash = (hash * 31 + s.charCodeAt(i)) | 0;
  }
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length]!;
}
