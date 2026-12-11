import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

// Garde-fous posés après la sortie de Lovable : chaque test échoue si une correction
// validée en production est retirée ou réécrite sans revalidation.

const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), "utf8");

describe("Carte Google Maps", () => {
  test("le chargeur attend importLibrary avant de rendre google.maps", () => {
    const source = read("../google-maps-loader.ts");
    expect(source).toContain('importLibrary("maps")');
    expect(source).toContain('importLibrary("marker")');
    expect(source).toContain('importLibrary("places")');
  });

  test("la clé navigateur retombe sur la clé versionnée si le secret est vide", () => {
    const source = read("../google-maps-loader.ts");
    expect(source).toContain("VITE_GOOGLE_MAPS_BROWSER_KEY ||");
    expect(source).not.toContain("VITE_GOOGLE_MAPS_BROWSER_KEY ??");
  });

  test("le déploiement transmet le secret GOOGLE_MAPS_BROWSER_KEY au build", () => {
    const workflow = read("../../../.github/workflows/deploy-o2switch.yml");
    expect(workflow).toContain(
      "VITE_GOOGLE_MAPS_BROWSER_KEY: ${{ secrets.GOOGLE_MAPS_BROWSER_KEY }}",
    );
  });
});

describe("Téléchargement des PDF sur l'appli mobile", () => {
  test("les fiches SST et chantier passent par savePdfFile", () => {
    expect(read("../sst-mission-pdf.ts")).toContain("savePdfFile(");
    expect(read("../worksite-pdf-complete.ts")).toContain("savePdfFile(");
  });

  test("savePdfFile passe par le partage natif sur l'appli", () => {
    const source = read("../native-file.ts");
    expect(source).toContain("isNativeApp()");
    expect(source).toContain("share.share(");
    expect(source).toContain('directory: "CACHE"');
  });
});

describe("Droits de table après migration hors Lovable", () => {
  const migrations: Array<[string, string[]]> = [
    [
      "20261211120000_equipment_grants.sql",
      [
        "public.equipment TO authenticated",
        "public.equipment_maintenance TO authenticated",
        "public.equipment_maintenance_schedules TO authenticated",
      ],
    ],
    [
      "20261211130000_pilot_stock_grants.sql",
      [
        "public.pilot_stock_items TO authenticated",
        "public.pilot_stock_movements TO authenticated",
      ],
    ],
    [
      "20261211140000_sst_calendar_changes_grants.sql",
      ["public.sst_calendar_changes TO authenticated"],
    ],
  ];

  for (const [file, expected] of migrations) {
    test(`${file} accorde les droits attendus`, () => {
      const source = read(`../../../supabase/migrations/${file}`);
      for (const grant of expected) expect(source).toContain(`GRANT`);
      for (const grant of expected) expect(source).toContain(grant);
    });
  }
});
