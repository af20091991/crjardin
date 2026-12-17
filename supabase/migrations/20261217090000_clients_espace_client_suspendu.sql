-- Suspension de l'espace client (lien partagé, classique et Premium).
-- Réversible : aucune donnée supprimée, valeur par défaut « actif » pour toutes les fiches existantes.
alter table public.clients
  add column if not exists espace_client_suspendu boolean not null default false;
