-- Fournisseurs : adresse du point de départ (dépôt ou magasin), pour calculer la distance fournisseur → chantier. Idempotent.
ALTER TABLE public.ap_suppliers ADD COLUMN IF NOT EXISTS address text;
