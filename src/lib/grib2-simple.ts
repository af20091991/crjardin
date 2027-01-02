// Décodeur GRIB2 minimal pour les prévisions Météo-France AROME (logique pure, sans réseau).
// Périmètre volontairement restreint, vérifié sur une réponse réelle (02/01/2027) :
//   - section 3, modèle de grille 0 (latitude/longitude régulière) ;
//   - section 5, codage simple (représentation 0) ;
//   - section 6 : bitmap optionnel (indicateur 0) ou absent (255).
// Tout autre format est refusé explicitement.

export interface GribGrid {
  ni: number;
  nj: number;
  la1: number;
  lo1: number;
  di: number;
  dj: number;
  scanMode: number;
}

export interface GribField {
  grid: GribGrid;
  /** Valeurs en ordre « ligne par ligne » (j * ni + i). null = point absent. */
  values: (number | null)[];
}

function readBits(bytes: Uint8Array, bitPos: number, nbits: number): number {
  let value = 0;
  for (let b = 0; b < nbits; b++) {
    const p = bitPos + b;
    const bit = (bytes[p >> 3] >> (7 - (p & 7))) & 1;
    value = value * 2 + bit;
  }
  return value;
}

/** Entier signé GRIB : bit de signe + valeur absolue (pas en complément à deux). */
function signMag16(dv: DataView, offset: number): number {
  const raw = dv.getUint16(offset, false);
  return raw & 0x8000 ? -(raw & 0x7fff) : raw;
}

function signMag32(dv: DataView, offset: number): number {
  const raw = dv.getUint32(offset, false);
  return raw & 0x80000000 ? -(raw & 0x7fffffff) : raw;
}

/** Décode le premier message GRIB2 du fichier. */
export function decodeGrib2Simple(bytes: Uint8Array): GribField {
  const text = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (text !== "GRIB") throw new Error("Fichier GRIB invalide.");
  if (bytes[7] !== 2) throw new Error("Édition GRIB non prise en charge.");
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const total = Number(dv.getBigUint64(8, false));
  if (total > bytes.length) throw new Error("Message GRIB tronqué.");

  let grid: GribGrid | null = null;
  let nPacked = 0;
  let refValue = 0;
  let binScale = 0;
  let decScale = 0;
  let nbits = 0;
  let bitmap: Uint8Array | null = null;
  let dataStart = -1;
  let numPoints = 0;

  let pos = 16;
  while (pos < total - 4) {
    const len = dv.getUint32(pos, false);
    const num = bytes[pos + 4];
    if (num === 3) {
      if (dv.getUint16(pos + 12, false) !== 0)
        throw new Error("Modèle de grille non pris en charge.");
      numPoints = dv.getUint32(pos + 6, false);
      grid = {
        ni: dv.getUint32(pos + 30, false),
        nj: dv.getUint32(pos + 34, false),
        la1: signMag32(dv, pos + 46) / 1e6,
        lo1: signMag32(dv, pos + 50) / 1e6,
        di: dv.getUint32(pos + 63, false) / 1e6,
        dj: dv.getUint32(pos + 67, false) / 1e6,
        scanMode: bytes[pos + 71],
      };
    } else if (num === 5) {
      if (dv.getUint16(pos + 9, false) !== 0)
        throw new Error("Codage des données non pris en charge.");
      refValue = dv.getFloat32(pos + 11, false);
      binScale = signMag16(dv, pos + 15);
      decScale = signMag16(dv, pos + 17);
      nbits = bytes[pos + 19];
      nPacked = dv.getUint32(pos + 5, false);
    } else if (num === 6) {
      const indicator = bytes[pos + 5];
      if (indicator === 0) {
        bitmap = bytes.subarray(pos + 6, pos + len);
      } else if (indicator !== 255) {
        throw new Error("Bitmap non pris en charge.");
      }
    } else if (num === 7) {
      dataStart = pos + 5;
    }
    pos += len;
  }

  if (!grid || dataStart < 0) throw new Error("Sections GRIB incomplètes.");
  const { ni, nj } = grid;
  if (grid.scanMode & 0x20) throw new Error("Balayage en colonnes non pris en charge.");
  if (ni * nj !== numPoints) throw new Error("Nombre de points incohérent.");

  const values: (number | null)[] = new Array(numPoints).fill(null);
  const scale = Math.pow(2, binScale);
  const decFactor = Math.pow(10, -decScale);
  let bitPos = dataStart * 8;
  let dataIndex = 0;
  for (let k = 0; k < numPoints; k++) {
    const present = bitmap ? ((bitmap[k >> 3] >> (7 - (k & 7))) & 1) === 1 : true;
    if (!present) continue;
    const raw = nbits === 0 ? 0 : readBits(bytes, bitPos, nbits);
    bitPos += nbits;
    const value = (refValue + raw * scale) * decFactor;
    // Position géographique du point k selon le mode de balayage.
    const iScan = k % ni;
    const jScan = Math.floor(k / ni);
    const i = grid.scanMode & 0x80 ? ni - 1 - iScan : iScan;
    const j = grid.scanMode & 0x40 ? nj - 1 - jScan : jScan;
    values[j * ni + i] = value;
    dataIndex++;
  }
  if (!bitmap && dataIndex !== nPacked) throw new Error("Nombre de valeurs incohérent.");
  return { grid, values };
}

/** Valeur du point de grille le plus proche (null si hors grille ou absent). */
export function valueAtNearest(field: GribField, lat: number, lng: number): number | null {
  const { ni, nj, la1, lo1, di, dj } = field.grid;
  const i = Math.round((lng - lo1) / di);
  const j = Math.round((la1 - lat) / dj);
  if (i < 0 || j < 0 || i >= ni || j >= nj) return null;
  return field.values[j * ni + i] ?? null;
}
