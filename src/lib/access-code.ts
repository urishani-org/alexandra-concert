/** Alphabet without ambiguous 0/O/1/I. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";

/** Random access code: 8–10 letters/digits for invite links (?id=). */
export function generateAccessCode(random: () => number = Math.random): string {
  const length = 8 + Math.floor(random() * 3);
  let code = "";
  for (let i = 0; i < length; i += 1) {
    code += ALPHABET[Math.floor(random() * ALPHABET.length)]!;
  }
  return code;
}

export function isAccessCode(value: string): boolean {
  return /^[A-Za-z0-9]{8,10}$/.test(value.trim());
}

export function accessSignInUrl(origin: string, code: string): string {
  const url = new URL("/auth", origin);
  url.searchParams.set("id", code.trim());
  return url.toString();
}

export type AccessCodeMeta = {
  access_code?: unknown;
  access_code_emailed_at?: unknown;
  last_app_entry_at?: unknown;
};

export function readAccessCode(meta: AccessCodeMeta | null | undefined): string | null {
  const code = meta?.access_code;
  return typeof code === "string" && isAccessCode(code) ? code.trim() : null;
}

export function accessCodeWasEmailed(meta: AccessCodeMeta | null | undefined): boolean {
  const at = meta?.access_code_emailed_at;
  return typeof at === "string" && at.length > 0;
}

/** ISO timestamp of last successful app entry (set by claimRoles). */
export function readLastAppEntryAt(meta: AccessCodeMeta | null | undefined): string | null {
  const at = meta?.last_app_entry_at;
  return typeof at === "string" && at.length > 0 ? at : null;
}
