// Score SEO et score GEO des concurrents, calculés uniquement à partir des données publiques
// mesurées (PageSpeed, analyse HTML, HTTP, fichiers, contenu). Aucune donnée privée.
// Un critère sans donnée est « non mesuré » : il est exclu du calcul et la couverture le signale.
import type { CompetitorDetails } from "@/lib/site-web-competitor-types";

export interface ScoringInput {
  performance_score: number | null;
  accessibility_score: number | null;
  ssl_ok: boolean;
  response_time_ms: number | null;
  details: CompetitorDetails | null;
}

export interface ScoreCriterion {
  key: string;
  label: string;
  max: number;
  points: number | null; // null = non mesuré
  value: string;
  hint: string;
}

export interface ScoreResult {
  total: number | null; // sur 100, ramené aux critères mesurés
  earned: number;
  availableMax: number;
  coverage: number; // part des points mesurables effectivement mesurés, 0-100
  criteria: ScoreCriterion[];
}

const LOCAL_SCHEMA_TYPES = [
  "LocalBusiness",
  "ProfessionalService",
  "HomeAndConstructionBusiness",
  "HomeAndGardenBusiness",
  "Place",
];

const has = (list: string[] | undefined, type: string) => (list ?? []).includes(type);

function finish(criteria: ScoreCriterion[]): ScoreResult {
  const measured = criteria.filter((c) => c.points !== null);
  const availableMax = measured.reduce((sum, c) => sum + c.max, 0);
  const totalMax = criteria.reduce((sum, c) => sum + c.max, 0);
  const earned = measured.reduce((sum, c) => sum + (c.points ?? 0), 0);
  return {
    total: availableMax > 0 ? Math.round((earned / availableMax) * 100) : null,
    earned: Math.round(earned * 10) / 10,
    availableMax,
    coverage: totalMax > 0 ? Math.round((availableMax / totalMax) * 100) : 0,
    criteria,
  };
}

/** Score SEO technique et de performance (sur 100). */
export function computeSeoScore(input: ScoringInput): ScoreResult {
  const d = input.details;
  const pagespeedMissing = input.performance_score === null;
  const criteria: ScoreCriterion[] = [];

  criteria.push({
    key: "performance",
    label: "Performance PageSpeed",
    max: 20,
    points: pagespeedMissing ? null : (input.performance_score! / 100) * 20,
    value: pagespeedMissing ? "Non mesuré" : `${input.performance_score}/100`,
    hint: "Vitesse de chargement mobile. Réduire les images lourdes et le JavaScript inutilisé.",
  });
  criteria.push({
    key: "accessibility",
    label: "Accessibilité PageSpeed",
    max: 10,
    points: input.accessibility_score === null ? null : (input.accessibility_score / 100) * 10,
    value: input.accessibility_score === null ? "Non mesuré" : `${input.accessibility_score}/100`,
    hint: "Contrastes, ordre des titres, noms accessibles des liens.",
  });

  const title = d?.page?.title ?? null;
  criteria.push({
    key: "title",
    label: "Balise title (30 à 60 caractères)",
    max: 5,
    points: d?.page ? (title && title.length >= 30 && title.length <= 60 ? 5 : 0) : null,
    value: title ? `${title.length} caractères` : "Absente",
    hint: "Un title clair, avec le métier et la ville.",
  });

  const meta = d?.page?.meta_description ?? null;
  criteria.push({
    key: "meta",
    label: "Meta description (120 à 160 caractères)",
    max: 5,
    points: d?.page ? (meta && meta.length >= 120 && meta.length <= 160 ? 5 : 0) : null,
    value: meta ? `${meta.length} caractères` : "Absente",
    hint: "Une description de 120 à 160 caractères qui donne envie de cliquer.",
  });

  criteria.push({
    key: "h1",
    label: "Un seul titre H1",
    max: 5,
    points: d?.page ? (d.page.h1_count === 1 ? 5 : 0) : null,
    value: d?.page ? `${d.page.h1_count} H1` : "Non mesuré",
    hint: "Une page doit porter exactement un H1.",
  });

  criteria.push({
    key: "sitemap",
    label: "Plan du site (sitemap) déclaré",
    max: 5,
    points: d?.files ? ((d.files.sitemap_urls ?? 0) > 0 ? 5 : 0) : null,
    value: d?.files?.sitemap_urls != null ? `${d.files.sitemap_urls} URL` : "Non mesuré",
    hint: "Un sitemap à jour aide l'indexation de toutes les pages.",
  });

  criteria.push({
    key: "robots",
    label: "Fichier robots.txt présent",
    max: 5,
    points: d?.files ? (d.files.robots_txt ? 5 : 0) : null,
    value: d?.files ? (d.files.robots_txt ? "Présent" : "Absent") : "Non mesuré",
    hint: "Un robots.txt indique aux robots ce qu'ils peuvent explorer.",
  });

  const words = d?.page?.word_count ?? null;
  criteria.push({
    key: "content",
    label: "Profondeur de contenu",
    max: 10,
    points: words === null ? null : words >= 800 ? 10 : words >= 600 ? 5 : 0,
    value: words === null ? "Non mesuré" : `${words} mots`,
    hint: "Des pages détaillées (800 mots et plus) couvrent mieux les recherches.",
  });

  const posts = d?.content?.posts_last_90_days ?? null;
  criteria.push({
    key: "blog",
    label: "Articles publiés sur 90 jours",
    max: 10,
    points: posts === null ? null : posts >= 2 ? 10 : posts === 1 ? 5 : 0,
    value: posts === null ? "Non mesuré" : `${posts} article(s)`,
    hint: "Publier régulièrement (2 articles ou plus sur 90 jours) entretient la fraîcheur du site.",
  });

  const links = d?.page?.internal_links ?? null;
  criteria.push({
    key: "links",
    label: "Maillage interne",
    max: 5,
    points: links === null ? null : links >= 50 ? 5 : links >= 20 ? 2 : 0,
    value: links === null ? "Non mesuré" : `${links} liens internes`,
    hint: "Relier les pages entre elles (50 liens internes ou plus sur un site de cette taille).",
  });

  const noAlt = d?.page?.images_without_alt ?? null;
  criteria.push({
    key: "alt",
    label: "Images avec texte alternatif",
    max: 5,
    points: noAlt === null ? null : noAlt === 0 ? 5 : noAlt <= 2 ? 2 : 0,
    value: noAlt === null ? "Non mesuré" : `${noAlt} image(s) sans alt`,
    hint: "Chaque image doit avoir un texte alternatif.",
  });

  const rt = input.response_time_ms;
  criteria.push({
    key: "response",
    label: "Temps de réponse serveur",
    max: 10,
    points: rt === null ? null : rt <= 200 ? 10 : rt <= 500 ? 7 : rt <= 1000 ? 4 : 0,
    value: rt === null ? "Non mesuré" : `${rt} ms`,
    hint: "Un serveur qui répond vite améliore la performance et le classement.",
  });

  criteria.push({
    key: "https",
    label: "HTTPS valide",
    max: 5,
    points: input.ssl_ok ? 5 : 0,
    value: input.ssl_ok ? "Valide" : "Invalide ou injoignable",
    hint: "Le site doit être servi en HTTPS avec un certificat valide.",
  });

  return finish(criteria);
}

/** Score GEO : lisibilité par les moteurs de réponse IA et signaux de recherche locale (sur 100). */
export function computeGeoScore(input: ScoringInput): ScoreResult {
  const d = input.details;
  const types = d?.page?.json_ld_types;
  const criteria: ScoreCriterion[] = [];

  criteria.push({
    key: "local_schema",
    label: "Données structurées locales (prestataire ou lieu)",
    max: 20,
    points: types ? (LOCAL_SCHEMA_TYPES.some((t) => has(types, t)) ? 20 : 0) : null,
    value: types
      ? LOCAL_SCHEMA_TYPES.some((t) => has(types, t))
        ? "Présentes"
        : "Absentes"
      : "Non mesuré",
    hint: "Un balisage ProfessionalService avec zone desservie permet aux moteurs de situer l'entreprise.",
  });

  criteria.push({
    key: "organization",
    label: "Balisage Organization",
    max: 5,
    points: types ? (has(types, "Organization") ? 5 : 0) : null,
    value: types ? (has(types, "Organization") ? "Présent" : "Absent") : "Non mesuré",
    hint: "Identité de l'entreprise (nom, logo, coordonnées) lisible par les machines.",
  });

  criteria.push({
    key: "faq",
    label: "Questions-réponses structurées (FAQPage)",
    max: 10,
    points: types ? (has(types, "FAQPage") ? 10 : 0) : null,
    value: types ? (has(types, "FAQPage") ? "Présent" : "Absent") : "Non mesuré",
    hint: "Une FAQ balisée répond directement aux questions que posent les utilisateurs aux IA.",
  });

  criteria.push({
    key: "service",
    label: "Prestations structurées (Service)",
    max: 5,
    points: types ? (has(types, "Service") ? 5 : 0) : null,
    value: types ? (has(types, "Service") ? "Présent" : "Absent") : "Non mesuré",
    hint: "Décrire chaque prestation (création, entretien, conseil) en données structurées.",
  });

  criteria.push({
    key: "author",
    label: "Auteur identifié (Person ou Article)",
    max: 5,
    points: types ? (has(types, "Person") || has(types, "Article") ? 5 : 0) : null,
    value: types
      ? has(types, "Person") || has(types, "Article")
        ? "Présent"
        : "Absent"
      : "Non mesuré",
    hint: "Un auteur identifié renforce la confiance accordée au contenu.",
  });

  const words = d?.page?.word_count ?? null;
  criteria.push({
    key: "depth",
    label: "Contenu détaillé (réponses complètes)",
    max: 15,
    points: words === null ? null : words >= 1200 ? 15 : words >= 700 ? 8 : 0,
    value: words === null ? "Non mesuré" : `${words} mots`,
    hint: "Des pages complètes (1 200 mots ou plus) fournissent des réponses exploitables par les IA.",
  });

  const title = d?.page?.title ?? "";
  const meta = d?.page?.meta_description ?? "";
  const local = /montpellier/i.test(`${title} ${meta}`);
  criteria.push({
    key: "local_signal",
    label: "Ville dans le title ou la meta",
    max: 10,
    points: d?.page ? (local ? 10 : 0) : null,
    value: d?.page ? (local ? "Montpellier mentionné" : "Ville absente") : "Non mesuré",
    hint: "Nommer la ville dans les balises principales renforce la recherche locale.",
  });

  // Non mesurés depuis l'outil : accès des robots IA et llms.txt.
  criteria.push({
    key: "ai_crawlers",
    label: "Robots IA autorisés (OAI-SearchBot, GPTBot…)",
    max: 15,
    points: null,
    value: "Non mesuré",
    hint: "À vérifier dans robots.txt : les robots IA doivent pouvoir explorer le site.",
  });
  criteria.push({
    key: "llms_txt",
    label: "Fichier llms.txt présent",
    max: 5,
    points: null,
    value: "Non mesuré",
    hint: "Un fichier llms.txt présente le site aux modèles d'IA.",
  });

  return finish(criteria);
}

export interface OwnSiteLever {
  id: string;
  priority: 1 | 2 | 3;
  axis: "GEO" | "SEO" | "Local" | "Performance" | "Contenu" | "Accessibilité";
  title: string;
  gap: string;
  action: string;
}

/** Axes d'amélioration de De la graine au jardin, classés par impact sur la visibilité locale. */
export const OWN_SITE_LEVERS: OwnSiteLever[] = [
  {
    id: "local-schema-areas",
    priority: 1,
    axis: "Local",
    title: "Étendre les données structurées aux communes desservies",
    gap: "Vert parc, Achillea et Art des Jardins n'ont aucune donnée structurée locale.",
    action:
      "Ajouter areaServed (Saint-Aunès, Castries, Vendargues, Baillargues, Jacou, Clapiers, Castelnau-le-Lez, Le Crès) au balisage ProfessionalService.",
  },
  {
    id: "faq-markup",
    priority: 1,
    axis: "GEO",
    title: "Ajouter une FAQ balisée sur les pages de prestations",
    gap: "Seul HQE Paysage en possède une (+10 points GEO).",
    action:
      "Rédiger 5 à 8 questions réelles (délais, arrosage, entretien) et les balisées en FAQPage. Contenu soumis à validation avant publication.",
  },
  {
    id: "blog-cadence",
    priority: 1,
    axis: "Contenu",
    title: "Publier 2 à 4 articles locaux par mois",
    gap: "Vert parc publie 4 articles en 90 jours ; vous en avez 1 ; HQE et Achillea aucun.",
    action:
      "Un article par mois minimum sur un sujet local (jardin méditerranéen à Montpellier, arrosage, entretien). Brouillons validés avant publication.",
  },
  {
    id: "reviews-gbp",
    priority: 1,
    axis: "Local",
    title: "Renforcer les avis Google et la fiche Business Profile",
    gap: "Non mesuré dans PP : c'est probablement le levier local le plus fort.",
    action:
      "Suivre le nombre et la note des avis, demander un avis après chaque chantier, et garder la fiche Business Profile à jour.",
  },
  {
    id: "lcp",
    priority: 1,
    axis: "Performance",
    title: "Réduire le LCP de votre page d'accueil",
    gap: "Score de performance 68 : vous êtes premier, mais le LCP reste à 6 s.",
    action:
      "Alléger l'image principale, la précharger et réduire le JavaScript inutilisé. Mesurer avant et après chaque modification.",
  },
  {
    id: "ai-access",
    priority: 2,
    axis: "GEO",
    title: "Vérifier l'accès des robots IA et créer llms.txt",
    gap: "Non mesuré : les robots.txt n'ont pas pu être lus depuis l'outil.",
    action:
      "Vérifier robots.txt (OAI-SearchBot, GPTBot, ClaudeBot, PerplexityBot autorisés) et ajouter un fichier llms.txt.",
  },
  {
    id: "contrast",
    priority: 2,
    axis: "Accessibilité",
    title: "Corriger le contraste et l'ordre des titres",
    gap: "PageSpeed relève des contrastes insuffisants et un ordre de titres non séquentiel.",
    action: "Ajuster les couleurs de texte sur fond crème et réordonner les niveaux de titres.",
  },
  {
    id: "local-pages",
    priority: 2,
    axis: "Local",
    title: "Créer une page par commune desservie",
    gap: "Aucun concurrent suivi ne couvre ce niveau de précision.",
    action:
      "Pages courtes et factuelles par commune prioritaire, sans client identifiable, en brouillon avant publication.",
  },
  {
    id: "author-eeat",
    priority: 3,
    axis: "GEO",
    title: "Signer les articles avec l'auteur et ses qualifications",
    gap: "Person est présent sur le site, mais pas sur les articles.",
    action: "Associer chaque article à son auteur (Article + Person) avec une biographie courte.",
  },
];

export const OWN_DOMAIN = "delagraineaujardin.com";

export interface GlobalScore {
  total: number | null; // moyenne SEO / GEO, sur 100 ; null si l'un des deux est indisponible
  seo: number | null;
  geo: number | null;
}

/** Note globale : moyenne égale des scores SEO et GEO, pour comparer les concurrents en un chiffre. */
export function computeGlobalScore(seo: ScoreResult, geo: ScoreResult): GlobalScore {
  const total =
    seo.total != null && geo.total != null ? Math.round((seo.total + geo.total) / 2) : null;
  return { total, seo: seo.total, geo: geo.total };
}

export function isOwnDomain(domain: string): boolean {
  return domain
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .toLowerCase()
    .startsWith(OWN_DOMAIN);
}
