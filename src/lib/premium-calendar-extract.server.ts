import { callAi } from "@/lib/ai-provider.server";
import { verifyExtractedCalendar, type VerifiedCalendar } from "@/lib/premium-calendar-extract";

const MAX_SOURCE_CHARS = 60000;

/**
 * Lit le texte complet d'un calendrier de travaux et en extrait toutes les interventions
 * et tâches prévues. Le résultat est contrôlé contre le texte source avant d'être renvoyé.
 */
export async function extractCalendarFromText(sourceText: string): Promise<VerifiedCalendar> {
  const source = sourceText.slice(0, MAX_SOURCE_CHARS);
  const prompt = `Tu lis un calendrier de travaux de jardin (document fourni ci-dessous).
Objectif : lister TOUTES les interventions prévues et TOUTES les tâches de chacune, sans rien omettre.

Règles strictes :
- Une entrée par intervention ou passage (par mois, par date ou par ligne du tableau).
- "tasks" : chaque tâche prévue, recopiée à l'identique depuis le document (même mot, même orthographe). Ne reformule pas, ne résume pas, n'ajoute rien.
- "title" : le type d'intervention tel qu'écrit dans le document.
- "period_label" : le libellé de la période tel qu'écrit (ex. « Mars 2027 », « 14/12/2026 »).
- "month" (1 à 12) et "year" (année à quatre chiffres) : déduits uniquement du document ; null si absents.
- Ne crée aucune date, aucune tâche et aucune fréquence absente du document.
- Ignore les en-têtes, pieds de page, coordonnées et mentions légales répétées.

Réponds uniquement avec du JSON :
{"items":[{"period_label":"","year":null,"month":null,"sequence":1,"title":"","tasks":[""]}]}

DOCUMENT :
${source}`;

  const { content } = await callAi({
    jsonMode: true,
    messages: [{ role: "user", content: prompt }],
  });
  let raw: unknown = {};
  try {
    raw = JSON.parse(content);
  } catch {
    const match = content.match(/\{[\s\S]*\}/);
    if (match) raw = JSON.parse(match[0]);
  }
  return verifyExtractedCalendar(raw, sourceText);
}
