// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/app/orgs/actions", () => ({
  createOrganizationAction: vi.fn(async () => ({ error: "Give the organization a name." })),
  acceptInviteAction: vi.fn(async () => ({ ok: false, error: "That invite is no longer valid." })),
  deleteInviteAction: vi.fn(async () => ({ ok: true })),
}));

import {
  acceptInviteAction,
  createOrganizationAction,
  deleteInviteAction,
} from "@/app/orgs/actions";
import { CreateOrganizationForm } from "./create-organization-form";
import { PendingInvites } from "./pending-invites";

const invite = {
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  role: "member" as const,
  organization: { id: "11111111-1111-4111-8111-111111111111", name: "Acme Labs" },
};

describe("CreateOrganizationForm", () => {
  it("submits the name and shows errors", async () => {
    render(<CreateOrganizationForm />);
    await userEvent.type(screen.getByLabelText("Organization name"), "Acme Labs");
    await userEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe("Give the organization a name."),
    );
    const form = vi.mocked(createOrganizationAction).mock.calls[0][1];
    expect(form.get("name")).toBe("Acme Labs");
  });
});

describe("PendingInvites", () => {
  it("joins an organization and shows why it failed", async () => {
    render(<PendingInvites invites={[invite]} />);
    expect(screen.getByText("Acme Labs")).toBeDefined();

    await userEvent.click(screen.getByRole("button", { name: "Join Acme Labs" }));
    expect(acceptInviteAction).toHaveBeenCalledWith(invite.id);
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe("That invite is no longer valid."),
    );
  });

  it("declines an invite", async () => {
    render(<PendingInvites invites={[invite]} />);
    await userEvent.click(screen.getByRole("button", { name: "Decline" }));
    expect(deleteInviteAction).toHaveBeenCalledWith(invite.id);
  });
});
