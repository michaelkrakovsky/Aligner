import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CreateOrganizationForm } from "@/components/orgs/create-organization-form";
import { PendingInvites } from "@/components/orgs/pending-invites";
import { TopNav } from "@/components/workspace/top-nav";
import { listMyInvites } from "@/lib/orgs/repository";
import { loadOrganizations } from "@/lib/orgs/session";
import { createClient, getUser } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Organizations · Aligner",
};

export default function OrganizationsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center text-sm text-zinc-500">
          Loading…
        </div>
      }
    >
      <Organizations />
    </Suspense>
  );
}

/** Join an organization you were invited to, or start a new one. */
async function Organizations() {
  const user = await getUser();
  if (!user) redirect("/login");
  const db = await createClient();
  const [{ active }, invites] = await Promise.all([
    loadOrganizations(db, user.id),
    user.email ? listMyInvites(db, user.email) : Promise.resolve([]),
  ]);

  return (
    <div className="flex min-h-screen flex-col">
      {/* Someone in no organization has nowhere else to go yet. */}
      {active && <TopNav organizationId={active.id} current="organizations" />}
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-8 px-6 py-10">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {active ? "Organizations" : "Welcome to Aligner"}
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Everyone in an organization maps the work they see, and can see what the others mapped.
          </p>
        </div>

        {invites.length > 0 && (
          <section aria-labelledby="invites-heading" className="flex flex-col gap-3">
            <h2 id="invites-heading" className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
              You&apos;re invited
            </h2>
            <PendingInvites invites={invites} />
          </section>
        )}

        <section aria-labelledby="create-heading" className="flex flex-col gap-3">
          <h2 id="create-heading" className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Start a new organization
          </h2>
          <CreateOrganizationForm />
        </section>
      </main>
    </div>
  );
}
