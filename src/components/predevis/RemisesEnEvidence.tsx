// Remises du devis, en évidence dès l'import : libellé d'origine, montant remisé HT par poste et total.
import { eur } from "@/components/predevis/predevis-format";
import type { PosteRemiseInfo } from "@/lib/predevis-remise";

export type RemiseItem = { poste: number; title: string; info: PosteRemiseInfo };

export function RemisesEnEvidence({ items }: { items: RemiseItem[] }) {
  if (items.length === 0) return null;
  const chantierTotal = items.reduce((s, i) => s + (i.info.total?.amountHt ?? 0), 0);
  const hasTotal = items.some((i) => i.info.total != null);
  return (
    <section className="space-y-3 rounded-xl border-2 border-emerald-600 bg-emerald-50 p-5 text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-100">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-lg">
          {items.length > 1 ? `Remises sur ${items.length} postes` : "Remise sur ce devis"}
        </h3>
        {hasTotal && (
          <span className="text-base font-semibold">Total remisé : {eur(chantierTotal)} HT</span>
        )}
      </div>
      <ul className="space-y-2 text-sm">
        {items.map((i) => (
          <li key={i.poste} className="space-y-0.5">
            <p className="font-medium">
              Poste {i.poste} · {i.title}
            </p>
            {i.info.labels.map((l) => (
              <p key={l}>{l}</p>
            ))}
            {i.info.total ? (
              <p>
                Montant remisé : <strong>{eur(i.info.total.amountHt)} HT</strong>
                <span className="text-emerald-800 dark:text-emerald-300">
                  {" "}
                  soit {i.info.total.percent.toFixed(2).replace(".", ",")} % sur{" "}
                  {eur(i.info.total.baseHt)} HT avant remise
                  {i.info.total.partial ? " (calcul partiel)" : ""}
                </span>
              </p>
            ) : (
              <p className="text-amber-800 dark:text-amber-300">
                Montant non calculable : quantités ou prix unitaires manquants.
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
