import { createFileRoute } from "@tanstack/react-router";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DirectionPanel } from "@/components/pilot/panels/DirectionPanel";
import { FinancePanel } from "@/components/pilot/panels/FinancePanel";
import { SantePanel } from "@/components/pilot/panels/SantePanel";
import { ObjectifsPanel } from "@/components/pilot/panels/ObjectifsPanel";
import { PositionnementPanel } from "@/components/pilot/panels/PositionnementPanel";
import { BenchmarkPanel } from "@/components/pilot/panels/BenchmarkPanel";
import { CumulAnnualPanel } from "@/components/pilot/CumulAnnualPanel";
import { usePilotYearScope } from "@/lib/pilot-mode";
import { Route } from "@/routes/_authenticated/pilot.pilotage";
import { Vue, VUES } from "@/routes/_authenticated/pilot.pilotage";

const VUE_LABELS: Record<Vue, string> = {
  direction: "Direction",
  finance: "Finance",
  sante: "Santé de l'activité",
  positionnement: "Positionnement clients",
  objectifs: "Objectifs",
  benchmark: "Comparatifs et prévisions",
};

function PilotagePage() {
  const { vue = "direction", filter } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { all: allYears } = usePilotYearScope();
  if (allYears) {
    return (
      <div className="space-y-5">
        <CumulAnnualPanel note="Vue cumulée : les autres onglets se consultent par exercice." />
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <Tabs
        value={vue}
        onValueChange={(v) => navigate({ search: { vue: v as Vue }, replace: true })}
      >
        <TabsList className="flex h-auto flex-wrap justify-start">
          {VUES.map((v) => (
            <TabsTrigger key={v} value={v}>
              {VUE_LABELS[v]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="direction" className="mt-4">
          <DirectionPanel />
        </TabsContent>
        <TabsContent value="finance" className="mt-4">
          <FinancePanel />
        </TabsContent>
        <TabsContent value="sante" className="mt-4">
          <SantePanel />
        </TabsContent>
        <TabsContent value="objectifs" className="mt-4">
          <ObjectifsPanel
            filter={filter}
            onClearFilter={() => navigate({ search: { vue: "objectifs" } })}
          />
        </TabsContent>
        <TabsContent value="benchmark" className="mt-4">
          <BenchmarkPanel />
        </TabsContent>
        <TabsContent value="positionnement" className="mt-4">
          <PositionnementPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export { PilotagePage };
export default PilotagePage;
