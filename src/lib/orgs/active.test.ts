import { describe, expect, it } from "vitest";
import { pickActiveOrganization } from "./active";

const orgs = [{ id: "a" }, { id: "b" }];

describe("pickActiveOrganization", () => {
  it("uses the remembered organization", () => {
    expect(pickActiveOrganization(orgs, "b")).toEqual({ id: "b" });
  });

  it("falls back to the first when the person left the remembered one", () => {
    expect(pickActiveOrganization(orgs, "gone")).toEqual({ id: "a" });
    expect(pickActiveOrganization(orgs, undefined)).toEqual({ id: "a" });
  });

  it("is null for someone in no organization", () => {
    expect(pickActiveOrganization([], "a")).toBeNull();
  });
});
