// Nouvelle interface : bascule de tokens via data-theme, persistée et réversible.
import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { DEFAULT_APPEARANCE, simplifyAppearance } from "@/lib/appearance";

describe("nouvelle interface — bascule data-theme", () => {
  it("démarre sur l'ancien jeu de tokens", () => {
    expect(DEFAULT_APPEARANCE.ui).toBe("legacy");
  });

  it("conserve le choix Design 2.0 après simplification (sinon le bouton ne fait rien)", () => {
    expect(simplifyAppearance({ ...DEFAULT_APPEARANCE, ui: "next" }).ui).toBe("next");
    expect(simplifyAppearance({ ...DEFAULT_APPEARANCE, ui: "legacy" }).ui).toBe("legacy");
  });

  it("Design 2.0 est une préférence par utilisateur, hors du réglage commun", () => {
    const src = readFileSync("src/lib/appearance.tsx", "utf8");
    expect(src).toContain("`pp-ui-theme:${userId}`");
    // Le choix ui est traité avant le contrôle administrateur et retiré du réglage global.
    expect(src).toContain("delete globalPatch.ui");
    expect(src).toContain("if (patch.ui !== undefined) {");
    // La préférence est aussi synchronisée entre appareils via la base.
    expect(src).toContain("saveUiPreferenceRemote(user.id, patch.ui)");
    expect(src).toContain("loadUiPreferenceRemote(userId)");
  });

  it("expose le choix sur <html> et le persiste", () => {
    const src = readFileSync("src/lib/appearance.tsx", "utf8");
    expect(src).toContain('root.setAttribute("data-theme", a.ui)');
    expect(src).toContain("localStorage.setItem(STORAGE_KEY");
  });

  it("ne change que des tokens partagés", () => {
    const css = readFileSync("src/styles.css", "utf8");
    for (const hook of [
      '[data-theme="next"] {',
      "--font-numeric",
      '[data-theme="next"] table thead th',
      '[data-theme="next"] .bg-card',
    ]) {
      expect(css).toContain(hook);
    }
  });
});
