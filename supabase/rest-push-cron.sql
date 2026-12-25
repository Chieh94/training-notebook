-- 最後才執行。Vault 必須已設 rest_push_cron_secret，且 rest-push 已部署。
begin;
create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.dispatch_due_rest_push()
returns void language plpgsql security definer set search_path = '' as $$
declare
  jobs jsonb;
  shared_secret text;
begin
  -- 同一查詢先排除中斷逾一分鐘的舊休息；其餘到期排程整批分派。
  -- Edge 冷啟動超過一次檢查間隔時，等待 30 秒才重新分派尚未領取的工作。
  with expired as (
    delete from public.rest_push_schedules where deadline < now() - interval '1 minute'
  ), due as (
    update public.rest_push_schedules set retry_after = now() + interval '30 seconds'
      where deadline <= now() and retry_after <= now()
        and deadline >= now() - interval '1 minute'
      returning user_id, device_id, version, deadline
  )
  select jsonb_agg(to_jsonb(due)) into jobs from due;
  if jobs is null then return; end if;
  select decrypted_secret into shared_secret from vault.decrypted_secrets
    where name = 'rest_push_cron_secret';
  if length(coalesce(shared_secret, '')) < 32 then raise exception 'Set rest_push_cron_secret in Vault'; end if;
  perform net.http_post(
    url := 'https://qdpiguoxuchtuzbdcohz.supabase.co/functions/v1/rest-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Rest-Cron-Secret', shared_secret),
    body := jsonb_build_object('jobs', jobs), timeout_milliseconds := 25000
  );
end; $$;
revoke all on function public.dispatch_due_rest_push() from public, anon, authenticated, service_role;

-- 同一 SQL Editor 帳號重貼時，pg_cron 依相同名稱更新既有工作。
select cron.schedule('rest-push-due', '5 seconds', 'select public.dispatch_due_rest_push()');

-- pg_cron 不會自動清執行紀錄；每天台灣時間 03:00 清掉 3 天前的紀錄。
select cron.schedule('purge-cron-history', '0 19 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '3 days'$$);
commit;
