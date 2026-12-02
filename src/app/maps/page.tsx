import { redirect } from "next/navigation";
import { Suspense } from "react";
import { medicalTestingTemplate } from "@/lib/map/template";
import { createJourney, listJourneys } from "@/lib/maps/repository";
import { loadOrganizations } from "@/lib/orgs/session";
import { createClient, getUser } from "@/lib/supabase/server";

export default function MapsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <OpenFirstJourney />
    </Suspense>
  );
}

/**
 * Opens the person's top-ranked journey in their organization, else the
 * organization's first; an empty organization starts with the template.
 * Someone in no organization goes to create or join one.
 */
async function OpenFirstJourney(): Promise<never> {
  const user = await getUser();
  if (!user) redirect("/login");
  const db = await createClient();
  const { active } = await loadOrganizations(db, user.id);
  if (!active) redirect("/orgs");

  const journeys = await listJourneys(db, active.id);
  const mine = journeys.find((j) => j.authorId === user.id);
  const id =
    mine?.id ??
    journeys[0]?.id ??
    (await createJourney(
      db,
      { workspaceId: active.id, authorId: user.id },
      medicalTestingTemplate(),
    ));
  redirect(`/maps/${id}`);
}

function Loading() {
  return (
    <div className="flex h-screen items-center justify-center text-sm text-zinc-500">
      Loading your journeys…
    </div>
  );
}
