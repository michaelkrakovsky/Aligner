import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CreateOrganizationForm } from "@/components/orgs/create-organization-form";
import { PendingInvites } from "@/components/orgs/pending-invites";
import { listMyInvites, listMyOrganizations } from "@/lib/orgs/repository";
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
  const [organizations, invites] = await Promise.all([
    listMyOrganizations(db, user.id),
    user.email ? listMyInvites(db, user.email) : Promise.resolve([]),
  ]);

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-8 px-6 py-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {organizations.length ? "Organizations" : "Welcome to Aligner"}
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

      {organizations.length > 0 && (
        <Link href="/maps" className="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
          ← Back to journeys
        </Link>
      )}
    </main>
  );
}
