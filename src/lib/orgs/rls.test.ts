import { beforeEach, describe, expect, it } from "vitest";
import { startDatabase, type TestDatabase, type TestUser } from "@/test/postgres";

// Applies the real migrations to an in-memory Postgres and checks what each
// person can and can't do under row level security.

const ORGS_MIGRATION = "20261201000000_organizations.sql";

let db: TestDatabase;
let alice: TestUser;
let bob: TestUser;
let carol: TestUser;

async function createOrg(user: TestUser, name: string): Promise<string> {
  const [row] = await db.as<{ id: string }>(user, "select public.create_organization($1) as id", [
    name,
  ]);
  return row.id;
}

async function invite(admin: TestUser, org: string, email: string, role = "member") {
  const [row] = await db.as<{ id: string }>(
    admin,
    `insert into public.organization_invites (organization_id, email, role, invited_by)
     values ($1, $2, $3, auth.uid()) returning id`,
    [org, email, role],
  );
  return row.id;
}

async function createMap(user: TestUser, org: string, name: string): Promise<string> {
  const [row] = await db.as<{ id: string }>(
    user,
    `insert into public.maps (workspace_id, name, rank, data)
     values ($1, $2, 0, '{}') returning id`,
    [org, name],
  );
  return row.id;
}

async function join(user: TestUser, org: string, admin: TestUser) {
  const id = await invite(admin, org, user.email);
  await db.as(user, "select public.accept_invite($1)", [id]);
}

describe("moving existing maps into organizations", () => {
  it("gives each existing owner an organization of their own, as admin", async () => {
    db = await startDatabase();
    await db.migrate({ until: ORGS_MIGRATION });
    alice = await db.addUser("Alice@Example.com");
    bob = await db.addUser("bob@example.com");
    for (const [owner, name] of [
      [alice, "Intake"],
      [alice, "Billing"],
      [bob, "Hiring"],
    ] as const) {
      await db.pg.query(
        "insert into public.maps (owner_id, name, rank, data) values ($1, $2, 0, '{}')",
        [owner.id, name],
      );
    }

    await db.migrate({ from: ORGS_MIGRATION });

    const orgs = await db.as<{ name: string; role: string; email: string }>(
      alice,
      `select o.name, m.role, m.email from public.organizations o
       join public.organization_members m on m.organization_id = o.id`,
    );
    expect(orgs).toEqual([{ name: "alice's organization", role: "admin", email: "alice@example.com" }]);

    const aliceMaps = await db.as<{ name: string }>(alice, "select name from public.maps order by name");
    expect(aliceMaps.map((m) => m.name)).toEqual(["Billing", "Intake"]);
    const bobMaps = await db.as<{ name: string }>(bob, "select name from public.maps");
    expect(bobMaps.map((m) => m.name)).toEqual(["Hiring"]);
  });
});

describe("organizations", () => {
  let org: string;

  beforeEach(async () => {
    db = await startDatabase();
    await db.migrate();
    alice = await db.addUser("alice@example.com");
    bob = await db.addUser("bob@example.com");
    carol = await db.addUser("carol@example.com");
    org = await createOrg(alice, "  Acme Labs ");
  });

  it("makes the creator the first admin", async () => {
    const rows = await db.as(alice, "select name from public.organizations");
    expect(rows).toEqual([{ name: "Acme Labs" }]);
    const members = await db.as(alice, "select user_id, role, email from public.organization_members");
    expect(members).toEqual([{ user_id: alice.id, role: "admin", email: "alice@example.com" }]);
  });

  it("hides the organization from people outside it", async () => {
    expect(await db.as(bob, "select * from public.organizations")).toEqual([]);
    expect(await db.as(bob, "select * from public.organization_members")).toEqual([]);
  });

  it("can't be created signed out or inserted directly", async () => {
    await expect(db.as(null, "select public.create_organization('x')")).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      db.as(bob, "insert into public.organizations (name) values ('Sneaky')"),
    ).rejects.toThrow(/permission denied/);
  });

  it("only admins can rename it", async () => {
    await join(bob, org, alice);
    expect(await db.as(bob, "update public.organizations set name = 'Mine' returning id")).toEqual([]);
    expect(
      await db.as(alice, "update public.organizations set name = 'Acme' returning name"),
    ).toEqual([{ name: "Acme" }]);
  });

  describe("invites", () => {
    it("lets the invited person see the invite and the organization's name", async () => {
      await invite(alice, org, "bob@example.com");

      expect(await db.as(bob, "select email, role from public.organization_invites")).toEqual([
        { email: "bob@example.com", role: "member" },
      ]);
      expect(await db.as(bob, "select name from public.organizations")).toEqual([
        { name: "Acme Labs" },
      ]);
      expect(await db.as(carol, "select * from public.organization_invites")).toEqual([]);
      expect(await db.as(carol, "select * from public.organizations")).toEqual([]);
    });

    it("can only be sent by admins", async () => {
      await join(bob, org, alice);
      await expect(invite(bob, org, "carol@example.com")).rejects.toThrow(/row-level security/);
      await expect(invite(carol, org, "carol@example.com")).rejects.toThrow(/row-level security/);
    });

    it("can't be sent twice to the same email", async () => {
      await invite(alice, org, "bob@example.com");
      await expect(invite(alice, org, "bob@example.com")).rejects.toThrow(/duplicate key/);
    });

    it("joins the organization with the invited role, once accepted", async () => {
      const id = await invite(alice, org, "bob@example.com", "admin");
      await db.as(bob, "select public.accept_invite($1)", [id]);

      const members = await db.as(bob, "select user_id, role from public.organization_members order by role");
      expect(members).toHaveLength(2);
      expect(members).toContainEqual({ user_id: bob.id, role: "admin" });
      expect(await db.as(alice, "select * from public.organization_invites")).toEqual([]);
    });

    it("can't be accepted by someone else", async () => {
      const id = await invite(alice, org, "bob@example.com");
      await expect(db.as(carol, "select public.accept_invite($1)", [id])).rejects.toThrow(
        /Invite not found/,
      );
      expect(await db.as(carol, "select * from public.organization_members")).toEqual([]);
    });

    it("can be declined by the invited person or revoked by an admin", async () => {
      const first = await invite(alice, org, "bob@example.com");
      await db.as(carol, "delete from public.organization_invites where id = $1", [first]);
      expect(await db.as(alice, "select id from public.organization_invites")).toHaveLength(1);

      await db.as(bob, "delete from public.organization_invites where id = $1", [first]);
      const second = await invite(alice, org, "carol@example.com");
      await db.as(alice, "delete from public.organization_invites where id = $1", [second]);
      expect(await db.as(alice, "select id from public.organization_invites")).toEqual([]);
    });
  });

  describe("members", () => {
    beforeEach(async () => {
      await join(bob, org, alice);
    });

    it("can't make themselves admin", async () => {
      const rows = await db.as(
        bob,
        "update public.organization_members set role = 'admin' where user_id = auth.uid() returning role",
      );
      expect(rows).toEqual([]);
    });

    it("can't be added directly", async () => {
      await expect(
        db.as(
          carol,
          "insert into public.organization_members (organization_id, user_id, role) values ($1, auth.uid(), 'admin')",
          [org],
        ),
      ).rejects.toThrow(/permission denied/);
    });

    it("can leave, and admins can remove them", async () => {
      await db.as(bob, "delete from public.organization_members where user_id = auth.uid()");
      expect(await db.as(bob, "select * from public.organizations")).toEqual([]);

      await join(carol, org, alice);
      await db.as(alice, "delete from public.organization_members where user_id = $1", [carol.id]);
      expect(await db.as(alice, "select user_id from public.organization_members")).toEqual([
        { user_id: alice.id },
      ]);
    });

    it("can't remove other members", async () => {
      expect(
        await db.as(bob, "delete from public.organization_members where user_id = $1 returning user_id", [
          alice.id,
        ]),
      ).toEqual([]);
    });

    it("always leaves at least one admin", async () => {
      await expect(
        db.as(alice, "delete from public.organization_members where user_id = auth.uid()"),
      ).rejects.toThrow(/at least one admin/);
      await expect(
        db.as(alice, "update public.organization_members set role = 'member' where user_id = auth.uid()"),
      ).rejects.toThrow(/at least one admin/);

      await db.as(alice, "update public.organization_members set role = 'admin' where user_id = $1", [
        bob.id,
      ]);
      await db.as(alice, "delete from public.organization_members where user_id = auth.uid()");
      expect(await db.as(bob, "select user_id, role from public.organization_members")).toEqual([
        { user_id: bob.id, role: "admin" },
      ]);
    });

    it("are removed with their account, even the last admin", async () => {
      await db.pg.query("delete from auth.users where id = $1", [alice.id]);
      expect(await db.as(bob, "select user_id from public.organization_members")).toEqual([
        { user_id: bob.id },
      ]);
    });
  });

  describe("maps", () => {
    let aliceMap: string;

    beforeEach(async () => {
      await join(bob, org, alice);
      aliceMap = await createMap(alice, org, "Intake");
    });

    it("are readable by every member, with their author", async () => {
      expect(await db.as(bob, "select name, owner_id from public.maps")).toEqual([
        { name: "Intake", owner_id: alice.id },
      ]);
      expect(await db.as(carol, "select * from public.maps")).toEqual([]);
    });

    it("can only be created by members, as themselves", async () => {
      await expect(createMap(carol, org, "Sneaky")).rejects.toThrow(/row-level security/);
      await expect(
        db.as(
          bob,
          `insert into public.maps (owner_id, workspace_id, name, rank, data)
           values ($1, $2, 'Forged', 0, '{}')`,
          [alice.id, org],
        ),
      ).rejects.toThrow(/row-level security/);
    });

    it("can only be edited by their author", async () => {
      expect(
        await db.as(bob, "update public.maps set name = 'Mine' where id = $1 returning id", [aliceMap]),
      ).toEqual([]);
      expect(
        await db.as(alice, "update public.maps set name = 'Intake v2' where id = $1 returning name", [
          aliceMap,
        ]),
      ).toEqual([{ name: "Intake v2" }]);
    });

    it("can't be moved into an organization the author isn't in", async () => {
      const other = await createOrg(carol, "Elsewhere");
      await expect(
        db.as(alice, "update public.maps set workspace_id = $1 where id = $2", [other, aliceMap]),
      ).rejects.toThrow(/row-level security/);
    });

    it("can be deleted by their author or an admin, not other members", async () => {
      const bobMap = await createMap(bob, org, "Hiring");
      expect(
        await db.as(bob, "delete from public.maps where id = $1 returning id", [aliceMap]),
      ).toEqual([]);
      expect(
        await db.as(alice, "delete from public.maps where id = $1 returning id", [bobMap]),
      ).toEqual([{ id: bobMap }]);
      expect(
        await db.as(alice, "delete from public.maps where id = $1 returning id", [aliceMap]),
      ).toEqual([{ id: aliceMap }]);
    });

    it("are no longer readable after leaving", async () => {
      await db.as(bob, "delete from public.organization_members where user_id = auth.uid()");
      expect(await db.as(bob, "select * from public.maps")).toEqual([]);
    });
  });
});
