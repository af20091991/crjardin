import { useEffect, useState } from "react";
import { LoadingState } from "@/components/pilot/LoadingState";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShieldX,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SiteWebCompetitorDetails } from "@/components/pilot/SiteWebCompetitorDetails";
import {
  computeGeoScore,
  computeGlobalScore,
  computeSeoScore,
  isOwnDomain,
  OWN_SITE_LEVERS,
  type ScoreResult,
} from "@/lib/site-web-scoring";
import {
  addCompetitor,
  checkCompetitor,
  listCompetitors,
  removeCompetitor,
  type Competitor,
  type CompetitorCheck,
} from "@/lib/site-web-competitors.functions";

export function SiteWebCompetitorWatch() {
  const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [adding, setAdding] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [openScoreId, setOpenScoreId] = useState<string | null>(null);

  const messageOf = (err: unknown, fallback: string) =>
    err instanceof Error && err.message ? err.message : fallback;

  const load = async () => {
    setLoading(true);
    try {
      setCompetitors(await listCompetitors());
      setError(null);
    } catch (err) {
      setError(messageOf(err, "Impossible de charger les concurrents."));
    }
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleAdd = async () => {
    if (!name.trim() || !domain.trim()) return;
    setAdding(true);
    try {
      await addCompetitor({ data: { name, domain } });
      setName("");
      setDomain("");
      await load();
    } catch (err) {
      setError(messageOf(err, "Ajout impossible pour le moment."));
    }
    setAdding(false);
  };

  const handleRemove = async (id: string) => {
    try {
      await removeCompetitor({ data: { id } });
      await load();
    } catch (err) {
      setError(messageOf(err, "Suppression impossible pour le moment."));
    }
  };

  const handleCheck = async (id: string) => {
    setCheckingId(id);
    try {
      const lastCheck = await checkCompetitor({ data: { id } });
      setCompetitors((prev) =>
        prev.map((c) =>
          c.id === id ? { ...c, previousCheck: c.lastCheck ?? c.previousCheck, lastCheck } : c,
        ),
      );
      setOpenId(id);
      setError(null);
    } catch (err) {
      setError(messageOf(err, "Analyse impossible pour le moment."));
    }
    setCheckingId(null);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          placeholder="Nom du concurrent"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="sm:max-w-[200px]"
        />
        <Input
          placeholder="exemple.com"
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          className="sm:max-w-[200px]"
        />
        <Button size="sm" onClick={handleAdd} disabled={adding || !name.trim() || !domain.trim()}>
          <Plus className="mr-1 h-4 w-4" />
          Ajouter
        </Button>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {!loading && (
        <OwnSiteLeversPanel
          own={competitors.find((c) => isOwnDomain(c.domain)) ?? null}
          rivals={competitors.filter((c) => !isOwnDomain(c.domain))}
        />
      )}

      {!loading && competitors.length > 0 && <GlobalRanking competitors={competitors} />}

      {loading ? (
        <LoadingState label="Chargement…" />
      ) : competitors.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun concurrent suivi pour l'instant.</p>
      ) : (
        <div className="space-y-2">
          {competitors.map((c) => {
            const check = effectiveCheck(c);
            return (
              <div key={c.id} className="rounded-lg border border-border/60 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{c.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{c.domain}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => handleCheck(c.id)}
                      disabled={checkingId === c.id}
                    >
                      {checkingId === c.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <RefreshCw className="h-4 w-4" />
                      )}
                    </Button>
                    <Button size="icon" variant="ghost" onClick={() => handleRemove(c.id)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {check ? (
                  <>
                    {c.lastCheck?.error && (
                      <p className="mt-2 flex items-start gap-1.5 text-xs text-pp-mid">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{friendlyCheckError(c.lastCheck?.error ?? "")}</span>
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      <ScoreBadge
                        label="Performance"
                        value={check.performance_score}
                        previous={c.previousCheck?.performance_score ?? null}
                      />
                      <ScoreBadge
                        label="SEO"
                        value={check.seo_score}
                        previous={c.previousCheck?.seo_score ?? null}
                      />
                      <ScoreBadge
                        label="Accessibilité"
                        value={check.accessibility_score}
                        previous={c.previousCheck?.accessibility_score ?? null}
                      />
                      <ScoreBadge
                        label="Bonnes pratiques"
                        value={check.best_practices_score}
                        previous={c.previousCheck?.best_practices_score ?? null}
                      />
                      <Badge variant="outline" className="font-normal">
                        {check.ssl_ok ? (
                          <ShieldCheck className="mr-1 h-3 w-3 text-primary" />
                        ) : (
                          <ShieldX className="mr-1 h-3 w-3 text-destructive" />
                        )}
                        {c.lastCheck.ssl_ok ? "SSL valide" : "SSL invalide ou injoignable"}
                      </Badge>
                      {c.lastCheck.response_time_ms != null && (
                        <Badge variant="outline" className="font-normal">
                          Réponse {c.lastCheck.response_time_ms} ms
                        </Badge>
                      )}
                    </div>
                    <CompetitorScoreSummary
                      check={check}
                      open={openScoreId === c.id}
                      onToggle={() => setOpenScoreId(openScoreId === c.id ? null : c.id)}
                    />
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs text-muted-foreground">
                          Analysé le {new Date(c.lastCheck.checked_at).toLocaleString("fr-FR")}
                        </p>
                        {isCheckStale(c.lastCheck.checked_at) && (
                          <Badge
                            variant="outline"
                            className="border-pp-mid/40 font-normal text-pp-mid"
                          >
                            À actualiser
                          </Badge>
                        )}
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={() => setOpenId(openId === c.id ? null : c.id)}
                      >
                        {openId === c.id ? "Masquer le détail" : "Voir le détail"}
                        {openId === c.id ? (
                          <ChevronUp className="ml-1 h-3 w-3" />
                        ) : (
                          <ChevronDown className="ml-1 h-3 w-3" />
                        )}
                      </Button>
                    </div>
                    {openId === c.id && <SiteWebCompetitorDetails check={c.lastCheck} />}
                  </>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Pas encore analysé : clique sur l'icône d'actualisation.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function isCheckStale(checkedAt: string) {
  const timestamp = new Date(checkedAt).getTime();
  return Number.isFinite(timestamp) && Date.now() - timestamp > 7 * 24 * 60 * 60 * 1000;
}

function friendlyCheckError(error: string) {
  if (/quota/i.test(error) && /pagespeed/i.test(error)) {
    return "Quota PageSpeed atteint : les scores de performance, SEO et accessibilité n’ont pas pu être actualisés. Réessaie après le renouvellement du quota.";
  }
  if (/HTTP 524|timeout|timed out/i.test(error)) {
    return "Le service d’analyse a mis trop de temps à répondre. Réessaie plus tard ; cette tentative n’a pas actualisé les scores PageSpeed.";
  }
  return error;
}

function ScoreBadge({
  label,
  value,
  previous,
}: {
  label: string;
  value: number | null;
  previous: number | null;
}) {
  if (value == null) return null;
  const tone = value >= 90 ? "text-primary" : value >= 50 ? "text-pp-mid" : "text-destructive";
  const delta = previous == null ? 0 : value - previous;
  return (
    <Badge variant="outline" className="font-normal">
      {label} <span className={`ml-1 font-semibold ${tone}`}>{value}</span>
      {delta !== 0 && (
        <span
          className={`ml-1 ${delta > 0 ? "text-primary" : "text-destructive"}`}
          title="Évolution depuis l'analyse précédente"
        >
          {delta > 0 ? `▲${delta}` : `▼${Math.abs(delta)}`}
        </span>
      )}
    </Badge>
  );
}

function OwnSiteLeversPanel({ own, rivals }: { own: Competitor | null; rivals: Competitor[] }) {
  const [open, setOpen] = useState(true);
  const ownCheck = own ? effectiveCheck(own) : null;
  const ownScores = ownCheck ? scoresFor(ownCheck) : null;
  const bestRival = rivals
    .map((r) => {
      const check = effectiveCheck(r);
      return check ? { name: r.name, global: scoresFor(check).global.total } : null;
    })
    .filter((x): x is { name: string; global: number | null } => x !== null && x.global != null)
    .sort((a, b) => (b.global ?? 0) - (a.global ?? 0))[0];
  return (
    <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">
            De la graine au jardin : bilan et axes d'amélioration
          </p>
          <p className="text-xs text-muted-foreground">
            {own
              ? `${own.domain}`
              : "Ajoute « De la graine au jardin » comme concurrent pour voir ton bilan."}
          </p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-xs"
          onClick={() => setOpen(!open)}
        >
          {open ? "Replier" : "Déplier"}
          {open ? <ChevronUp className="ml-1 h-3 w-3" /> : <ChevronDown className="ml-1 h-3 w-3" />}
        </Button>
      </div>
      {open && (
        <div className="mt-3 space-y-3">
          {ownCheck && ownScores ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="outline" className="font-normal">
                  Note globale{" "}
                  <span className="ml-1 font-semibold">{ownScores.global.total ?? "—"}</span>
                  <span className="ml-0.5 text-muted-foreground">/100</span>
                </Badge>
                <ScoreTile label="SEO" result={ownScores.seo} />
                <ScoreTile label="GEO" result={ownScores.geo} />
                {bestRival && ownScores.global.total != null && bestRival.global != null && (
                  <span className="text-muted-foreground">
                    Écart avec {bestRival.name} (meilleur concurrent) :{" "}
                    <span
                      className={
                        ownScores.global.total >= bestRival.global
                          ? "text-primary"
                          : "text-destructive"
                      }
                    >
                      {ownScores.global.total - bestRival.global > 0 ? "+" : ""}
                      {ownScores.global.total - bestRival.global} pts
                    </span>
                  </span>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <CriteriaList title="SEO" result={ownScores.seo} />
                <CriteriaList title="GEO" result={ownScores.geo} />
              </div>
            </div>
          ) : (
            own && (
              <p className="text-xs text-muted-foreground">
                Aucune analyse exploitable pour ce domaine.
              </p>
            )
          )}
          <ol className="space-y-3 border-t border-border/60 pt-3">
            {OWN_SITE_LEVERS.map((lever, index) => (
              <li key={lever.id} className="text-xs">
                <p className="font-medium">
                  {index + 1}. {lever.title}{" "}
                  <span className="font-normal text-muted-foreground">
                    · {lever.axis} · priorité {lever.priority}
                  </span>
                </p>
                <p className="mt-0.5 text-muted-foreground">Constat : {lever.gap}</p>
                <p className="mt-0.5">Action : {lever.action}</p>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function GlobalRanking({ competitors }: { competitors: Competitor[] }) {
  const rows = competitors
    .map((c) => {
      const check = effectiveCheck(c);
      return check
        ? { competitor: c, scores: scoresFor(check), usingPrevious: check !== c.lastCheck }
        : null;
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)
    .sort((a, b) => (b.scores.global.total ?? -1) - (a.scores.global.total ?? -1));
  if (rows.length === 0) return null;
  return (
    <div className="rounded-lg border border-border/60 p-3">
      <p className="mb-2 text-sm font-semibold">Classement par note globale (SEO + GEO)</p>
      <ol className="space-y-1">
        {rows.map((r, i) => (
          <li key={r.competitor.id} className="flex items-center justify-between gap-2 text-xs">
            <span className={isOwnDomain(r.competitor.domain) ? "font-semibold text-primary" : ""}>
              {i + 1}. {r.competitor.name}
              {r.usingPrevious && (
                <span className="ml-1 text-muted-foreground">(dernière analyse valide)</span>
              )}
            </span>
            <span className="tabular-nums">
              <span className="font-semibold">{r.scores.global.total ?? "—"}</span>
              <span className="text-muted-foreground">
                {" "}
                · SEO {r.scores.seo.total ?? "—"} · GEO {r.scores.geo.total ?? "—"}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// Dernière analyse exploitable : la dernière, ou à défaut la précédente si la dernière a échoué.
function effectiveCheck(c: Competitor): CompetitorCheck | null {
  const usable = (k: CompetitorCheck | null) =>
    k != null && (k.performance_score != null || k.seo_score != null || k.details != null);
  if (usable(c.lastCheck)) return c.lastCheck;
  if (usable(c.previousCheck)) return c.previousCheck;
  return c.lastCheck ?? null;
}

function scoresFor(check: CompetitorCheck) {
  const input = {
    performance_score: check.performance_score,
    accessibility_score: check.accessibility_score,
    ssl_ok: check.ssl_ok,
    response_time_ms: check.response_time_ms,
    details: check.details,
  };
  const seo = computeSeoScore(input);
  const geo = computeGeoScore(input);
  return { seo, geo, global: computeGlobalScore(seo, geo) };
}

function CompetitorScoreSummary({
  check,
  open,
  onToggle,
}: {
  check: CompetitorCheck;
  open: boolean;
  onToggle: () => void;
}) {
  const { seo, geo, global } = scoresFor(check);
  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge variant="outline" className="font-normal">
          Note globale <span className="ml-1 font-semibold">{global.total ?? "—"}</span>
          <span className="ml-0.5 text-muted-foreground">/100</span>
        </Badge>
        <ScoreTile label="Score SEO" result={seo} />
        <ScoreTile label="Score GEO" result={geo} />
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={onToggle}>
          {open ? "Masquer les critères" : "Détail des critères"}
          {open ? <ChevronUp className="ml-1 h-3 w-3" /> : <ChevronDown className="ml-1 h-3 w-3" />}
        </Button>
      </div>
      {open && (
        <div className="grid gap-3 sm:grid-cols-2">
          <CriteriaList title="SEO" result={seo} />
          <CriteriaList title="GEO" result={geo} />
        </div>
      )}
    </div>
  );
}

function ScoreTile({ label, result }: { label: string; result: ScoreResult }) {
  const tone =
    result.total == null
      ? "text-muted-foreground"
      : result.total >= 75
        ? "text-primary"
        : result.total >= 50
          ? "text-pp-mid"
          : "text-destructive";
  return (
    <Badge variant="outline" className="font-normal">
      {label} <span className={`ml-1 font-semibold ${tone}`}>{result.total ?? "—"}</span>
      <span className="ml-0.5 text-muted-foreground">/100</span>
      <span className="ml-1 text-muted-foreground" title="Part des critères mesurés">
        ({result.coverage}% mesuré)
      </span>
    </Badge>
  );
}

function CriteriaList({ title, result }: { title: string; result: ScoreResult }) {
  return (
    <div>
      <p className="mb-1 text-xs font-semibold">{title}</p>
      <ul className="space-y-1">
        {result.criteria.map((c) => (
          <li key={c.key} className="flex items-start justify-between gap-2 text-xs">
            <span className="min-w-0">
              <span className="block">{c.label}</span>
              <span className="block text-muted-foreground">
                {c.value} · {c.hint}
              </span>
            </span>
            <span className="shrink-0 font-medium tabular-nums">
              {c.points === null ? "non mesuré" : `${Math.round(c.points * 10) / 10}/${c.max}`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
