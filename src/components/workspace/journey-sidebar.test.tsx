// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/app/maps/actions", () => ({
  createJourneyAction: vi.fn(),
  deleteJourneyAction: vi.fn(),
}));
vi.mock("@/app/login/actions", () => ({ signOut: vi.fn() }));
vi.mock("@/app/orgs/actions", () => ({ switchOrganizationAction: vi.fn() }));

import { switchOrganizationAction } from "@/app/orgs/actions";
import { JourneySidebar } from "./journey-sidebar";

const journeys = [
  { id: "a", name: "Member journey", authorId: "me" },
  { id: "b", name: "Lab supply chain", authorId: "me" },
  { id: "c", name: "Hiring", authorId: "me" },
];
const acme = { id: "11111111-1111-4111-8111-111111111111", name: "Acme Labs", role: "admin" as const };
const globex = { id: "22222222-2222-4222-8222-222222222222", name: "Globex", role: "member" as const };
const org = { organization: acme, organizations: [acme] };

describe("JourneySidebar", () => {
  it("lists journeys in rank order and marks the open one", () => {
    render(
      <JourneySidebar {...org} journeys={journeys} activeId="b" email="pm@example.com" onReorder={vi.fn()} />,
    );

    const list = screen.getByRole("list", { name: /priority order/ });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringContaining("1Member journey"),
      expect.stringContaining("2Lab supply chain"),
      expect.stringContaining("3Hiring"),
    ]);
    expect(screen.getByRole("link", { current: "page" }).textContent).toBe(
      "Lab supply chain",
    );
    expect(screen.getByText("pm@example.com")).toBeDefined();
  });

  it("moves a journey up the stack rank", async () => {
    const onReorder = vi.fn();
    render(
      <JourneySidebar {...org} journeys={journeys} activeId="a" email={null} onReorder={onReorder} />,
    );

    const topUp = screen.getByLabelText("Move Member journey up") as HTMLButtonElement;
    expect(topUp.disabled).toBe(true);
    await userEvent.click(screen.getByLabelText("Move Hiring up"));

    expect(onReorder).toHaveBeenCalledWith([journeys[0], journeys[2], journeys[1]]);
  });

  it("shows the organization and links to its members", () => {
    render(<JourneySidebar {...org} journeys={journeys} activeId="a" email={null} onReorder={vi.fn()} />);

    expect(screen.getByText("Acme Labs")).toBeDefined();
    expect(screen.getByRole("link", { name: "Members" }).getAttribute("href")).toBe(
      `/orgs/${acme.id}`,
    );
    expect(screen.queryByRole("combobox", { name: "Organization" })).toBeNull();
  });

  it("switches between the person's organizations", async () => {
    render(
      <JourneySidebar
        organization={acme}
        organizations={[acme, globex]}
        journeys={journeys}
        activeId="a"
        email={null}
        onReorder={vi.fn()}
      />,
    );

    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Organization" }), "Globex");
    expect(switchOrganizationAction).toHaveBeenCalledWith(globex.id);
  });

  it("lists other members' journeys under their names, without editing controls", () => {
    render(
      <JourneySidebar
        {...org}
        journeys={[]}
        others={[
          {
            authorId: "u2",
            label: "sam@example.com",
            journeys: [{ id: "x", name: "Billing", authorId: "u2" }],
          },
        ]}
        activeId="x"
        email={null}
        onReorder={vi.fn()}
      />,
    );

    const group = screen.getByRole("region", { name: "sam@example.com's journeys" });
    expect(within(group).getByRole("link", { current: "page" }).textContent).toBe("Billing");
    expect(screen.queryByLabelText("Delete Billing")).toBeNull();
    expect(screen.getByText(/haven't mapped anything here yet/)).toBeDefined();
  });

  it("shows a reorder error", () => {
    render(
      <JourneySidebar
        {...org}
        journeys={journeys}
        activeId="a"
        email={null}
        onReorder={vi.fn()}
        error="Could not save the new order."
      />,
    );
    expect(screen.getByRole("alert").textContent).toBe("Could not save the new order.");
  });
});
