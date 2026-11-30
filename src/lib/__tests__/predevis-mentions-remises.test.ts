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
