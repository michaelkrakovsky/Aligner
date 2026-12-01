import { describe, expect, it } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import {
  acceptInvite,
  createInvite,
  createOrganization,
  deleteInvite,
  listInvites,
  listMembers,
  listMyInvites,
  listMyOrganizations,
  OrganizationError,
  removeMember,
  setMemberRole,
} from "./repository";

const ORG = "0a4b8f2e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const acme = { id: ORG, name: "Acme" };

describe("listMyOrganizations", () => {
  it("returns the person's organizations with their role", async () => {
    const { db, queries } = fakeSupabase([
      { data: [{ role: "admin", organizations: acme }] },
    ]);

    expect(await listMyOrganizations(db, "u1")).toEqual([{ ...acme, role: "admin" }]);
    expect(queries[0].table).toBe("organization_members");
    expect(queries[0].calls).toContainEqual(["eq", "user_id", "u1"]);
  });

  it("throws when Supabase fails", async () => {
    const { db } = fakeSupabase([{ error: { message: "boom" } }]);
    await expect(listMyOrganizations(db, "u1")).rejects.toThrow("boom");
  });
});

describe("createOrganization", () => {
  it("calls create_organization and returns the new id", async () => {
    const { db, queries } = fakeSupabase([{ data: ORG }]);

    expect(await createOrganization(db, "Acme")).toBe(ORG);
    expect(queries[0].table).toBe("rpc:create_organization");
    expect(queries[0].calls[0]).toEqual(["rpc", { org_name: "Acme" }]);
  });
});

describe("members", () => {
  it("lists members of the organization", async () => {
    const { db, queries } = fakeSupabase([
      { data: [{ user_id: "u1", email: "a@example.com", role: "admin" }] },
    ]);

    expect(await listMembers(db, ORG)).toEqual([
      { userId: "u1", email: "a@example.com", role: "admin" },
    ]);
    expect(queries[0].calls).toContainEqual(["eq", "organization_id", ORG]);
  });

  it("changes a role", async () => {
    const { db, queries } = fakeSupabase([{ count: 1 }]);

    await setMemberRole(db, { organizationId: ORG, userId: "u2", role: "admin" });
    expect(queries[0].calls).toContainEqual(["update", { role: "admin" }, { count: "exact" }]);
    expect(queries[0].calls).toContainEqual(["eq", "user_id", "u2"]);
  });

  it("explains when nothing changed because the caller isn't an admin", async () => {
    const { db } = fakeSupabase([{ count: 0 }]);
    await expect(
      setMemberRole(db, { organizationId: ORG, userId: "u2", role: "admin" }),
    ).rejects.toThrow(OrganizationError);
  });

  it("explains the last-admin rule", async () => {
    const { db } = fakeSupabase([
      { error: { message: "An organization needs at least one admin" } },
    ]);
    await expect(removeMember(db, { organizationId: ORG, userId: "u1" })).rejects.toThrow(
      "An organization needs at least one admin.",
    );
  });

  it("removes a member", async () => {
    const { db, queries } = fakeSupabase([{ count: 1 }]);

    await removeMember(db, { organizationId: ORG, userId: "u2" });
    expect(queries[0].calls[0]).toEqual(["delete", { count: "exact" }]);
  });
});

describe("invites", () => {
  it("stores the email lowercased", async () => {
    const { db, queries } = fakeSupabase([{}]);

    await createInvite(db, { organizationId: ORG, email: " Bob@Example.com ", role: "member" });
    expect(queries[0].calls[0]).toEqual([
      "insert",
      { organization_id: ORG, email: "bob@example.com", role: "member" },
    ]);
  });

  it("explains a duplicate invite", async () => {
    const { db } = fakeSupabase([{ error: { message: "duplicate key", code: "23505" } }]);
    await expect(
      createInvite(db, { organizationId: ORG, email: "bob@example.com", role: "member" }),
    ).rejects.toThrow("That email already has an invite.");
  });

  it("lists pending invites for admins", async () => {
    const rows = [{ id: "i1", email: "bob@example.com", role: "member" }];
    const { db } = fakeSupabase([{ data: rows }]);
    expect(await listInvites(db, ORG)).toEqual(rows);
  });

  it("lists invites sent to the person, with the organization's name", async () => {
    const { db, queries } = fakeSupabase([
      { data: [{ id: "i1", role: "member", organizations: acme }] },
    ]);

    expect(await listMyInvites(db, "Bob@Example.com")).toEqual([
      { id: "i1", role: "member", organization: acme },
    ]);
    expect(queries[0].calls).toContainEqual(["eq", "email", "bob@example.com"]);
  });

  it("accepts an invite through accept_invite", async () => {
    const { db, queries } = fakeSupabase([{ data: ORG }]);

    expect(await acceptInvite(db, "i1")).toBe(ORG);
    expect(queries[0].calls[0]).toEqual(["rpc", { invite_id: "i1" }]);
  });

  it("explains an invite that no longer exists", async () => {
    const { db } = fakeSupabase([{ error: { message: "Invite not found", code: "P0002" } }]);
    await expect(acceptInvite(db, "i1")).rejects.toThrow("That invite is no longer valid.");
  });

  it("deletes an invite", async () => {
    const { db, queries } = fakeSupabase([{}]);
    await deleteInvite(db, "i1");
    expect(queries[0].calls).toEqual([["delete"], ["eq", "id", "i1"]]);
  });
});
