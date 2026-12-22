import { describe, expect, test } from "bun:test";
import { shouldBlockRequest } from "../offline-simulation";

const PAGE = "https://pp.delagraineaujardin.com/";

describe("shouldBlockRequest", () => {
  test("rien n'est bloqué quand la simulation est désactivée", () => {
    expect(
      shouldBlockRequest("https://wdygsbmivqxvgkgpbrqc.supabase.co/rest/v1/clients", false, PAGE),
    ).toBe(false);
  });
  test("la base Supabase est bloquée en mode simulé", () => {
    expect(
      shouldBlockRequest("https://wdygsbmivqxvgkgpbrqc.supabase.co/rest/v1/clients", true, PAGE),
    ).toBe(true);
  });
  test("les fonctions serveur de l'application sont bloquées en mode simulé", () => {
    expect(shouldBlockRequest("https://pp.delagraineaujardin.com/_serverFn/abc", true, PAGE)).toBe(
      true,
    );
  });
  test("les autres requêtes ne sont pas bloquées", () => {
    expect(
      shouldBlockRequest("https://pp.delagraineaujardin.com/pilotpro-splash.svg", true, PAGE),
    ).toBe(false);
    expect(shouldBlockRequest("https://fonts.googleapis.com/css2", true, PAGE)).toBe(false);
  });
});
