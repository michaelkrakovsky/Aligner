// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { TopNav } from "./top-nav";

describe("TopNav", () => {
  it("links to journeys, the organization's members and organizations", () => {
    render(<TopNav organizationId="org-1" current="journeys" />);

    const nav = within(screen.getByRole("navigation", { name: "Main" }));
    const href = (name: string) => nav.getByRole("link", { name }).getAttribute("href");
    expect(href("Journeys")).toBe("/maps");
    expect(href("Members")).toBe("/orgs/org-1");
    expect(href("Organizations")).toBe("/orgs");
  });

  it("marks only the current page", () => {
    render(<TopNav organizationId="org-1" current="organizations" />);
    expect(screen.getByRole("link", { current: "page" }).textContent).toBe("Organizations");
  });
});
