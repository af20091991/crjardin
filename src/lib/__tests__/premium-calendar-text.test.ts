import { describe, expect, test } from "bun:test";
import { calendarFromPlainText } from "@/lib/premium-calendar-text";

// Textes fictifs reproduisant les mises en page rencontrées (aucune donnée client).
const JUNCA_STYLE = `DE LA GRAINE AU JARDIN • ENTRETIEN ANNUEL
Planning d’entretien
Jardin de Madame Exemple | Année 2027
LE CALENDRIER
 Février 2027                • Taille d’hivernage : ébourgeonnage des rosiers.
                             • Soufflage des feuilles
                             • Taille du Pittospore : engager une
                               restructuration vers une forme naturelle.
 Mars 1                      • Tonte mulching du gazon.
                             • Désherbage de la jardinière.
DE LA GRAINE AU JARDIN • PLANNING ANNUEL 2027 Jardin de Madame Exemple
FORFAIT ANNUEL
Forfait annuel : 4920€ avant déduction fiscale
15 interventions par an RESTE À CHARGE`;

const JACQUIN_STYLE = `LE CALENDRIER
 MARS 2027                   Taille · Tonte · Désherbage
                             • Tonte
                             • Taille des yuccas
 AVRIL                       Taille · Tonte
                             • Débroussaillage allée extérieure
                             • Taille des lantanas (2)
Deuxième partie de saison
 JUILLET                     Taille · Massifs
                             • Soufflage local piscine`;

const ADAGIOS_STYLE = `Types d’intervention : Évacuation • Massif
                             • Évacuation des troncs moribonds en C
 Janvier 2027                • Ouverture et découpe de massif
 Types d’intervention : Taille • Paillage
                             • Taille des lauriers roses
 Février 1                   • Broyage des branches au pied des arbustes
À tout moment
                             • Modification programmation arrosage : 2 déplacements
ANNEXE
Tailles
Février 2027 1/2            Grand laurier rose angle B : taille latérale
                            Remarque : les troncs sont découpés en morceaux de 50cm
                            et stockés en tas.`;

describe("lecture sans IA des calendriers de travaux", () => {
  test("mise en page à colonne de mois : reprend toutes les puces, écarte pieds de page et tarifs", () => {
    const { items } = calendarFromPlainText(JUNCA_STYLE);
    expect(items.map((i) => [i.month, i.sequence])).toEqual([
      [2, 1],
      [3, 1],
    ]);
    expect(items[0].details).toBe(
      "Taille d’hivernage : ébourgeonnage des rosiers. · Soufflage des feuilles · Taille du Pittospore : engager une restructuration vers une forme naturelle.",
    );
    expect(items[0].year).toBe(2027);
    expect(
      /forfait|reste à charge|planning annuel/i.test(items.map((i) => i.details).join(" ")),
    ).toBe(false);
  });

  test("mois en majuscules avec types sur la même ligne", () => {
    const { items } = calendarFromPlainText(JACQUIN_STYLE);
    expect(items.map((i) => i.month)).toEqual([3, 4, 7]);
    expect(items[0].title).toBe("Taille · Tonte · Désherbage");
    expect(items[0].details).toBe("Tonte · Taille des yuccas");
    expect(items[1].details).toContain("Taille des lantanas (2)");
    expect(items[1].details).not.toContain("Deuxième partie");
  });

  test("blocs « Types d'intervention » avec mois au milieu, périodes sans mois et annexe", () => {
    const { items } = calendarFromPlainText(ADAGIOS_STYLE);
    expect(items[0]).toMatchObject({ month: 1, title: "Évacuation · Massif" });
    expect(items[1]).toMatchObject({ month: 2, sequence: 1, title: "Taille · Paillage" });
    expect(items.find((i) => i.month === null)?.details).toContain("Modification programmation");
    const annex = items.find((i) => i.sequence === 2 && i.month === 2);
    expect(annex?.details).toContain("Grand laurier rose angle B");
    expect(annex?.details).toContain("et stockés en tas.");
  });

  test("texte sans calendrier : aucune intervention", () => {
    expect(calendarFromPlainText("Bonjour, ceci n'est pas un planning.").items).toEqual([]);
  });
});
