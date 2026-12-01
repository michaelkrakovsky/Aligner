import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { ACTIVE_ORG_COOKIE, pickActiveOrganization } from "./active";
import { listMyOrganizations, type Organization } from "./repository";

/** The person's organizations and the one they're working in, if any. */
export async function loadOrganizations(
  db: SupabaseClient,
  userId: string,
): Promise<{ organizations: Organization[]; active: Organization | null }> {
  const [organizations, cookieStore] = await Promise.all([
    listMyOrganizations(db, userId),
    cookies(),
  ]);
  const preferred = cookieStore.get(ACTIVE_ORG_COOKIE)?.value;
  return { organizations, active: pickActiveOrganization(organizations, preferred) };
}

/** Remembers which organization to open next time. Server actions only. */
export async function rememberOrganization(id: string): Promise<void> {
  (await cookies()).set(ACTIVE_ORG_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}
