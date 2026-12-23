-- Calendrier de travaux : document de référence choisi par l'admin dans Documents.
-- Idempotent. ON DELETE SET NULL : si le document est supprimé, il n'y a plus de référence.
alter table public.client_premium
  add column if not exists reference_document_id uuid
    references public.client_premium_documents(id) on delete set null;
