import { signalSstCalendarWrite } from "@/lib/sst-calendar-changes";
import { supabase } from "@/integrations/supabase/client";

/** Listes de référence reprises de l'outil « Fiche chantier » SST. */
export const INTERVENANTS = ["Chloé", "Fanny", "Angélique", "Lionel"] as const;

export const EQUIPMENT_GROUPS: { group: string; items: string[] }[] = [
  {
    group: "Taille-haie",
    items: [
      "Taille-haie déflecteur (R)",
      "Taille-haie double peigne (T)",
      "Taille-haie perche télescopique",
      "Taille-haie perche de rabattage",
    ],
  },
  {
    group: "Motorisé",
    items: [
      "Souffleur",
      "Tondeuse",
      "Débroussailleuse",
      "Broyeur",
      "Désherbeur thermique",
      "Tronçonneuse",
      "Tronçonneuse perche",
    ],
  },
  {
    group: "Outils à main",
    items: [
      "Râteau feuille",
      "Râteau métal",
      "Pioche",
      "Bêche",
      "Fourche",
      "Balai brosse",
      "Pelle minérale",
      "Pelle terre",
      "Échenilloir",
      "Sécateur à main",
      "Sécateur de force",
      "Cisaille",
    ],
  },
  { group: "Accessoires", items: ["Escabeau", "Poubelle", "Sacs à déchets", "Rampes"] },
  {
    group: "Batterie",
    items: [
      "AP200S",
      "AP300",
      "AP500S",
      "AR3000",
      "AS1",
      "Batterie portable",
      "Chargeur AL301",
      "Chargeur AS1",
    ],
  },
];

export const EPI_OPTIONS = [
  "Chaussures de sécurité",
  "Gants",
  "Lunettes",
  "Casque anti-bruit",
  "Gants anti-coupure",
  "Pantalon anti-coupure",
  "Visière",
  "Gilet haute visibilité",
  "Masque à poussière",
  "Casque",
] as const;

export const TASK_GROUPS: { group: string; items: string[] }[] = [
  {
    group: "Taille de haie",
    items: [
      "Taille de haie sur 1 face",
      "Taille de haie sur 2 faces",
      "Taille de haie sur 3 faces",
      "Taille de haie de rabattage",
    ],
  },
  {
    group: "Élagage & arbres",
    items: [
      "Taille d'arbustes",
      "Taille de rosiers",
      "Taille de fruitiers",
      "Élagage",
      "Abattage",
      "Broyage des branches",
    ],
  },
  {
    group: "Entretien de pelouse",
    items: [
      "Tonte",
      "Tonte mulching",
      "Scarification",
      "Aération du gazon",
      "Engazonnement / semis",
      "Réfection de pelouse",
    ],
  },
  {
    group: "Entretien de massif",
    items: [
      "Désherbage manuel",
      "Désherbage thermique",
      "Binage",
      "Sarclage",
      "Paillage",
      "Apport d'engrais / amendement",
      "Nettoyage des massifs",
      "Plantation",
      "Bêchage / préparation du sol",
    ],
  },
  {
    group: "Débroussaillage",
    items: [
      "Débroussaillage léger",
      "Débroussaillage dense",
      "Débroussaillage réglementaire (OLD)",
    ],
  },
  {
    group: "Nettoyage & finitions",
    items: [
      "Ramassage de feuilles",
      "Soufflage des allées",
      "Nettoyage des terrasses / allées",
      "Désherbage des joints",
      "Arrosage",
    ],
  },
  { group: "Évacuation", items: ["Évacuation des déchets verts", "Dépôt en déchèterie"] },
];

export const CHECKLIST_OPTIONS = [
  "Site nettoyé / déchets ramassés",
  "Matériel rangé dans le véhicule",
  "Vérification clés / portail refermé",
  "Photos avant/après réalisées",
  "Client informé de la fin de l'intervention (si présent)",
] as const;

export interface WorksiteSheet {
  id: string;
  user_id: string;
  client_id: string | null;
  civility: string | null;
  client_name: string;
  client_phone: string | null;
  client_phone_backup: string | null;
  contact_person: string | null;
  address: string | null;
  access_complement: string | null;
  intervention_date: string | null;
  intervenant: string | null;
  estimated_hours: number | null;
  required_people: number;
  planning_status: "draft" | "validated";
  client_present: boolean | null;
  green_waste: boolean | null;
  equipment: string[];
  epi: string[];
  tasks: string[];
  checklist: string[];
  photos: string[];
  notes: string | null;
  latitude: number | null;
  longitude: number | null;
  garden_markers: GardenMarker[];
  recycling_center: RecyclingCenterInfo | null;
  created_at: string;
  updated_at: string;
}

/** Repère positionné sur le plan jardin, associé à une tâche prévue. */
export interface GardenMarker {
  id: string;
  lat: number;
  lng: number;
  task: string;
  note?: string;
}

/** Déchèterie la plus proche enregistrée sur la fiche. */
export interface RecyclingCenterInfo {
  name: string;
  address: string;
  lat: number;
  lng: number;
  distance_km: number;
  hours: string[];
}

export type WorksiteSheetInput = Omit<
  WorksiteSheet,
  "id" | "user_id" | "created_at" | "updated_at"
>;

function normalize(row: Record<string, unknown>): WorksiteSheet {
  const arr = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : []);
  return {
    ...(row as unknown as WorksiteSheet),
    equipment: arr(row.equipment),
    epi: arr(row.epi),
    tasks: arr(row.tasks),
    checklist: arr(row.checklist),
    photos: arr(row.photos),
    garden_markers: Array.isArray(row.garden_markers) ? (row.garden_markers as GardenMarker[]) : [],
    recycling_center: (row.recycling_center as RecyclingCenterInfo | null) ?? null,
  };
}

export function emptyWorksiteSheet(): WorksiteSheetInput {
  return {
    client_id: null,
    civility: "",
    client_name: "",
    client_phone: "",
    client_phone_backup: "",
    contact_person: "",
    address: "",
    access_complement: "",
    intervention_date: new Date().toISOString().slice(0, 10),
    intervenant: null,
    estimated_hours: null,
    required_people: 1,
    planning_status: "draft",
    client_present: null,
    green_waste: null,
    equipment: [],
    epi: [],
    tasks: [],
    checklist: [],
    photos: [],
    notes: "",
    latitude: null,
    longitude: null,
    garden_markers: [],
    recycling_center: null,
  };
}

export async function listWorksiteSheets(): Promise<WorksiteSheet[]> {
  const { data, error } = await supabase
    .from("worksite_sheets")
    .select("*")
    .order("intervention_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => normalize(r as Record<string, unknown>));
}

/** Liste les fiches jardin rattachées à un client donné. */
export async function listWorksiteSheetsByClient(clientId: string): Promise<WorksiteSheet[]> {
  const { data, error } = await supabase
    .from("worksite_sheets")
    .select("*")
    .eq("client_id", clientId)
    .order("intervention_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => normalize(r as Record<string, unknown>));
}

export async function getWorksiteSheet(id: string): Promise<WorksiteSheet> {
  const { data, error } = await supabase.from("worksite_sheets").select("*").eq("id", id).single();
  if (error) throw error;
  return normalize(data as Record<string, unknown>);
}

export async function createWorksiteSheet(input: WorksiteSheetInput): Promise<WorksiteSheet> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Non authentifié");

  // La création doit rester tolérante : les champs de planning sont facultatifs
  // lors de la saisie minimale d'une nouvelle fiche et leurs valeurs par défaut
  // sont gérées par PostgreSQL.
  const payload = {
    client_id: input.client_id || null,
    civility: input.civility?.trim() || null,
    client_name: input.client_name.trim(),
    client_phone: input.client_phone?.trim() || null,
    client_phone_backup: input.client_phone_backup?.trim() || null,
    contact_person: input.contact_person?.trim() || null,
    address: input.address?.trim() || null,
    access_complement: input.access_complement?.trim() || null,
    intervention_date: input.intervention_date || null,
    intervenant: input.intervenant || null,
    estimated_hours:
      input.estimated_hours == null || Number.isNaN(Number(input.estimated_hours))
        ? null
        : Number(input.estimated_hours),
    required_people: Math.max(1, Number(input.required_people) || 1),
    planning_status: input.planning_status === "validated" ? "validated" : "draft",
    client_present: input.client_present ?? null,
    green_waste: input.green_waste ?? null,
    equipment: input.equipment ?? [],
    epi: input.epi ?? [],
    tasks: input.tasks ?? [],
    checklist: input.checklist ?? [],
    photos: input.photos ?? [],
    notes: input.notes?.trim() || null,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    garden_markers: input.garden_markers ?? [],
    recycling_center: input.recycling_center ?? null,
    user_id: auth.user.id,
  };

  const { data, error } = await supabase
    .from("worksite_sheets")
    .insert(payload as never)
    .select()
    .single();

  if (error) {
    throw new Error(`Impossible de créer la fiche SST : ${error.message}`);
  }
  if (!data) {
    throw new Error("Impossible de créer la fiche SST : aucune fiche retournée.");
  }
  signalSstCalendarWrite();
  return normalize(data as Record<string, unknown>);
}

export async function updateWorksiteSheet(
  id: string,
  input: WorksiteSheetInput,
): Promise<WorksiteSheet> {
  const { data, error } = await supabase
    .from("worksite_sheets")
    .update(input as never)
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  signalSstCalendarWrite();
  return normalize(data as Record<string, unknown>);
}

export async function updateWorksitePlanning(
  id: string,
  patch: Partial<Pick<WorksiteSheet, "estimated_hours" | "required_people" | "planning_status">>,
): Promise<void> {
  const { error } = await supabase
    .from("worksite_sheets")
    .update(patch as never)
    .eq("id", id);
  if (error) throw error;
  signalSstCalendarWrite();
}

export async function deleteWorksiteSheet(id: string): Promise<void> {
  const { data: sheet } = await supabase
    .from("worksite_sheets")
    .select("photos")
    .eq("id", id)
    .maybeSingle();
  const photoPaths = Array.isArray(sheet?.photos)
    ? sheet.photos.filter((value): value is string => typeof value === "string")
    : [];
  const { deleteWorksiteMethodFiles } = await import("@/lib/private-file.functions");
  await deleteWorksiteMethodFiles({ data: { sheetId: id } });
  const { tryRemovePrivateFile } = await import("@/lib/private-file-client");
  for (const storagePath of photoPaths) {
    const removedPrivately = await tryRemovePrivateFile("chantier-photos", storagePath).catch(
      () => false,
    );
    if (!removedPrivately) await supabase.storage.from("chantier-photos").remove([storagePath]);
  }
  const { error } = await supabase.from("worksite_sheets").delete().eq("id", id);
  if (error) throw error;
  signalSstCalendarWrite();
}

/** Upload d'une photo de chantier de fiche, renvoie le chemin de stockage. */
export async function uploadWorksitePhoto(file: File): Promise<string> {
  const { compressImage } = await import("@/lib/storage");
  const blob = await compressImage(file);
  const mime = blob.type || file.type;
  const originalExt = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
  const extensionByMime: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/heic": "heic",
    "image/heif": "heif",
  };
  const ext = extensionByMime[mime] ?? originalExt;
  if (!["jpg", "jpeg", "png", "webp", "gif", "heic", "heif"].includes(ext)) {
    throw new Error("Format de photo non pris en charge.");
  }
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Non authentifié");
  const suffix = Math.random().toString(36).slice(2, 8);
  const path = `${auth.user.id}/fiches/${Date.now()}-${suffix}.${ext}`;
  const { tryUploadPrivateFile } = await import("@/lib/private-file-client");
  const storedPrivately = await tryUploadPrivateFile("chantier-photos", path, blob, file.name);
  if (!storedPrivately) {
    const { error } = await supabase.storage.from("chantier-photos").upload(path, blob, {
      cacheControl: "3600",
      upsert: false,
      contentType: mime && mime !== "application/octet-stream" ? mime : undefined,
    });
    if (error) throw error;
  }
  return path;
}

export async function uploadWorksiteMethodPdf(ficheId: string, blob: Blob): Promise<string> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Non authentifié");
  const path = `${auth.user.id}/sst-mail/${ficheId}/fiche-methode-${Date.now()}.pdf`;
  const { tryUploadPrivateFile } = await import("@/lib/private-file-client");
  const storedPrivately = await tryUploadPrivateFile(
    "chantier-photos",
    path,
    blob,
    "fiche-methode.pdf",
  );
  if (storedPrivately) {
    try {
      const { getPrivateWorksiteEmailUrl } = await import("@/lib/private-file.functions");
      const privateLink = await getPrivateWorksiteEmailUrl({ data: { path } });
      if (privateLink?.url) return privateLink.url;
    } catch {
      // Preserve the established Supabase email link if the private capability cannot be issued.
    }
  }

  const { error } = await supabase.storage.from("chantier-photos").upload(path, blob, {
    cacheControl: "604800",
    upsert: false,
    contentType: "application/pdf",
  });
  if (error) throw error;
  const { data, error: signedError } = await supabase.storage
    .from("chantier-photos")
    .createSignedUrl(path, 60 * 60 * 24 * 7);
  if (signedError) throw signedError;
  return data.signedUrl;
}

export async function worksitePhotoUrl(storagePath: string): Promise<string> {
  const { getAuthenticatedPrivateFileUrl } = await import("@/lib/private-file.functions");
  const { url } = await getAuthenticatedPrivateFileUrl({
    data: { bucket: "chantier-photos", path: storagePath },
  });
  return url;
}
