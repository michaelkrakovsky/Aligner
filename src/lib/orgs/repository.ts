import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

/**
 * Organizations, members and invites in Supabase. Callers pass a client
 * acting as the signed-in user; row level security decides what they can
 * see and change (see supabase/migrations/20261201000000_organizations.sql).
 */

export const RoleSchema = z.enum(["admin", "member"]);
export type Role = z.infer<typeof RoleSchema>;

export type Organization = { id: string; name: string; role: Role };
export type Member = { userId: string; email: string | null; role: Role };
export type Invite = { id: string; email: string; role: Role };
export type MyInvite = { id: string; role: Role; organization: { id: string; name: string } };

/** A failure worth showing the person as is. */
export class OrganizationError extends Error {}

const OrgRef = z.object({ id: z.string(), name: z.string() });

const MembershipRow = z
  .object({ role: RoleSchema, organizations: OrgRef })
  .transform(({ role, organizations }) => ({ ...organizations, role }));

const MemberRow = z
  .object({ user_id: z.string(), email: z.string().nullable(), role: RoleSchema })
  .transform(({ user_id, email, role }) => ({ userId: user_id, email, role }));

const InviteRow = z.object({ id: z.string(), email: z.string(), role: RoleSchema });

const MyInviteRow = z
  .object({ id: z.string(), role: RoleSchema, organizations: OrgRef })
  .transform(({ id, role, organizations }) => ({ id, role, organization: organizations }));

function fail(what: string, error: PostgrestError): never {
  if (error.message.includes("at least one admin")) {
    throw new OrganizationError("An organization needs at least one admin.");
  }
  throw new Error(`${what}: ${error.message}`);
}

/** The organizations the person belongs to, oldest membership first. */
export async function listMyOrganizations(
  db: SupabaseClient,
  userId: string,
): Promise<Organization[]> {
  const { data, error } = await db
    .from("organization_members")
    .select("role, organizations(id, name)")
    .eq("user_id", userId)
    .order("joined_at", { ascending: true });
  if (error) fail("Could not list organizations", error);
  return z.array(MembershipRow).parse(data);
}

/** Creates an organization with the caller as admin and returns its id. */
export async function createOrganization(db: SupabaseClient, name: string): Promise<string> {
  const { data, error } = await db.rpc("create_organization", { org_name: name });
  if (error) fail("Could not create the organization", error);
  return z.string().parse(data);
}

export async function listMembers(db: SupabaseClient, organizationId: string): Promise<Member[]> {
  const { data, error } = await db
    .from("organization_members")
    .select("user_id, email, role")
    .eq("organization_id", organizationId)
    .order("joined_at", { ascending: true });
  if (error) fail("Could not list members", error);
  return z.array(MemberRow).parse(data);
}

/** Pending invites; only admins see any. */
export async function listInvites(db: SupabaseClient, organizationId: string): Promise<Invite[]> {
  const { data, error } = await db
    .from("organization_invites")
    .select("id, email, role")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: true });
  if (error) fail("Could not list invites", error);
  return z.array(InviteRow).parse(data);
}

export async function createInvite(
  db: SupabaseClient,
  invite: { organizationId: string; email: string; role: Role },
): Promise<void> {
  const { error } = await db.from("organization_invites").insert({
    organization_id: invite.organizationId,
    email: invite.email.trim().toLowerCase(),
    role: invite.role,
  });
  if (!error) return;
  if (error.code === "23505") {
    throw new OrganizationError("That email already has an invite.");
  }
  if (error.code === "42501") {
    throw new OrganizationError("Only admins can invite people.");
  }
  fail("Could not create the invite", error);
}

/** Revokes (admin) or declines (the invited person) an invite. */
export async function deleteInvite(db: SupabaseClient, id: string): Promise<void> {
  const { error } = await db.from("organization_invites").delete().eq("id", id);
  if (error) fail("Could not remove the invite", error);
}

/** Invites waiting for this email, across organizations. */
export async function listMyInvites(db: SupabaseClient, email: string): Promise<MyInvite[]> {
  const { data, error } = await db
    .from("organization_invites")
    .select("id, role, organizations(id, name)")
    .eq("email", email.trim().toLowerCase())
    .order("created_at", { ascending: true });
  if (error) fail("Could not list invites", error);
  return z.array(MyInviteRow).parse(data);
}

/** Joins the invite's organization and returns its id. */
export async function acceptInvite(db: SupabaseClient, id: string): Promise<string> {
  const { data, error } = await db.rpc("accept_invite", { invite_id: id });
  if (error) {
    if (error.code === "P0002") throw new OrganizationError("That invite is no longer valid.");
    fail("Could not accept the invite", error);
  }
  return z.string().parse(data);
}

export async function setMemberRole(
  db: SupabaseClient,
  member: { organizationId: string; userId: string; role: Role },
): Promise<void> {
  const { error, count } = await db
    .from("organization_members")
    .update({ role: member.role }, { count: "exact" })
    .eq("organization_id", member.organizationId)
    .eq("user_id", member.userId);
  if (error) fail("Could not change the role", error);
  if (count === 0) throw new OrganizationError("Only admins can change roles.");
}

/** Removes a member (admin) or leaves the organization (yourself). */
export async function removeMember(
  db: SupabaseClient,
  member: { organizationId: string; userId: string },
): Promise<void> {
  const { error, count } = await db
    .from("organization_members")
    .delete({ count: "exact" })
    .eq("organization_id", member.organizationId)
    .eq("user_id", member.userId);
  if (error) fail("Could not remove the member", error);
  if (count === 0) throw new OrganizationError("Only admins can remove other members.");
}
