-- Pré-devis : mentions complémentaires et remises annoncées par poste.
-- Idempotent. Aucune donnée existante modifiée : les anciens postes reçoivent une liste vide.
ALTER TABLE public.predevis_postes
  ADD COLUMN IF NOT EXISTS mentions text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS remises jsonb NOT NULL DEFAULT '[]'::jsonb;
