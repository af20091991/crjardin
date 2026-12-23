import { describe, expect, test } from "bun:test";
import { verifyExtractedCalendar } from "@/lib/premium-calendar-extract";

const SOURCE = `Planning annuel 2027
Mars 2027 Taille des haies de lauriers, Feuilles, Tonte, Arrosage
Avril 2027 Tonte et désherbage
Juin 2027 Tonte, taille de l'olivier`;

describe("vérification du calendrier extrait", () => {
  test("garde les tâches présentes dans le document, sans accents ni casse", () => {
    const raw = {
      items: [
        {
          period_label: "Mars 2027",
          year: 2027,
          month: 3,
          title: "Taille des haies",
          tasks: ["Taille des haies de lauriers", "FEUILLES", "Arrosage"],
        },
      ],
    };
    const result = verifyExtractedCalendar(raw, SOURCE);
    expect(result.rejectedTasks).toEqual([]);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].details).toBe("Taille des haies de lauriers · FEUILLES · Arrosage");
    expect(result.items[0].month).toBe(3);
  });

  test("écarte une tâche inventée et le signale", () => {
    const raw = {
      items: [
        {
          period_label: "Avril 2027",
          year: 2027,
          month: 4,
          tasks: ["Tonte", "Traitement fongicide"],
        },
      ],
    };
    const result = verifyExtractedCalendar(raw, SOURCE);
    expect(result.rejectedTasks).toEqual(["Traitement fongicide"]);
    expect(result.items[0].details).toBe("Tonte");
  });

  test("ignore une intervention sans aucune tâche vérifiable", () => {
    const raw = { items: [{ period_label: "Mai 2027", year: 2027, month: 5, tasks: ["Élagage"] }] };
    const result = verifyExtractedCalendar(raw, SOURCE);
    expect(result.items).toHaveLength(0);
    expect(result.rejectedTasks).toEqual(["Élagage"]);
  });

  test("rejette un mois ou une année hors plage et renumérote par mois", () => {
    const raw = {
      items: [
        { period_label: "Juin 2027", year: 2027, month: 6, tasks: ["Tonte"] },
        { period_label: "Juin 2027", year: 2027, month: 6, tasks: ["taille de l'olivier"] },
        { period_label: "Hors plage", year: 1800, month: 13, tasks: ["Tonte"] },
      ],
    };
    const result = verifyExtractedCalendar(raw, SOURCE);
    expect(result.items.map((i) => [i.month, i.year, i.sequence])).toEqual([
      [6, 2027, 1],
      [6, 2027, 2],
      [null, null, 1],
    ]);
  });

  test("réponse invalide : aucune intervention, sans erreur", () => {
    expect(verifyExtractedCalendar("pas du json", SOURCE).items).toEqual([]);
  });
});
