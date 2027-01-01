#!/usr/bin/env node
/**
 * Pilot Pro — copie vérifiée de Supabase Storage vers le stockage privé o2switch.
 * Par défaut : inventaire uniquement. --copy active la copie.
 * Aucun objet Supabase n'est modifié ou supprimé. Node 20+, dépendances natives uniquement.
 */
import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { appendFile, mkdir, open, readFile, rename, rm, lstat, statfs, link, unlink, realpath } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

const BUCKETS = ["ap-orders","chantier-photos","chat-attachments","client-plannings","client-premium","intervention-reports","pp-backups"];
const PAGE = 500, MIN_FREE = 2 * 1024 ** 3;
const argv = process.argv.slice(2);
const projectArg = argv.find(x => x.startsWith("--project="))?.slice(10) || "production";
const copyMode = argv.includes("--copy");
const verifyMode = argv.includes("--verify-local");
const bucketArg = argv.find(x => x.startsWith("--bucket="))?.slice(9);
const maxNewArg = argv.find(x => x.startsWith("--max-new="))?.slice(10);
const maxNew = maxNewArg === undefined ? 0 : Number(maxNewArg);
const home = process.env.HOME || ".";
const root = join(home, "pp-private-storage");
const PROJECTS = {
  production: { id: "wdygsbmivqxvgkgpbrqc", host: "wdygsbmivqxvgkgpbrqc.supabase.co", buckets: BUCKETS, namespace: "" },
  "pp-secours": { id: "twvtczjoepbufltsqzzm", host: "twvtczjoepbufltsqzzm.supabase.co", buckets: BUCKETS.filter(x => x !== "pp-backups"), namespace: "pp-secours" },
};
const project = PROJECTS[projectArg];
const configPath = process.env.PP_STORAGE_MIGRATION_ENV ||
  (projectArg === "production"
    ? join(home, ".config/pp-storage-migration.env")
    : join(home, ".config/pp-storage-migration-secondary.env"));
const objectRoot = project?.namespace ? join(root, "objects", project.namespace) : join(root, "objects");
const manifestPrefix = "storage-migration-" + (project?.namespace ? project.namespace + "-" : "");

function log(s) { process.stdout.write(new Date().toISOString() + " " + s + "\n"); }
function fail(s) { console.error("ERREUR: " + s); process.exit(1); }
function parseEnv(s) {
  const out = {};
  for (const line of s.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v[0] === "'" && v.at(-1) === "'") || (v[0] === '"' && v.at(-1) === '"')) v = v.slice(1,-1);
    out[m[1]] = v;
  }
  return out;
}
function safeParts(key) {
  if (typeof key !== "string" || !key || key.startsWith("/") || key.includes("\\")) throw Error("Chemin objet invalide");
  const p = key.split("/");
  if (p.some(x => !x || x === "." || x === ".." || x.includes("\0"))) throw Error("Chemin objet dangereux");
  return p;
}
function enc(p) { return p.map(encodeURIComponent).join("/"); }

async function config() {
  let f = {};
  try { f = parseEnv(await readFile(configPath,"utf8")); } catch {}
  const url = (process.env.SUPABASE_URL || f.SUPABASE_URL || "").replace(/\/+$/,"");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || f.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !key) fail("Configuration absente. Créer " + configPath + " avec SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY, droits 600.");
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(url)) fail("SUPABASE_URL doit être HTTPS.");
  return {url,key};
}
async function req(url,key,init={},retry=0) {
  const h = new Headers(init.headers || {});
  h.set("apikey",key); h.set("Authorization","Bearer " + key);
  if (init.body) h.set("Content-Type","application/json");
  const r = await fetch(url,{...init,headers:h,signal:AbortSignal.timeout(900000)});
  if ((r.status === 429 || r.status >= 500) && retry < 5) {
    await r.body?.cancel().catch(()=>{});
    await new Promise(ok=>setTimeout(ok,Math.min(30000,1000*2**retry)));
    return req(url,key,init,retry+1);
  }
  return r;
}
async function listFolder(base,key,bucket,prefix) {
  const all=[];
  for(let offset=0;;offset+=PAGE) {
    const r=await req(base+"/storage/v1/object/list/"+encodeURIComponent(bucket),key,{
      method:"POST",body:JSON.stringify({prefix,limit:PAGE,offset,sortBy:{column:"name",order:"asc"}})
    });
    if(!r.ok) throw Error("Listing "+bucket+"/"+prefix+": HTTP "+r.status+" "+(await r.text()).slice(0,250));
    const a=await r.json(); if(!Array.isArray(a)) throw Error("Réponse listing invalide");
    all.push(...a); if(a.length<PAGE) break;
  }
  return all;
}
async function* walk(base,key,bucket) {
  const stack=[""];
  while(stack.length) {
    const prefix=stack.pop(), entries=await listFolder(base,key,bucket,prefix);
    for(const e of entries) {
      if(!e || typeof e.name!=="string" || e.name.includes("/") || e.name==="." || e.name==="..") throw Error("Entrée de stockage invalide");
      const objectKey=prefix ? prefix+"/"+e.name : e.name;
      if(e.id==null) stack.push(objectKey);
      else yield {bucket,key:objectKey,metadata:e.metadata||{},updatedAt:e.updated_at||e.created_at||null};
    }
  }
}
async function ensurePrivateDirectory(dir) {
  await mkdir(dir,{recursive:true,mode:0o700});
  const info=await lstat(dir);
  if(info.isSymbolicLink() || !info.isDirectory() || (info.mode & 0o777)!==0o700) {
    throw Error("Répertoire privé invalide ou permissions trop ouvertes : "+dir);
  }
}

async function assertNoSymlink(target) {
  const rootInfo = await lstat(root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) throw Error("Racine de stockage privée invalide");
  const rootReal = await realpath(root);
  const targetRealBase = join(rootReal, relative(root, target));
  const rel = relative(rootReal, targetRealBase);
  if (!rel || rel.startsWith(".."+sep) || isAbsolute(rel)) throw Error("Cible hors stockage privé");
  let cursor = rootReal;
  for (const part of rel.split(sep).slice(0, -1)) {
    cursor = join(cursor, part);
    try {
      const info = await lstat(cursor);
      if (info.isSymbolicLink() || !info.isDirectory()) throw Error("Composant de chemin privé invalide");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      break;
    }
  }
  return {rootReal, target:targetRealBase};
}

async function hashFile(path) {
  const h=createHash("sha256");
  for await(const chunk of createReadStream(path)) h.update(chunk);
  return h.digest("hex");
}
async function loadResumeIndex() {
  const dir=join(root,"manifests");
  const files=(await (await import("node:fs/promises")).readdir(dir))
    .filter(n=>n.endsWith(".jsonl") && (project.namespace ? n.startsWith(manifestPrefix) : n.startsWith(manifestPrefix) && !n.startsWith("storage-migration-pp-secours-"))).sort();
  const index=new Map();
  for(const name of files) {
    const content=await readFile(join(dir,name),"utf8").catch(()=> "");
    for(const line of content.split(/\r?\n/)) {
      if(!line) continue;
      try {
        const row=JSON.parse(line);
        if(row.bucket && row.key && ["copied","already-identical","replaced-and-quarantined","resumed-verified"].includes(row.status)) index.set(row.bucket+"/"+row.key,row);
      } catch {}
    }
  }
  return index;
}
async function resumeOne(item, prior, manifestPath) {
  if(!prior || !["copied","already-identical","replaced-and-quarantined","resumed-verified"].includes(prior.status)) return false;
  if((prior.updated_at||null)!==(item.updatedAt||null) || !/^[a-f0-9]{64}$/.test(prior.sha256||"")) return false;
  const target=join(objectRoot,item.bucket,...safeParts(item.key));
  try {
    const st=await lstat(target);
    if(!st.isFile() || st.isSymbolicLink() || (st.mode & 0o077)!==0 || st.size!==Number(prior.bytes)) return false;
    const digest=await hashFile(target);
    if(digest!==prior.sha256) return false;
    await appendFile(manifestPath,JSON.stringify({bucket:item.bucket,key:item.key,bytes:st.size,sha256:digest,updated_at:item.updatedAt,status:"resumed-verified",metadata:item.metadata,verified_at:new Date().toISOString()})+"\n",{mode:0o600});
    return true;
  } catch { return false; }
}

async function copyOne(base,key,item,manifestPath) {
  const parts=safeParts(item.key);
  const target=join(objectRoot,item.bucket,...parts);
  const rel=relative(root,target);
  if(!rel || rel.startsWith(".."+sep) || isAbsolute(rel)) throw Error("Cible hors stockage privé");
  const tmp=join(root,"staging",randomUUID()+".part");
  await mkdir(dirname(target),{recursive:true,mode:0o700});
  const r=await req(base+"/storage/v1/object/"+encodeURIComponent(item.bucket)+"/"+enc(parts),key);
  if(!r.ok || !r.body) throw Error("Téléchargement HTTP "+r.status+" pour "+item.bucket+"/"+item.key);
  const h=createHash("sha256"); let bytes=0;
  const meter=new Transform({transform(chunk,_e,cb){bytes+=chunk.length;h.update(chunk);cb(null,chunk);}});
  try {
    await pipeline(Readable.fromWeb(r.body),meter,createWriteStream(tmp,{flags:"wx",mode:0o600}));
    const digest=h.digest("hex"), expected=item.metadata.size == null ? Number.NaN : Number(item.metadata.size);
    if(Number.isFinite(expected) && expected>=0 && expected!==bytes) throw Error("Taille incohérente: attendu "+expected+", reçu "+bytes);
    let status="copied";
    try {
      const current=await lstat(safeTarget);
      if(current.isFile() && !current.isSymbolicLink() && (current.mode & 0o077)===0 && current.size===bytes && await hashFile(safeTarget)===digest) {
        status="already-identical"; await rm(tmp,{force:true});
      } else {
        const quarantine=join(root,"quarantine",Date.now()+"-"+randomUUID(),item.bucket,...parts);
        await mkdir(dirname(quarantine),{recursive:true,mode:0o700});
        await rename(safeTarget,quarantine); await link(tmp,safeTarget); await unlink(tmp); status="replaced-and-quarantined";
      }
    } catch(e) {
      if(e.code==="ENOENT") { await link(tmp,safeTarget); await unlink(tmp); } else throw e;
    }
    const writtenHash=await hashFile(safeTarget);
    if(writtenHash!==digest) throw Error("SHA-256 local différent après écriture pour "+item.bucket+"/"+item.key);
    await appendFile(manifestPath,JSON.stringify({bucket:item.bucket,key:item.key,bytes,sha256:digest,updated_at:item.updatedAt,status,metadata:item.metadata,verified_at:new Date().toISOString()})+"\n",{mode:0o600});
    return {bytes,status};
  } catch(e) { await rm(tmp,{force:true}).catch(()=>{}); throw e; }
}

async function main() {
  if(argv.includes("--help")) {
    console.log("Usage: node scripts/storage-migration/migrate-storage.mjs [--project=production|pp-secours] [--copy|--verify-local] [--bucket=NAME] [--max-new=N]\nSans option : inventaire uniquement. --copy : copie + SHA-256 avec reprise vérifiée. --verify-local : compare chaque objet source au fichier privé et au manifeste sans télécharger. --max-new limite les nouveaux transferts. pp-secours utilise une configuration et un namespace séparés. Aucune suppression Supabase.");
    return;
  }
  if(!project) fail("--project doit être production ou pp-secours.");
  if(copyMode && verifyMode) fail("Choisir --copy ou --verify-local, pas les deux.");
  if(verifyMode && maxNewArg !== undefined) fail("--max-new ne s’utilise pas avec --verify-local.");
  if(bucketArg && !project.buckets.includes(bucketArg)) fail("Bucket inconnu pour "+projectArg+": "+bucketArg);
  if(maxNewArg !== undefined && (!Number.isSafeInteger(maxNew) || maxNew < 1)) fail("--max-new doit être un entier positif.");
  const {url,key}=await config();
  const host = new URL(url).host.toLowerCase();
  if(host !== project.host) fail("La configuration "+configPath+" ne correspond pas au projet "+projectArg+" attendu ("+project.host+"). Aucun transfert lancé.");
  const buckets=bucketArg?[bucketArg]:project.buckets;
  await ensurePrivateDirectory(root);
  await Promise.all(["objects","staging","quarantine","manifests","logs"].map(d=>ensurePrivateDirectory(join(root,d))));
  const fs=await statfs(root), free=Number(fs.bavail)*Number(fs.bsize);
  log("Projet "+projectArg+" ("+project.id+"); mode "+(copyMode?"COPIE AVEC SHA-256":"INVENTAIRE SEUL")+"; destination "+objectRoot+"; libre "+free+" octets");
  if(copyMode && free<MIN_FREE) fail("Espace libre inférieur à la réserve de sécurité de 2 Gio.");
  const stamp=new Date().toISOString().replace(/[:.]/g,"-");
  const manifestPath=join(root,"manifests",manifestPrefix+stamp+".jsonl");
  const handle=copyMode?await open(manifestPath,"a",0o600):null;
  const resumeIndex=(copyMode || verifyMode)?await loadResumeIndex():new Map();
  let total=0,totalBytes=0,copied=0,identical=0,resumed=0,errors=0,newObjects=0,missing=0,mismatches=0;
  try {
    bucketLoop: for(const bucket of buckets) {
      log("Début bucket "+bucket); let count=0,size=0;
      for await(const item of walk(url,key,bucket)) {
        if(copyMode && maxNew && newObjects>=maxNew) break bucketLoop;
        count++; total++;
        const n=Number(item.metadata.size)||0; size+=n; totalBytes+=n;
        if(verifyMode) {
          const prior=resumeIndex.get(bucket+"/"+item.key);
          const target=join(objectRoot,bucket,...safeParts(item.key));
          if(!prior || (prior.updated_at||null)!==(item.updatedAt||null) || !/^[a-f0-9]{64}$/.test(prior.sha256||"")) {
            missing++;
          } else {
            try {
              const guarded=await assertNoSymlink(target);
              const info=await lstat(guarded.target);
              if(info.isSymbolicLink() || !info.isFile() || (info.mode & 0o077)!==0 || info.size!==Number(prior.bytes) ||
                 (item.metadata.size != null && Number.isFinite(Number(item.metadata.size)) && Number(item.metadata.size)!==info.size) ||
                 await hashFile(guarded.target)!==prior.sha256) mismatches++;
              else resumed++;
            } catch { missing++; }
          }
          if(total%100===0) log("Vérification "+total+" objets; conformes "+resumed+"; absents/non à jour "+missing+"; incohérents "+mismatches);
          continue;
        }
        if(!copyMode) continue;
        try {
          const prior=resumeIndex.get(bucket+"/"+item.key);
          if(await resumeOne(item,prior,manifestPath)) { resumed++; identical++; }
          else {
            newObjects++;
            const result=await copyOne(url,key,item,manifestPath);
            if(result.status==="already-identical") identical++; else copied++;
          }
          if(total%25===0) log("Progression "+total+" objets; copiés "+copied+"; identiques "+identical+"; repris/vérifiés "+resumed+"; erreurs "+errors);
        } catch(e) {
          errors++;
          await appendFile(manifestPath,JSON.stringify({bucket:item.bucket,key:item.key,status:"error",error:String(e),at:new Date().toISOString()})+"\n",{mode:0o600});
          log("ECHEC "+bucket+"/"+item.key+": "+String(e));
        }
      }
      log("Bucket "+bucket+": "+count+" objets, "+size+" octets");
    }
  } finally { await handle?.close(); }
  log("TOTAL "+total+" objets, "+totalBytes+" octets; copiés "+copied+"; déjà identiques "+identical+"; repris/vérifiés "+resumed+"; erreurs "+errors);
  if(copyMode) log("Manifeste "+manifestPath);
  else if(verifyMode) log("VERIFICATION LOCALE : conformes "+resumed+"; absents/non à jour "+missing+"; incohérents "+mismatches);
  else log("Inventaire terminé, aucune copie réalisée. Ajouter --copy pour lancer la copie.");
  if(errors || missing || mismatches) process.exitCode=2;
}
main().catch(e=>fail(e?.stack||String(e)));
