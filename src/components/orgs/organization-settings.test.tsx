// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/app/orgs/actions", () => ({
  inviteMemberAction: vi.fn(async () => ({ message: "Invited bob@example.com." })),
  deleteInviteAction: vi.fn(async () => ({ ok: true })),
  setMemberRoleAction: vi.fn(async () => ({ ok: false, error: "An organization needs at least one admin." })),
  removeMemberAction: vi.fn(async () => ({ ok: true })),
}));

import {
  deleteInviteAction,
  inviteMemberAction,
  removeMemberAction,
  setMemberRoleAction,
} from "@/app/orgs/actions";
import { OrganizationSettings } from "./organization-settings";

const ORG = "11111111-1111-4111-8111-111111111111";
const ME = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SAM = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const members = [
  { userId: ME, email: "me@example.com", role: "admin" as const },
  { userId: SAM, email: "sam@example.com", role: "member" as const },
];
const invites = [{ id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", email: "bob@example.com", role: "member" as const }];

function renderAs(role: "admin" | "member") {
  return render(
    <OrganizationSettings
      organization={{ id: ORG, name: "Acme Labs", role }}
      members={members}
      invites={role === "admin" ? invites : []}
      userId={ME}
    />,
  );
}

describe("OrganizationSettings", () => {
  it("lists members and marks the signed-in person", () => {
    renderAs("admin");
    const list = screen.getByRole("list", { name: "Members" });
    expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      expect.stringContaining("me@example.com (you)"),
      expect.stringContaining("sam@example.com"),
    ]);
  });

  it("lets admins invite by email", async () => {
    renderAs("admin");
    await userEvent.type(screen.getByLabelText("Email to invite"), "bob@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Invite" }));

    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Invited bob@example.com."));
    const form = vi.mocked(inviteMemberAction).mock.calls[0][1];
    expect(Object.fromEntries(form)).toEqual({
      organizationId: ORG,
      email: "bob@example.com",
      role: "member",
    });
  });

  it("lets admins revoke a pending invite", async () => {
    renderAs("admin");
    const pending = screen.getByRole("list", { name: "Pending invites" });
    await userEvent.click(within(pending).getByRole("button", { name: "Revoke" }));
    expect(deleteInviteAction).toHaveBeenCalledWith(invites[0].id);
  });

  it("shows why a role change was refused", async () => {
    renderAs("admin");
    await userEvent.selectOptions(screen.getByLabelText("Role for me@example.com"), "member");

    expect(setMemberRoleAction).toHaveBeenCalledWith({ organizationId: ORG, userId: ME, role: "member" });
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe("An organization needs at least one admin."),
    );
  });

  it("asks before removing someone", async () => {
    renderAs("admin");
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const remove = screen.getByRole("button", { name: "Remove" });

    await userEvent.click(remove);
    expect(removeMemberAction).not.toHaveBeenCalled();
    await userEvent.click(remove);
    expect(removeMemberAction).toHaveBeenCalledWith({ organizationId: ORG, userId: SAM });
  });

  it("gives members a read-only list and a way to leave", () => {
    renderAs("member");
    expect(screen.queryByLabelText("Email to invite")).toBeNull();
    expect(screen.queryByLabelText("Role for sam@example.com")).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    expect(screen.getByRole("button", { name: "Leave" })).toBeDefined();
  });
});
