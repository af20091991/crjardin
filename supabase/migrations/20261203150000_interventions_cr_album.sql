-- Rattachement automatique des photos d'un CR envoyé à son album « Intervention [mois] [année] [n°] ».
-- Idempotent. Aucune nouvelle table : pas de GRANT ni de policy à ajouter (RLS d'interventions inchangée).

ALTER TABLE public.interventions
  ADD COLUMN IF NOT EXISTS cr_album_id uuid
    REFERENCES public.client_photo_albums(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cr_album_assigned boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.interventions.cr_album_id IS
  'Album photo créé automatiquement pour le CR envoyé de cette intervention (NULL si supprimé).';
COMMENT ON COLUMN public.interventions.cr_album_assigned IS
  'true dès qu''un album CR a été créé une fois : empêche de le recréer si l''utilisateur le supprime.';
