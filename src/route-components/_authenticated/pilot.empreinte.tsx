// Empreinte eau + carbone des chantiers. Calcul dans src/lib/empreinte-eau-carbone.ts.
// Aucun facteur n'est inventé : tant qu'un facteur n'est pas validé, le total reste « données insuffisantes ».
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useRole } from "@/hooks/use-role";
import { oneWayDistanceKm, routeDistanceKm } from "@/lib/empreinte-distance";
import { listMappingClients, type MappingClient } from "@/lib/mapping";
import { matchClientByName } from "@/lib/empreinte-client-match";

import {
  computeWorksiteImpact,
  type CarbonFactor,
  type FactorMap,
  type Range,
} from "@/lib/empreinte-eau-carbone";
import {
  classifySupplies,
  needsManualInput,
  type SupplyForImpact,
} from "@/lib/empreinte-materiaux";

// Tables ajoutées par la migration 20261222090000 : absentes des types générés pour l'instant.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const apFrom = (table: string) => (supabase.from as any)(table);

interface WorksiteRow {
  id: string;
  client_label: string;
  scheduled_date: string | null;
  date_label: string | null;
}

interface InputRow {
  worksite_id: string;
  surface_m2: number | null;
  distance_km: number | null;
  distance_estimated: boolean | null;
  engine_fuel_litres: number | null;
  motor_hours: number | null;
  work_days: number | null;
  planting_year: number | null;
  pct_couvre_sol: number | null;
  pct_vivaces: number | null;
  pct_arbustes: number | null;
  pct_arbres: number | null;
  notes: string | null;
}

interface SupplyRow {
  id: string;
  worksite_id: string;
  supplier: string | null;
  item: string;
  quantity_value: number | null;
  quantity_unit: string | null;
}

interface SupplyOverrideRow {
  supply_id: string;
  distance_km_one_way: number | null;
  trips: number | null;
  excluded: boolean;
}

interface DraftInputs {
  surface: string;
  distance: string;
  distanceEstimated: boolean;
  motorHours: string;
  workDays: string;
  plantingYear: string;
  pctCouvre: string;
  pctVivaces: string;
  pctArbustes: string;
  pctArbres: string;
}

/** Répartition envoyée au calcul : couvre-sol et vivaces sont regroupés (même plage d'arrosage). */
function wateringMixFrom(draft: DraftInputs) {
  const vals = [draft.pctCouvre, draft.pctVivaces, draft.pctArbustes, draft.pctArbres].map(
    parseNumber,
  );
  if (vals.every((v) => v === null)) return null;
  const [couvre, vivaces, arbustes, arbres] = vals.map((v) => v ?? 0);
  return { couvreSolVivaces: couvre + vivaces, arbustes, arbres };
}

function parseNumber(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (normalized === "") return null;
  const n = Number(normalized);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function formatValue(value: Range | null, unit: string): string {
  if (value === null) return "données insuffisantes";
  const fmt = (n: number) => Math.round(n).toLocaleString("fr-FR");
  if (Math.round(value.min) === Math.round(value.max)) return `${fmt(value.min)} ${unit}`;
  return `${fmt(value.min)} – ${fmt(value.max)} ${unit}`;
}

function formatFactorValue(f: CarbonFactor): string {
  if (f.value === null) return "à renseigner";
  return f.valueMax != null && f.valueMax !== f.value
    ? `${f.value} – ${f.valueMax}`
    : String(f.value);
}

function formatDate(row: WorksiteRow): string {
  if (row.scheduled_date) return new Date(row.scheduled_date).toLocaleDateString("fr-FR");
  return row.date_label ?? "date non fixée";
}

export function EmpreintePage() {
  const qc = useQueryClient();
  // Écriture réservée à l'administrateur (politiques RLS de la migration) ; le super lecteur reste en lecture.
  const { isAdmin, isSuperLecteur } = useRole();
  const canEdit = isAdmin && !isSuperLecteur;

  const { data, isLoading, error } = useQuery({
    queryKey: ["pilot-empreinte"],
    queryFn: async () => {
      const [w, f, i, sup, ov, sp, clients] = await Promise.all([
        supabase
          .from("ap_worksites")
          .select("id, client_label, scheduled_date, date_label")
          .order("scheduled_date", { ascending: false, nullsFirst: false }),
        apFrom("pilot_carbon_factors").select("*").order("code"),
        apFrom("pilot_worksite_impact_inputs").select("*"),
        apFrom("ap_supplies").select(
          "id, worksite_id, supplier, item, quantity_value, quantity_unit",
        ),
        apFrom("pilot_supply_impact_overrides").select("*"),
        apFrom("ap_suppliers").select("name, address"),
        listMappingClients(),
      ]);
      if (ov.error) throw ov.error;
      if (sup.error) throw sup.error;
      if (w.error) throw w.error;
      if (f.error) throw f.error;
      if (i.error) throw i.error;
      if (sp.error) throw sp.error;
      return {
        clients: clients as MappingClient[],
        supplierAddresses: (sp.data ?? []) as { name: string; address: string | null }[],
        worksites: (w.data ?? []) as WorksiteRow[],
        factors: ((f.data ?? []) as (CarbonFactor & { value_max?: number | null })[]).map(
          (row) => ({ ...row, valueMax: row.value_max ?? null }),
        ),
        inputs: (i.data ?? []) as InputRow[],
        supplies: (sup.data ?? []) as SupplyRow[],
        overrides: (ov.data ?? []) as SupplyOverrideRow[],
      };
    },
  });

  if (isLoading) return <p className="p-6 text-sm text-muted-foreground">Chargement…</p>;
  if (error) {
    return (
      <p className="p-6 text-sm text-destructive">
        Impossible de charger le module : {(error as Error).message}
      </p>
    );
  }
  if (!data) return null;

  const factors: FactorMap = Object.fromEntries(data.factors.map((f) => [f.code, f]));
  const inputsByWorksite = new Map(data.inputs.map((r) => [r.worksite_id, r]));
  const suppliesByWorksite = new Map<string, SupplyForImpact[]>();
  const overrideBySupply = new Map(data.overrides.map((o) => [o.supply_id, o]));
  const supplierAddressByName = new Map(
    data.supplierAddresses.map((x) => [normalizeSupplier(x.name), x.address ?? null]),
  );
  for (const r of data.supplies) {
    const list = suppliesByWorksite.get(r.worksite_id) ?? [];
    const o = overrideBySupply.get(r.id);
    list.push({
      id: r.id,
      item: r.item,
      quantityValue: r.quantity_value,
      quantityUnit: r.quantity_unit,
      supplierAddress: supplierAddressByName.get(normalizeSupplier(r.supplier)) ?? null,
      override: o
        ? {
            distanceKmOneWay: o.distance_km_one_way,
            trips: o.trips,
            excluded: o.excluded,
          }
        : null,
    });
    suppliesByWorksite.set(r.worksite_id, list);
  }
  const validatedCount = data.factors.filter(
    (f) => f.status === "valide" && f.value !== null,
  ).length;

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <header>
        <h1 className="font-serif text-2xl text-primary">Empreinte eau + carbone</h1>
        <p className="text-sm text-muted-foreground">
          Estimation par chantier. Les données viennent d'Assistant AP ; les facteurs doivent être
          validés avant tout calcul. {validatedCount} facteur(s) sur {data.factors.length} sont
          validés.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Facteurs d'émission</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {data.factors.map((f) => (
            <FactorRow
              key={f.code}
              factor={f}
              canEdit={canEdit}
              onSaved={() => qc.invalidateQueries({ queryKey: ["pilot-empreinte"] })}
            />
          ))}
        </CardContent>
      </Card>

      <section className="space-y-4">
        <h2 className="font-serif text-lg text-primary">Chantiers</h2>
        {data.worksites.length === 0 && (
          <p className="text-sm text-muted-foreground">Aucun chantier dans Assistant AP.</p>
        )}
        {data.worksites.map((w) => (
          <WorksiteCard
            key={w.id}
            worksite={w}
            input={inputsByWorksite.get(w.id)}
            supplies={suppliesByWorksite.get(w.id) ?? []}
            clients={data.clients}
            factors={factors}
            canEdit={canEdit}
            onSaved={() => qc.invalidateQueries({ queryKey: ["pilot-empreinte"] })}
          />
        ))}
      </section>
    </div>
  );
}

const STATUS_LABEL: Record<CarbonFactor["status"], string> = {
  a_sourcer: "À sourcer",
  estimation: "Estimatif",
  valide: "Validé",
};

function FactorRow({
  factor,
  canEdit,
  onSaved,
}: {
  factor: CarbonFactor;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const [value, setValue] = useState(factor.value === null ? "" : String(factor.value));
  const [status, setStatus] = useState<CarbonFactor["status"]>(factor.status);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function save() {
    const parsed = parseNumber(value);
    if ((status === "valide" || status === "estimation") && parsed === null) {
      setMessage("Un facteur validé ou estimé doit avoir une valeur.");
      return;
    }
    setSaving(true);
    const { error } = await apFrom("pilot_carbon_factors")
      .update({ value: parsed, status })
      .eq("code", factor.code);
    setSaving(false);
    setMessage(error ? `Erreur : ${error.message}` : "Enregistré.");
    if (!error) onSaved();
  }

  return (
    <div className="grid gap-2 border-b pb-3 last:border-0 md:grid-cols-[1fr_120px_auto] md:items-end">
      <div>
        <div className="flex items-center gap-2">
          <span className="font-medium">{factor.label}</span>
          <Badge variant={factor.status === "valide" ? "default" : "outline"}>
            {STATUS_LABEL[factor.status]}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          Unité : {factor.unit} · Valeur : {formatFactorValue(factor)} · Source :{" "}
          {factor.source || "non renseignée"}
        </p>
      </div>
      <div>
        <Label className="text-xs">Valeur</Label>
        <Input
          inputMode="decimal"
          value={value}
          disabled={!canEdit}
          onChange={(e) => setValue(e.target.value)}
          placeholder="à renseigner"
        />
      </div>
      {canEdit && (
        <div className="flex items-center gap-3">
          <select
            aria-label="Statut du facteur"
            className="h-9 rounded-md border bg-background px-2 text-xs"
            value={status}
            onChange={(e) => setStatus(e.target.value as CarbonFactor["status"])}
          >
            <option value="a_sourcer">À sourcer</option>
            <option value="estimation">Estimatif (non sourcé)</option>
            <option value="valide">Validé</option>
          </select>
          <Button size="sm" onClick={save} disabled={saving}>
            Enregistrer
          </Button>
        </div>
      )}
      {message && <p className="text-xs text-muted-foreground md:col-span-3">{message}</p>}
    </div>
  );
}

function WorksiteCard({
  worksite,
  input,
  supplies,
  clients,
  factors,
  canEdit,
  onSaved,
}: {
  worksite: WorksiteRow;
  input: InputRow | undefined;
  supplies: SupplyForImpact[];
  clients: MappingClient[];
  factors: FactorMap;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const toText = (v: number | null | undefined) => (v == null ? "" : String(v));
  const [draft, setDraft] = useState<DraftInputs>({
    surface: toText(input?.surface_m2),
    // Sans distance enregistrée : moyenne par défaut de 15 km, signalée comme estimation.
    distance: input?.distance_km == null ? "15" : toText(input.distance_km),
    distanceEstimated: input?.distance_km == null ? true : input.distance_estimated === true,
    motorHours: toText(input?.motor_hours),
    workDays: toText(input?.work_days),
    plantingYear: toText(input?.planting_year ?? 1),
    pctCouvre: toText(input?.pct_couvre_sol),
    pctVivaces: toText(input?.pct_vivaces),
    pctArbustes: toText(input?.pct_arbustes),
    pctArbres: toText(input?.pct_arbres),
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const classification = classifySupplies(supplies);
  const mix = wateringMixFrom(draft);
  const planting = (([1, 2, 3].includes(parseNumber(draft.plantingYear) ?? 1)
    ? parseNumber(draft.plantingYear)
    : 1) ?? 1) as 1 | 2 | 3;
  const impact = computeWorksiteImpact(
    {
      surfaceM2: parseNumber(draft.surface),
      distanceKm: parseNumber(draft.distance),
      distanceEstimated: draft.distanceEstimated,
      workDays: parseNumber(draft.workDays),
      motorHours: parseNumber(draft.motorHours),
      plantingYear: planting,
      wateringMix: mix,
      materials: classification.materials,
      materialsMissing: classification.unclassified,
    },
    factors,
  );
  const mixTotal = [draft.pctCouvre, draft.pctVivaces, draft.pctArbustes, draft.pctArbres]
    .map((v) => parseNumber(v) ?? 0)
    .reduce((a, b) => a + b, 0);

  const [distanceNote, setDistanceNote] = useState<string | null>(null);

  async function computeDistance() {
    setDistanceNote("Calcul en cours…");
    try {
      const clients = await listMappingClients();
      const match = matchClientByName(worksite.client_label, clients);
      if (match.status === "none") {
        setDistanceNote(
          "Aucune fiche client avec adresse ne correspond à ce chantier : saisie manuelle.",
        );
        return;
      }
      if (match.status === "ambiguous") {
        setDistanceNote(`${match.count} fiches portent ce nom : saisie manuelle.`);
        return;
      }
      const res = await oneWayDistanceKm(match.client.address ?? "");
      if (!res) {
        setDistanceNote("Adresse introuvable : saisie manuelle.");
        return;
      }
      setDraft({ ...draft, distance: String(res.km), distanceEstimated: false });
      setDistanceNote(
        `${res.km} km aller (${res.kind === "route" ? "itinéraire routier" : "estimation à vol d'oiseau"}). Enregistrez pour conserver.`,
      );
    } catch {
      setDistanceNote("Calcul impossible : saisie manuelle.");
    }
  }

  async function save() {
    setSaving(true);
    const { error } = await apFrom("pilot_worksite_impact_inputs").upsert(
      {
        worksite_id: worksite.id,
        surface_m2: parseNumber(draft.surface),
        distance_km: parseNumber(draft.distance),
        distance_estimated: draft.distanceEstimated,
        motor_hours: parseNumber(draft.motorHours),
        work_days: parseNumber(draft.workDays),
        planting_year: planting,
        pct_couvre_sol: parseNumber(draft.pctCouvre),
        pct_vivaces: parseNumber(draft.pctVivaces),
        pct_arbustes: parseNumber(draft.pctArbustes),
        pct_arbres: parseNumber(draft.pctArbres),
      },
      { onConflict: "worksite_id" },
    );
    setSaving(false);
    setMessage(error ? `Erreur : ${error.message}` : "Enregistré.");
    if (!error) onSaved();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {worksite.client_label}{" "}
          <span className="text-sm font-normal text-muted-foreground">
            · {formatDate(worksite)}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-3">
          <Field
            label="Surface (m²)"
            value={draft.surface}
            disabled={!canEdit}
            onChange={(v) => setDraft({ ...draft, surface: v })}
          />
          <Field
            label="Distance domicile → chantier (km, aller simple)"
            value={draft.distance}
            disabled={!canEdit}
            onChange={(v) => setDraft({ ...draft, distance: v, distanceEstimated: false })}
          />
          <Field
            label="Jours de chantier"
            value={draft.workDays}
            disabled={!canEdit}
            onChange={(v) => setDraft({ ...draft, workDays: v })}
          />
          <Field
            label="Heures de motobineuse (h)"
            value={draft.motorHours}
            disabled={!canEdit}
            onChange={(v) => setDraft({ ...draft, motorHours: v })}
          />
          <Field
            label="Année après plantation (1, 2 ou 3 = entretien)"
            value={draft.plantingYear}
            disabled={!canEdit}
            onChange={(v) => setDraft({ ...draft, plantingYear: v })}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!canEdit}
            onClick={computeDistance}
          >
            Distance depuis la fiche client
          </Button>
          {distanceNote && <p className="text-xs text-muted-foreground">{distanceNote}</p>}
        </div>

        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Répartition de la surface (%) — doit totaliser 100 % · total saisi : {mixTotal} %
          </p>
          <div className="grid gap-3 md:grid-cols-4">
            <Field
              label="Couvre-sol (5–10 L/m²)"
              value={draft.pctCouvre}
              disabled={!canEdit}
              onChange={(v) => setDraft({ ...draft, pctCouvre: v })}
            />
            <Field
              label="Vivaces (5–10 L/m²)"
              value={draft.pctVivaces}
              disabled={!canEdit}
              onChange={(v) => setDraft({ ...draft, pctVivaces: v })}
            />
            <Field
              label="Petits arbustes (15–25 L/m²)"
              value={draft.pctArbustes}
              disabled={!canEdit}
              onChange={(v) => setDraft({ ...draft, pctArbustes: v })}
            />
            <Field
              label="Grands arbustes et arbres (30–50 L/m²)"
              value={draft.pctArbres}
              disabled={!canEdit}
              onChange={(v) => setDraft({ ...draft, pctArbres: v })}
            />
          </div>
        </div>

        <div className="grid gap-2 text-sm md:grid-cols-2">
          <div>
            <p className="text-xs text-muted-foreground">Carbone</p>
            <p className="font-medium">{formatValue(impact.carbon, "kg CO2e")}</p>
            {impact.carbonEstimated && (
              <p className="text-xs text-amber-700">
                Inclut une estimation non sourcée (voir « Facteurs d'émission »).
              </p>
            )}
          </div>
          <div>
            <p className="text-xs text-muted-foreground">
              Eau (majoration {planting === 3 ? "entretien, aucune" : `année ${planting}`} incluse)
            </p>
            <p className="font-medium">{formatValue(impact.water, "L")}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Fiabilité du calcul</p>
            <p className="font-medium">
              {impact.reliabilityScore === null ? "—" : `${impact.reliabilityScore} %`}
            </p>
          </div>
        </div>

        <SupplyOverrides
          supplies={supplies}
          siteAddress={siteAddressFor(worksite.client_label, clients)}
          canEdit={canEdit}
          onSaved={onSaved}
        />

        {impact.missing.length > 0 && (
          <div className="rounded-md bg-muted/50 p-3 text-xs">
            <p className="mb-1 font-medium">Données manquantes</p>
            <ul className="list-disc space-y-0.5 pl-4">
              {impact.missing.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
        )}

        {canEdit && (
          <div className="flex items-center gap-3">
            <Button size="sm" onClick={save} disabled={saving}>
              Enregistrer les saisies
            </Button>
            {message && <span className="text-xs text-muted-foreground">{message}</span>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function normalizeSupplier(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function siteAddressFor(label: string, clients: MappingClient[]): string | null {
  const m = matchClientByName(label, clients);
  return m.status === "unique" ? (m.client.address ?? null) : null;
}

function SupplyOverrides({
  supplies,
  siteAddress,
  canEdit,
  onSaved,
}: {
  supplies: SupplyForImpact[];
  siteAddress: string | null;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const rows = supplies.filter(needsManualInput);
  if (rows.length === 0) return null;
  return (
    <div className="space-y-3 rounded-md border p-3">
      <p className="text-xs font-medium">
        Fournitures à compléter (distance et nombre de livraisons, ou exclusion)
      </p>
      {rows.map((s) => (
        <SupplyOverrideRow
          key={s.id ?? s.item}
          supply={s}
          siteAddress={siteAddress}
          canEdit={canEdit}
          onSaved={onSaved}
        />
      ))}
    </div>
  );
}

function SupplyOverrideRow({
  supply,
  siteAddress,
  canEdit,
  onSaved,
}: {
  supply: SupplyForImpact;
  siteAddress: string | null;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const txt = (v: number | null | undefined) => (v == null ? "" : String(v));
  const [distance, setDistance] = useState(txt(supply.override?.distanceKmOneWay));
  const [trips, setTrips] = useState(txt(supply.override?.trips));
  const [excluded, setExcluded] = useState(supply.override?.excluded ?? false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function computeFromSupplier() {
    if (!supply.supplierAddress || !siteAddress) return;
    setMessage("Calcul en cours…");
    const res = await routeDistanceKm(supply.supplierAddress, siteAddress);
    if (!res) {
      setMessage("Adresse introuvable : saisie manuelle.");
      return;
    }
    setDistance(String(res.km));
    setMessage(
      `${res.km} km (${res.kind === "route" ? "itinéraire routier" : "estimation"}). Enregistrez.`,
    );
  }

  async function save() {
    if (!supply.id) return;
    setSaving(true);
    const { error } = await apFrom("pilot_supply_impact_overrides").upsert(
      {
        supply_id: supply.id,
        distance_km_one_way: parseNumber(distance),
        trips: parseNumber(trips),
        excluded,
      },
      { onConflict: "supply_id" },
    );
    setSaving(false);
    setMessage(error ? `Erreur : ${error.message}` : "Enregistré.");
    if (!error) onSaved();
  }

  return (
    <div className="grid items-end gap-3 md:grid-cols-[1fr_9rem_9rem_auto]">
      <p className="text-sm">
        {supply.item}
        {supply.quantityValue !== null && (
          <span className="text-xs text-muted-foreground">
            {" "}
            · {supply.quantityValue} {supply.quantityUnit ?? ""}
          </span>
        )}
      </p>
      <div className="space-y-1">
        <Field
          label="Aller simple (km)"
          value={distance}
          disabled={!canEdit}
          onChange={setDistance}
        />
        {canEdit && supply.supplierAddress && siteAddress && (
          <Button type="button" variant="outline" size="sm" onClick={computeFromSupplier}>
            Depuis le fournisseur
          </Button>
        )}
      </div>
      <Field label="Livraisons" value={trips} disabled={!canEdit} onChange={setTrips} />
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-1 text-xs">
          <input
            type="checkbox"
            checked={excluded}
            disabled={!canEdit}
            onChange={(e) => setExcluded(e.target.checked)}
          />
          Exclure
        </label>
        {canEdit && (
          <Button size="sm" onClick={save} disabled={saving}>
            Enregistrer
          </Button>
        )}
        {message && <span className="text-xs text-muted-foreground">{message}</span>}
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      <Input
        inputMode="decimal"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
