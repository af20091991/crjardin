-- Pilot Pro Storage migration — read-only reference inventory.
-- Run on the production project before/after copying. No writes.

select 'intervention_photos.storage_path' as reference,
       count(*) as rows_with_path, count(distinct storage_path) as distinct_paths
from public.intervention_photos where storage_path is not null
union all
select 'client_premium_documents.storage_path',count(*),count(distinct storage_path)
from public.client_premium_documents where storage_path is not null
union all
select 'interventions.pdf_storage_path',count(*),count(distinct pdf_storage_path)
from public.interventions where pdf_storage_path is not null
union all
select 'interventions.sent_pdf_storage_path',count(*),count(distinct sent_pdf_storage_path)
from public.interventions where sent_pdf_storage_path is not null
union all
select 'intervention_report_history.pdf_storage_path',count(*),count(distinct pdf_storage_path)
from public.intervention_report_history where pdf_storage_path is not null
union all
select 'ap_order_sends.pdf_path',count(*),count(distinct pdf_path)
from public.ap_order_sends where pdf_path is not null
union all
select 'clients.ceev_planning_path',count(*),count(distinct ceev_planning_path)
from public.clients where ceev_planning_path is not null
union all
select 'subcontractor_mission_photos.storage_path',count(*),count(distinct storage_path)
from public.subcontractor_mission_photos where storage_path is not null
union all
select 'client_messages.attachment_path',count(*),count(distinct attachment_path)
from public.client_messages where attachment_path is not null
union all
select 'client_message_attachments.storage_path',count(*),count(distinct storage_path)
from public.client_message_attachments where storage_path is not null
union all
select 'worksite_sheets.photos JSON',count(*),
       sum(jsonb_array_length(case when jsonb_typeof(photos)='array' then photos else '[]'::jsonb end))
from public.worksite_sheets where photos is not null
union all
select 'pp_backup_runs.file_path',count(*),count(distinct file_path)
from public.pp_backup_runs where file_path is not null
union all
select 'pp_full_backup_runs.folder',count(*),count(distinct folder)
from public.pp_full_backup_runs where folder is not null
order by 1;

-- Verify the JSON photo paths stored in worksite_sheets against the bucket.
with paths as (
  select distinct value as path
  from public.worksite_sheets ws
  cross join lateral jsonb_array_elements_text(
    case when jsonb_typeof(ws.photos)='array' then ws.photos else '[]'::jsonb end
  ) e(value)
)
select count(*) as distinct_paths,
       count(*) filter (
         where exists (
           select 1 from storage.objects o
           where o.bucket_id='chantier-photos' and o.name=paths.path
         )
       ) as matching_storage_objects
from paths;

-- Backup run health. Do not purge pp-backups based only on this report.
select status,count(*) as runs,min(created_at) as first_run,max(created_at) as last_run
from public.pp_full_backup_runs
group by status order by status;

-- client-plannings: the 12 current client references must be checked in this bucket.
select count(*) as reference_rows,
       count(distinct c.ceev_planning_path) as distinct_paths,
       count(distinct c.ceev_planning_path) filter (
         where exists (
           select 1 from storage.objects o
           where o.bucket_id='client-plannings' and o.name=c.ceev_planning_path
         )
       ) as matching_objects,
       count(distinct c.ceev_planning_path) filter (
         where not exists (
           select 1 from storage.objects o
           where o.bucket_id='client-plannings' and o.name=c.ceev_planning_path
         )
       ) as unmatched_paths
from public.clients c
where c.ceev_planning_path is not null;

-- Diagnostic détaillé des références cassées (ne rien supprimer automatiquement).
select 'intervention_photos' as source, p.id::text as row_id, p.storage_path as path
from public.intervention_photos p
where p.storage_path is not null
  and not exists (
    select 1 from storage.objects o
    where o.bucket_id='chantier-photos' and o.name=p.storage_path
  )
union all
select 'client-plannings', c.id::text, c.ceev_planning_path
from public.clients c
where c.ceev_planning_path is not null
  and not exists (
    select 1 from storage.objects o
    where o.bucket_id='client-plannings' and o.name=c.ceev_planning_path
  )
order by 1,2;

-- Sauvegardes : rapprochement indicatif des chemins référencés avec pp-backups.
select 'pp_backup_runs.file_path' as source,
       count(*) as reference_rows,
       count(distinct b.file_path) as distinct_paths,
       count(distinct b.file_path) filter (
         where exists (
           select 1 from storage.objects o
           where o.bucket_id='pp-backups' and o.name=b.file_path
         )
       ) as matching_objects
from public.pp_backup_runs b
where b.file_path is not null;

-- Les sauvegardes complètes sont des dossiers (préfixes), pas un objet unique.
-- Les anciens runs sans objets peuvent refléter la rétention ; ne pas les recréer/supprimer automatiquement.
select count(*) as runs,
       count(*) filter (
         where exists (
           select 1 from storage.objects o
           where o.bucket_id='pp-backups'
             and (o.name=r.folder or o.name like r.folder||'/%')
         )
       ) as folders_with_objects,
       count(*) filter (
         where not exists (
           select 1 from storage.objects o
           where o.bucket_id='pp-backups'
             and (o.name=r.folder or o.name like r.folder||'/%')
         )
       ) as folders_without_objects
from public.pp_full_backup_runs r;
