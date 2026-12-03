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

import { dueSaleReminders } from "@/lib/rappel-sale-schedule";

describe("dueSaleReminders", () => {
  const sales = [{ id: "v1", intervention_date: "2027-02-05" }];
  const at = (iso: string) => new Date(iso);

  it("rien avant J-2 à 08h00 Paris", () => {
    expect(dueSaleReminders(sales, new Set(), at("2027-02-03T06:59:00Z"))).toEqual([]);
  });
  it("rappel 48 h dû à partir de J-2 08h00", () => {
    const due = dueSaleReminders(sales, new Set(), at("2027-02-03T07:00:00Z"));
    expect(due.map((d) => d.hours)).toEqual([48]);
  });
  it("rappels 48 h et 24 h dus à J-1 08h00", () => {
    const due = dueSaleReminders(sales, new Set(), at("2027-02-04T07:00:00Z"));
    expect(due.map((d) => d.hours).sort((a, b) => b - a)).toEqual([48, 24]);
  });
  it("rappel 12 h dû à J-1 20h00", () => {
    const due = dueSaleReminders(sales, new Set(), at("2027-02-04T19:00:00Z"));
    expect(due.map((d) => d.hours)).toContain(12);
  });
  it("pas de doublon si le rappel est déjà journalisé", () => {
    const due = dueSaleReminders(sales, new Set(["v1:48", "v1:24"]), at("2027-02-04T19:00:00Z"));
    expect(due.map((d) => d.hours)).toEqual([12]);
  });
  it("plus aucun rappel une fois l'intervention passée", () => {
    expect(dueSaleReminders(sales, new Set(), at("2027-02-05T08:00:00Z"))).toEqual([]);
  });
});
