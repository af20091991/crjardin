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
