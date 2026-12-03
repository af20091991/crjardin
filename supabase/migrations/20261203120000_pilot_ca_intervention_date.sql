-- Date d'intervention des ventes de Pilot Pro : base du calcul des rappels (48 h, 24 h, 12 h).
-- Idempotent. Aucune donnée existante modifiée ; la colonne reste vide tant qu'elle n'est pas renseignée.
ALTER TABLE public.pilot_ca_entries
  ADD COLUMN IF NOT EXISTS intervention_date date;
