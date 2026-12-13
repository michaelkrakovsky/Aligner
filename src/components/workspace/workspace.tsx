"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { reorderJourneysAction, saveJourneyAction } from "@/app/maps/actions";
import { GoogleDocsProvider } from "@/components/google/google-docs-context";
import { FlowMapper } from "@/components/map/flow-mapper";
import type { RealityMap } from "@/lib/map/schema";
import type { JourneySummary } from "@/lib/maps/repository";
import type { Member, Organization } from "@/lib/orgs/repository";
import { JourneySidebar, type AuthorJourneys } from "./journey-sidebar";
import { TopNav } from "./top-nav";

const SAVE_DELAY_MS = 800;
const RETRY_DELAY_MS = 5000;

type SaveStatus = "saved" | "saving" | "error";

/**
 * The signed-in app: the organization's journeys on the left, the open map on
 * the right. Maps by other members open read-only, labeled with their author.
 */
export function Workspace({
  userId,
  email,
  organization,
  organizations,
  members,
  journeys: initialJourneys,
  map,
  authorId,
  googleConnected = false,
}: {
  userId: string;
  email: string | null;
  organization: Organization;
  organizations: Organization[];
  members: Member[];
  /** Every journey in the organization, each author's in rank order. */
  journeys: JourneySummary[];
  map: RealityMap;
  authorId: string;
  googleConnected?: boolean;
}) {
  const readOnly = authorId !== userId;
  const [journeys, setJourneys] = useState(initialJourneys);
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [sidebarError, setSidebarError] = useState<string | null>(null);

  // Debounced save: the latest unsaved map waits here until typing pauses.
  const pending = useRef<RealityMap | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const next = pending.current;
    if (!next) return;
    pending.current = null;
    setStatus("saving");
    const result = await saveJourneyAction(next);
    // A newer edit may have arrived while saving; it will report its own status.
    if (pending.current) return;
    if (result.ok) {
      setStatus("saved");
    } else {
      setStatus("error");
      pending.current = next;
      timer.current = window.setTimeout(() => void flushRef.current(), RETRY_DELAY_MS);
    }
  }, []);
  const flushRef = useRef(flush);

  const onChange = useCallback(
    (next: RealityMap) => {
      pending.current = next;
      setStatus("saving");
      setJourneys((list) =>
        list.map((j) => (j.id === next.id ? { ...j, name: next.name } : j)),
      );
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [flush],
  );

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (pending.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      // Switching journeys: save whatever is still waiting.
      void flush();
    };
  }, [flush]);

  const names = useMemo(
    () => new Map(members.map((m) => [m.userId, m.email ?? "Unnamed member"])),
    [members],
  );
  const mine = useMemo(() => journeys.filter((j) => j.authorId === userId), [journeys, userId]);
  const others = useMemo(() => {
    const groups = new Map<string, AuthorJourneys>();
    for (const j of journeys) {
      if (j.authorId === userId) continue;
      const group = groups.get(j.authorId) ?? {
        authorId: j.authorId,
        label: names.get(j.authorId) ?? "Former member",
        journeys: [],
      };
      group.journeys.push(j);
      groups.set(j.authorId, group);
    }
    return [...groups.values()];
  }, [journeys, userId, names]);

  const onReorder = useCallback(
    async (next: JourneySummary[]) => {
      const previous = journeys;
      setJourneys([...next, ...journeys.filter((j) => j.authorId !== userId)]);
      setSidebarError(null);
      const result = await reorderJourneysAction(next.map((j) => j.id));
      if (!result.ok) {
        setJourneys(previous);
        setSidebarError(result.error);
      }
    },
    [journeys, userId],
  );

  return (
    <div className="flex h-screen flex-col">
      <TopNav organizationId={organization.id} current="journeys" />
      <div className="flex min-h-0 flex-1">
        <JourneySidebar
          organization={organization}
          organizations={organizations}
          journeys={mine}
          others={others}
          activeId={map.id}
          email={email}
          onReorder={onReorder}
          error={sidebarError}
        />
        <GoogleDocsProvider initiallyConnected={googleConnected}>
          <FlowMapper
            initialMap={map}
            readOnly={readOnly}
            perspective={
              readOnly ? `${names.get(authorId) ?? "Former member"}'s view · read only` : "Your view"
            }
            onChange={readOnly ? undefined : onChange}
            status={readOnly ? undefined : <SaveIndicator status={status} />}
          />
        </GoogleDocsProvider>
      </div>
    </div>
  );
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  const text = {
    saved: "Saved",
    saving: "Saving…",
    error: "Couldn't save",
  }[status];
  return (
    <span
      role="status"
      className={`w-24 text-right text-xs ${
        status === "error" ? "text-rose-600" : "text-zinc-500"
      }`}
    >
      {text}
    </span>
  );
}
