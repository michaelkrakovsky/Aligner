"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  acceptInvite,
  createInvite,
  createOrganization,
  deleteInvite,
  listMembers,
  listMyOrganizations,
  OrganizationError,
  removeMember,
  RoleSchema,
  setMemberRole,
} from "@/lib/orgs/repository";
import { rememberOrganization } from "@/lib/orgs/session";
import { createClient, getUser } from "@/lib/supabase/server";

// Every action re-checks the session rather than trusting the caller; row
// level security decides what the person may actually change.
async function signedIn() {
  const user = await getUser();
  if (!user) redirect("/login");
  return { user, db: await createClient() };
}

export type FormState = { error?: string; message?: string };
export type ActionResult = { ok: true } | { ok: false; error: string };

function message(err: unknown, fallback: string): string {
  if (err instanceof OrganizationError) return err.message;
  console.error(err);
  return fallback;
}

const OrganizationName = z
  .string()
  .trim()
  .min(1, "Give the organization a name.")
  .max(120, "Keep the name under 120 characters.");

export async function createOrganizationAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = OrganizationName.safeParse(formData.get("name") ?? "");
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { db } = await signedIn();
  let id: string;
  try {
    id = await createOrganization(db, parsed.data);
  } catch (err) {
    return { error: message(err, "Could not create the organization.") };
  }
  await rememberOrganization(id);
  redirect("/maps");
}

/** Opens another of the person's organizations. */
export async function switchOrganizationAction(organizationId: unknown): Promise<void> {
  const parsed = z.uuid().safeParse(organizationId);
  const { user, db } = await signedIn();
  if (parsed.success) {
    const organizations = await listMyOrganizations(db, user.id);
    if (organizations.some((o) => o.id === parsed.data)) {
      await rememberOrganization(parsed.data);
    }
  }
  redirect("/maps");
}

const InviteForm = z.object({
  organizationId: z.uuid(),
  email: z.email("Enter a valid email address.").transform((e) => e.toLowerCase()),
  role: RoleSchema,
});

export async function inviteMemberAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = InviteForm.safeParse({
    organizationId: formData.get("organizationId"),
    email: String(formData.get("email") ?? "").trim(),
    role: formData.get("role") ?? "member",
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { db } = await signedIn();
  try {
    const members = await listMembers(db, parsed.data.organizationId);
    if (members.some((m) => m.email === parsed.data.email)) {
      return { error: `${parsed.data.email} is already a member.` };
    }
    await createInvite(db, parsed.data);
  } catch (err) {
    return { error: message(err, "Could not send the invite.") };
  }
  refresh();
  return {
    message: `Invited ${parsed.data.email}. They'll see the invite when they sign in with that email.`,
  };
}

/** Revokes an invite (admins) or declines one sent to you. */
export async function deleteInviteAction(id: unknown): Promise<ActionResult> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "Invalid invite." };
  const { db } = await signedIn();
  try {
    await deleteInvite(db, parsed.data);
  } catch (err) {
    return { ok: false, error: message(err, "Could not remove the invite.") };
  }
  refresh();
  return { ok: true };
}

export async function acceptInviteAction(id: unknown): Promise<ActionResult> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "Invalid invite." };
  const { db } = await signedIn();
  let organizationId: string;
  try {
    organizationId = await acceptInvite(db, parsed.data);
  } catch (err) {
    return { ok: false, error: message(err, "Could not accept the invite.") };
  }
  await rememberOrganization(organizationId);
  redirect("/maps");
}

const MemberChange = z.object({ organizationId: z.uuid(), userId: z.uuid() });

export async function setMemberRoleAction(input: unknown): Promise<ActionResult> {
  const parsed = MemberChange.extend({ role: RoleSchema }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid role change." };
  const { db } = await signedIn();
  try {
    await setMemberRole(db, parsed.data);
  } catch (err) {
    return { ok: false, error: message(err, "Could not change the role.") };
  }
  refresh();
  return { ok: true };
}

/** Removes someone (admins), or leaves when it's yourself. */
export async function removeMemberAction(input: unknown): Promise<ActionResult> {
  const parsed = MemberChange.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid member." };
  const { user, db } = await signedIn();
  try {
    await removeMember(db, parsed.data);
  } catch (err) {
    return { ok: false, error: message(err, "Could not remove the member.") };
  }
  if (parsed.data.userId === user.id) redirect("/maps");
  refresh();
  return { ok: true };
}
