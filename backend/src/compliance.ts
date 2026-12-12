export function isPatchCompliant(
  securityPatch: string | null | undefined,
  minSecurityPatch: string | null | undefined
): boolean {
  if (!minSecurityPatch) return true
  if (!securityPatch) return false
  const patch = securityPatch.trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(patch)) return false
  return patch >= minSecurityPatch
}
