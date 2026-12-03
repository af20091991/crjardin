import { describe, expect, it } from "bun:test";
import { saleStartInstant } from "@/lib/rappel-sale-schedule";

describe("saleStartInstant", () => {
  it("08h00 Paris en hiver (UTC+1)", () => {
    expect(saleStartInstant("2027-02-05")?.toISOString()).toBe("2027-02-05T07:00:00.000Z");
  });
  it("08h00 Paris en été (UTC+2)", () => {
    expect(saleStartInstant("2027-07-12")?.toISOString()).toBe("2027-07-12T06:00:00.000Z");
  });
  it("rejette une date invalide", () => {
    expect(saleStartInstant("05/02/2027")).toBeNull();
  });
});
