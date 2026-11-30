import { describe, expect, test } from "bun:test";
import { parseQuote, pickTitle, type PdfWord } from "../predevis-quote-parse";
import { posteRemiseTotal } from "../predevis-remise";
import fixture from "./fixtures/predevis/labachelerie-words.json";

const quote = parseQuote((fixture as { items: PdfWord[] }).items);

describe("mentions complémentaires", () => {
  test("« Surface » et « Équivalent volume » restent des mentions, pas une suite de désignation", () => {
    expect(quote.postes[0].mentions).toEqual(["Équivalent volume: 13m3", "Surface: 165m²"]);
    const am2 = quote.postes[0].rows.find((r) => r.ref === "AM2");
    expect(am2?.designation).toBe("Amendement organique racinaire - Am2");
  });

  test("les détails en gras après l'intitulé ne font pas partie du titre", () => {
    expect(quote.postes[3].title).toBe(
      "Mise en place de broyat sur l'espace massif (fond du jardin)",
    );
    expect(quote.postes[3].descriptionLines).toEqual(["Épaisseur 8 cm", "Surface: 80m²"]);
  });

  test("l'intitulé à deux-points est conservé tel quel", () => {
    expect(quote.postes[2].title).toBe(
      "Aménagement d'un gazon alternatif avec 2 espèces. Densité de plantation: 10u/m²",
    );
  });

  test("sans titre au-dessus du tableau, le nom du devis n'est pas inventé", () => {
    expect(quote.title).toBeNull();
  });

  test("intitulé de détail seul : jamais retenu comme titre", () => {
    expect(pickTitle([["Surface: 80m²"]])).toBeNull();
  });
});

describe("remises", () => {
  test("la remise est lue mot pour mot et n'entre dans aucune désignation", () => {
    const gazon = quote.postes[2];
    expect(gazon.remises).toEqual([
      { percent: 20, label: "Remise de 20% sur le poste végétaux gazon alternatif" },
    ]);
    expect(gazon.rows.find((r) => r.ref === "CS3")?.designation).toBe(
      "Gazon alternatif 2 - A-C 0,5L",
    );
    expect(gazon.rows.find((r) => r.ref === "CS3")?.continued).toBe(false);
  });

  test("montant remisé calculé à partir des lignes : 20 % de 2 337,40 € = 467,48 €", () => {
    const total = posteRemiseTotal(
      quote.postes[2].rows.map((r) => ({ quantity: r.quantity, pu: r.pu, ht: r.ht })),
    );
    expect(total).toEqual({ amountHt: 467.48, baseHt: 2337.4, percent: 20, partial: false });
  });

  test("poste sans remise : aucun montant", () => {
    expect(
      posteRemiseTotal(
        quote.postes[1].rows.map((r) => ({ quantity: r.quantity, pu: r.pu, ht: r.ht })),
      ),
    ).toBeNull();
  });

  test("ligne sans quantité : calcul signalé comme partiel", () => {
    const total = posteRemiseTotal([
      { quantity: 10, pu: 10, ht: 80 },
      { quantity: null, pu: null, ht: 50 },
    ]);
    expect(total).toEqual({ amountHt: 20, baseHt: 100, percent: 20, partial: true });
  });
});

import { clientBlock } from "../predevis-client-block";
import { defaultManualValues } from "../predevis-recap";
import { posteRemiseInfo } from "../predevis-remise";

describe("texte client et remise", () => {
  test("la remise figure dans le texte client, avec son libellé et le montant remisé", () => {
    const text = clientBlock(
      [
        {
          kind: "fourniture",
          designation: "Gazon alternatif",
          clientDescription: null,
          quantity: 310,
          unit: "godet",
        },
      ],
      { labels: ["Remise de 20% sur le poste végétaux gazon alternatif"], amountHt: 467.48 },
    );
    expect(text).toContain(
      "Remise appliquée :\n- Remise de 20% sur le poste végétaux gazon alternatif",
    );
    expect(text).toContain("Montant total remisé : 467,48 € HT");
  });

  test("sans remise, le texte client est inchangé", () => {
    expect(clientBlock([])).toBe("");
  });

  test("infos de remise : libellés conservés, total calculé depuis les lignes de l'import", () => {
    const g = quote.postes[2];
    const info = posteRemiseInfo(
      g.remises,
      g.rows.map((r) => ({ quantity: r.quantity, pu: r.pu, ht: r.ht })),
    );
    expect(info?.labels).toEqual(["Remise de 20% sur le poste végétaux gazon alternatif"]);
    expect(info?.total?.amountHt).toBe(467.48);
    expect(posteRemiseInfo([], [])).toBeNull();
  });
});

describe("valeurs proposées à l'import", () => {
  const base = (
    key: string,
    designation: string,
    kind: "fourniture" | "mo",
    quantity: number,
    pu: number,
  ) => ({
    key,
    kind,
    designation,
    quantity,
    pu,
    ht: Math.round(quantity * pu * 100) / 100,
    ttc: Math.round(quantity * pu * 1.2 * 100) / 100,
  });

  test("main-d'œuvre : coût à 0 € par défaut, modifiable", () => {
    const m = defaultManualValues([base("1-1", "Main d'oeuvre", "mo", 1, 600)]);
    expect(m["1-1"]).toEqual({ cost: 0 });
  });

  test("« Mise en Bigbag » : 10 € HT par défaut, la quantité est recalculée", () => {
    const m = defaultManualValues([base("1-2", "Mise en Bigbag", "fourniture", 3, 25)]);
    expect(m["1-2"]?.pu).toBe(10);
    expect(m["1-2"]?.ht).toBe(30);
  });

  test("autres lignes : aucune valeur imposée", () => {
    expect(defaultManualValues([base("1-3", "Gazon", "fourniture", 2, 4)])).toEqual({});
  });
});
