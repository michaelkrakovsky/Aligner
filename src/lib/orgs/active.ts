/** Cookie holding the organization the person last chose to work in. */
export const ACTIVE_ORG_COOKIE = "aligner_org";

/** The preferred organization if the person still belongs to it, else their first. */
export function pickActiveOrganization<T extends { id: string }>(
  organizations: T[],
  preferredId: string | null | undefined,
): T | null {
  return organizations.find((o) => o.id === preferredId) ?? organizations[0] ?? null;
}
