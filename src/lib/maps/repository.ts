import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { RealityMapSchema, type RealityMap } from "@/lib/map/schema";

/**
 * Reads and writes maps in Supabase. Callers pass a client acting as the
 * signed-in user, so row level security limits every query to maps in their
 * organizations, and writes to the maps they authored.
 */

/** A journey in the list; authorId is whose perspective the map is. */
export type JourneySummary = { id: string; name: string; authorId: string };

/** A loaded map with who wrote it and which organization holds it. */
export type Journey = { map: RealityMap; authorId: string; workspaceId: string };

const SummaryRow = z
  .object({ id: z.string(), name: z.string(), owner_id: z.string() })
  .transform(({ id, name, owner_id }) => ({ id, name, authorId: owner_id }));
const MapRow = z.object({
  id: z.string(),
  name: z.string(),
  owner_id: z.string(),
  workspace_id: z.string(),
  data: z.unknown(),
});

export const UNTITLED = "Untitled journey";

function columnName(map: RealityMap): string {
  return map.name.trim() || UNTITLED;
}

/** Every journey in the organization, each author's in their stack-rank order. */
export async function listJourneys(
  db: SupabaseClient,
  workspaceId: string,
): Promise<JourneySummary[]> {
  const { data, error } = await db
    .from("maps")
    .select("id, name, owner_id")
    .eq("workspace_id", workspaceId)
    .order("rank", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Could not list journeys: ${error.message}`);
  return z.array(SummaryRow).parse(data);
}

export async function getJourney(
  db: SupabaseClient,
  id: string,
): Promise<Journey | null> {
  const { data, error } = await db
    .from("maps")
    .select("id, name, owner_id, workspace_id, data")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Could not load journey: ${error.message}`);
  if (!data) return null;
  const row = MapRow.parse(data);
  const map = RealityMapSchema.parse(row.data);
  // The row is the source of truth for identity and the listed name.
  return {
    map: { ...map, id: row.id, name: map.name || row.name },
    authorId: row.owner_id,
    workspaceId: row.workspace_id,
  };
}

/** Adds a journey at the bottom of the author's list and returns its id. */
export async function createJourney(
  db: SupabaseClient,
  owner: { workspaceId: string; authorId: string },
  map: RealityMap,
): Promise<string> {
  const last = await db
    .from("maps")
    .select("rank")
    .eq("workspace_id", owner.workspaceId)
    .eq("owner_id", owner.authorId)
    .order("rank", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (last.error) throw new Error(`Could not create journey: ${last.error.message}`);
  const rank = last.data ? Number(last.data.rank) + 1 : 0;

  const { data, error } = await db
    .from("maps")
    .insert({
      workspace_id: owner.workspaceId,
      owner_id: owner.authorId,
      name: columnName(map),
      rank,
      data: map,
    })
    .select("id")
    .single();
  if (error) throw new Error(`Could not create journey: ${error.message}`);
  return z.object({ id: z.string() }).parse(data).id;
}

export async function saveJourney(
  db: SupabaseClient,
  map: RealityMap,
): Promise<void> {
  const { error, count } = await db
    .from("maps")
    .update({ name: columnName(map), data: map }, { count: "exact" })
    .eq("id", map.id);
  if (error) throw new Error(`Could not save journey: ${error.message}`);
  if (count === 0) throw new Error("Journey not found");
}

/** Stores the author's new stack rank: the first id becomes rank 0. */
export async function reorderJourneys(
  db: SupabaseClient,
  ids: string[],
): Promise<void> {
  const results = await Promise.all(
    ids.map((id, rank) => db.from("maps").update({ rank }).eq("id", id)),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) {
    throw new Error(`Could not reorder journeys: ${failed.error.message}`);
  }
}

export async function deleteJourney(db: SupabaseClient, id: string): Promise<void> {
  const { error } = await db.from("maps").delete().eq("id", id);
  if (error) throw new Error(`Could not delete journey: ${error.message}`);
}
