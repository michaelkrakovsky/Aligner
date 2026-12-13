import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { OrganizationSettings } from "@/components/orgs/organization-settings";
import { TopNav } from "@/components/workspace/top-nav";
import { listInvites, listMembers, listMyOrganizations } from "@/lib/orgs/repository";
import { createClient, getUser } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Members · Aligner",
};

export default function OrganizationPage({ params }: PageProps<"/orgs/[orgId]">) {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center text-sm text-zinc-500">
          Loading members…
        </div>
      }
    >
      <Organization params={params} />
    </Suspense>
  );
}

async function Organization({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  if (!z.uuid().safeParse(orgId).success) notFound();

  const user = await getUser();
  if (!user) redirect("/login");
  const db = await createClient();
  const organization = (await listMyOrganizations(db, user.id)).find((o) => o.id === orgId);
  if (!organization) notFound();

  const [members, invites] = await Promise.all([
    listMembers(db, organization.id),
    organization.role === "admin" ? listInvites(db, organization.id) : Promise.resolve([]),
  ]);

  return (
    <>
      <TopNav organizationId={organization.id} current="members" />
      <OrganizationSettings
        organization={organization}
        members={members}
        invites={invites}
        userId={user.id}
      />
    </>
  );
}
