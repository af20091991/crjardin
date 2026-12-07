import { supabase } from "@/integrations/supabase/client";
import { CR_ALBUM_START_DATE, planCrAlbumNames } from "@/lib/cr-album-naming";

/**
 * Classement automatique des photos des CR envoyés dans l'album « Intervention [mois] [année] [n°] ».
 *
 * Règles :
 * - Ne concerne que les CR envoyés au client (sent_to_client_at) dont la date d'intervention
 *   est à partir du 25/11/2026.
 * - Seules les photos incluses au CR (include_in_report) et sans album sont classées.
 *   Une photo déjà dans un album (ou déplacée à la main) n'est jamais déplacée.
 * - Une photo n'appartient qu'à un seul album (déplacement, pas de copie).
 * - Si l'utilisateur supprime un album CR, il n'est pas recréé (cr_album_assigned reste à true).
 * - Opération idempotente : rejouer la synchronisation ne crée pas de doublon.
 *
 * Les colonnes cr_album_id / cr_album_assigned ne figurent pas dans les types générés
 * (src/integrations/supabase/types.ts, fichier protégé) : accès via une vue minimale non typée.
 */

interface IntervRow {
  id: string;
  intervention_date: string;
  created_at: string;
  cr_album_id: string | null;
  cr_album_assigned: boolean;
}

interface AlbumRow {
  id: string;
  name: string;
}

interface Result<T> {
  data: T | null;
  error: { message: string } | null;
}

// Vue minimale des requêtes utilisées ici. Les colonnes CR ne sont pas dans les types générés.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as { from: (table: string) => any };

export async function syncCrPhotoAlbums(clientId: string): Promise<void> {
  const { data: rows, error } = (await db
    .from("interventions")
    .select("id, intervention_date, created_at, cr_album_id, cr_album_assigned")
    .eq("client_id", clientId)
    .not("sent_to_client_at", "is", null)
    .gte("intervention_date", CR_ALBUM_START_DATE)) as Result<IntervRow[]>;
  if (error) throw new Error(error.message);
  const interventions = rows ?? [];
  if (interventions.length === 0) return;

  const names = planCrAlbumNames(interventions);
  const { data: userRes } = await supabase.auth.getUser();
  const userId = userRes.user?.id;
  if (!userId) throw new Error("Session expirée");

  for (const iv of interventions) {
    const expectedName = names.get(iv.id);
    if (!expectedName) continue;

    let albumId: string | null = null;

    if (iv.cr_album_id) {
      const { data: album } = (await db
        .from("client_photo_albums")
        .select("id, name")
        .eq("id", iv.cr_album_id)
        .maybeSingle()) as Result<AlbumRow>;
      if (!album) continue; // album supprimé entre-temps : ne pas recréer
      albumId = album.id;
      if (album.name !== expectedName) {
        const { error: renameError } = await db
          .from("client_photo_albums")
          .update({ name: expectedName })
          .eq("id", album.id);
        if (renameError) throw new Error(renameError.message);
      }
    } else if (iv.cr_album_assigned) {
      continue; // l'utilisateur a supprimé l'album : on respecte sa décision
    } else {
      const { data: existing } = (await db
        .from("client_photo_albums")
        .select("id, name")
        .eq("client_id", clientId)
        .eq("name", expectedName)
        .maybeSingle()) as Result<AlbumRow>;
      if (existing) {
        albumId = existing.id;
      } else {
        const { data: created, error: createError } = (await db
          .from("client_photo_albums")
          .insert({ client_id: clientId, user_id: userId, name: expectedName })
          .select("id")
          .single()) as Result<{ id: string }>;
        if (createError || !created)
          throw new Error(createError?.message ?? "Création d'album impossible");
        albumId = created.id;
      }
      const { error: linkError } = await db
        .from("interventions")
        .update({ cr_album_id: albumId, cr_album_assigned: true })
        .eq("id", iv.id);
      if (linkError) throw new Error(linkError.message);
    }

    if (!albumId) continue;

    // Ne classe que les photos sans album : aucune photo déplacée à la main n'est touchée.
    // client_id est renseigné : le trigger check_photo_album_client exige que la photo
    // et son album appartiennent au même client (les photos de CR n'ont pas ce champ en base).
    const { error: photoError } = await db
      .from("intervention_photos")
      .update({ album_id: albumId, client_id: clientId })
      .eq("intervention_id", iv.id)
      .eq("include_in_report", true)
      .is("album_id", null);
    if (photoError) throw new Error(photoError.message);
  }
}
