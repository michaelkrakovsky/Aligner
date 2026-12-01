import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fakeSupabase, type RecordedQuery } from "@/test/fake-supabase";

const ME = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SAM = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ORG = "11111111-1111-4111-8111-111111111111";
const INVITE = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const state = vi.hoisted(() => ({
  db: null as unknown,
  user: null as { id: string; email: string | null } | null,
  cookies: new Map<string, string>(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  getUser: vi.fn(async () => state.user),
  createClient: vi.fn(async () => state.db),
}));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) =>
      state.cookies.has(name) ? { value: state.cookies.get(name) } : undefined,
    set: (name: string, value: string) => state.cookies.set(name, value),
  })),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT ${path}`);
  }),
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

import { refresh } from "next/cache";
import {
  acceptInviteAction,
  createOrganizationAction,
  deleteInviteAction,
  inviteMemberAction,
  removeMemberAction,
  setMemberRoleAction,
  switchOrganizationAction,
} from "./actions";

let queries: RecordedQuery[];

function useDb(results: Parameters<typeof fakeSupabase>[0]) {
  const fake = fakeSupabase(results);
  state.db = fake.db as SupabaseClient;
  queries = fake.queries;
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

beforeEach(() => {
  state.user = { id: ME, email: "me@example.com" };
  state.cookies.clear();
  useDb([]);
});

describe("createOrganizationAction", () => {
  it("rejects a blank name without calling Supabase", async () => {
    expect(await createOrganizationAction({}, form({ name: "   " }))).toEqual({
      error: "Give the organization a name.",
    });
    expect(queries).toEqual([]);
  });

  it("creates the organization, makes it active and opens it", async () => {
    useDb([{ data: ORG }]);
    await expect(createOrganizationAction({}, form({ name: " Acme " }))).rejects.toThrow(
      "REDIRECT /maps",
    );
    expect(queries[0].calls[0]).toEqual(["rpc", { org_name: "Acme" }]);
    expect(state.cookies.get("aligner_org")).toBe(ORG);
  });

  it("sends signed-out people to sign in", async () => {
    state.user = null;
    await expect(createOrganizationAction({}, form({ name: "Acme" }))).rejects.toThrow(
      "REDIRECT /login",
    );
  });
});

describe("switchOrganizationAction", () => {
  it("only switches to an organization the person belongs to", async () => {
    useDb([{ data: [{ role: "member", organizations: { id: ORG, name: "Acme" } }] }]);
    await expect(switchOrganizationAction(ORG)).rejects.toThrow("REDIRECT /maps");
    expect(state.cookies.get("aligner_org")).toBe(ORG);

    state.cookies.clear();
    useDb([{ data: [] }]);
    await expect(switchOrganizationAction(ORG)).rejects.toThrow("REDIRECT /maps");
    expect(state.cookies.has("aligner_org")).toBe(false);
  });
});

describe("inviteMemberAction", () => {
  it("validates the email", async () => {
    const result = await inviteMemberAction(
      {},
      form({ organizationId: ORG, email: "not-an-email", role: "member" }),
    );
    expect(result).toEqual({ error: "Enter a valid email address." });
    expect(queries).toEqual([]);
  });

  it("rejects an unknown role", async () => {
    const result = await inviteMemberAction(
      {},
      form({ organizationId: ORG, email: "bob@example.com", role: "owner" }),
    );
    expect(result.error).toBeDefined();
    expect(queries).toEqual([]);
  });

  it("won't invite someone who is already a member", async () => {
    useDb([{ data: [{ user_id: SAM, email: "sam@example.com", role: "member" }] }]);
    const result = await inviteMemberAction(
      {},
      form({ organizationId: ORG, email: "Sam@Example.com", role: "member" }),
    );
    expect(result).toEqual({ error: "sam@example.com is already a member." });
    expect(queries).toHaveLength(1);
  });

  it("invites by lowercased email", async () => {
    useDb([{ data: [] }, {}]);
    const result = await inviteMemberAction(
      {},
      form({ organizationId: ORG, email: "Bob@Example.com", role: "admin" }),
    );
    expect(result.message).toContain("Invited bob@example.com");
    expect(queries[1].calls[0]).toEqual([
      "insert",
      { organization_id: ORG, email: "bob@example.com", role: "admin" },
    ]);
    expect(refresh).toHaveBeenCalled();
  });

  it("explains when the person isn't an admin", async () => {
    useDb([{ data: [] }, { error: { message: "row-level security", code: "42501" } }]);
    const result = await inviteMemberAction(
      {},
      form({ organizationId: ORG, email: "bob@example.com", role: "member" }),
    );
    expect(result).toEqual({ error: "Only admins can invite people." });
  });
});

describe("invite responses", () => {
  it("accepts an invite and opens the organization", async () => {
    useDb([{ data: ORG }]);
    await expect(acceptInviteAction(INVITE)).rejects.toThrow("REDIRECT /maps");
    expect(state.cookies.get("aligner_org")).toBe(ORG);
  });

  it("rejects ids that aren't uuids", async () => {
    expect(await acceptInviteAction("nope")).toEqual({ ok: false, error: "Invalid invite." });
    expect(await deleteInviteAction("nope")).toEqual({ ok: false, error: "Invalid invite." });
    expect(queries).toEqual([]);
  });

  it("declines or revokes an invite", async () => {
    useDb([{}]);
    expect(await deleteInviteAction(INVITE)).toEqual({ ok: true });
    expect(queries[0].calls).toEqual([["delete"], ["eq", "id", INVITE]]);
  });
});

describe("member changes", () => {
  it("changes a role", async () => {
    useDb([{ count: 1 }]);
    expect(await setMemberRoleAction({ organizationId: ORG, userId: SAM, role: "admin" })).toEqual({
      ok: true,
    });
  });

  it("rejects an invalid role change", async () => {
    expect(
      await setMemberRoleAction({ organizationId: ORG, userId: SAM, role: "owner" }),
    ).toEqual({ ok: false, error: "Invalid role change." });
  });

  it("passes on the last-admin rule", async () => {
    useDb([{ error: { message: "An organization needs at least one admin" } }]);
    expect(await removeMemberAction({ organizationId: ORG, userId: ME })).toEqual({
      ok: false,
      error: "An organization needs at least one admin.",
    });
  });

  it("goes back to the journeys after leaving", async () => {
    useDb([{ count: 1 }]);
    await expect(removeMemberAction({ organizationId: ORG, userId: ME })).rejects.toThrow(
      "REDIRECT /maps",
    );
  });

  it("stays on the page after removing someone else", async () => {
    useDb([{ count: 1 }]);
    expect(await removeMemberAction({ organizationId: ORG, userId: SAM })).toEqual({ ok: true });
    expect(refresh).toHaveBeenCalled();
  });
});
