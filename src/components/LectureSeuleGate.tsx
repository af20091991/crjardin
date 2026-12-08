import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useIsAdmin } from "@/hooks/use-admin";
import { logViewerAccess, setLectureSeule } from "@/lib/lecture-seule";

/** Active le verrou lecture seule, journalise chaque page consultée et affiche le bandeau (super_lecteur uniquement). */
export function LectureSeuleGate() {
  const { isSuperLecteur } = useIsAdmin();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    setLectureSeule(isSuperLecteur);
  }, [isSuperLecteur]);

  useEffect(() => {
    if (isSuperLecteur) void logViewerAccess(pathname);
  }, [isSuperLecteur, pathname]);

  if (!isSuperLecteur) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-[9999] bg-amber-500 px-2 py-1 text-center text-xs font-semibold text-neutral-900"
    >
      Mode lecture seule — aucune modification n'est enregistrée
    </div>
  );
}
