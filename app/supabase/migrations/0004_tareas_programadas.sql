-- Tareas programadas que reemplazan al Programador de tareas de Windows.
--
-- Antes de aplicar esta migracion hay que guardar dos secretos en Vault
-- (SQL Editor del dashboard):
--   select vault.create_secret('https://<ref>.supabase.co', 'project_url');
--   select vault.create_secret(encode(gen_random_bytes(32), 'hex'), 'cron_secret');
-- Las edge functions comparan el header x-cron-secret con ese secreto
-- usando `es_secreto_cron`, asi no hay que copiarlo a otro lado.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create or replace function public.invocar_funcion(nombre text)
returns bigint
language sql
security definer
set search_path = ''
as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
           || '/functions/v1/' || nombre,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
$$;

revoke all on function public.invocar_funcion(text) from public, anon, authenticated, service_role;

/** true si `p_secreto` es el secreto del cron guardado en Vault. Solo para
 * la service key de las edge functions. */
create or replace function public.es_secreto_cron(p_secreto text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select decrypted_secret = p_secreto from vault.decrypted_secrets where name = 'cron_secret' limit 1),
    false
  );
$$;

revoke all on function public.es_secreto_cron(text) from public, anon, authenticated;
grant execute on function public.es_secreto_cron(text) to service_role;

-- Canvas y calendario: cada hora, a los 5 minutos.
select cron.schedule('sincronizar', '5 * * * *', $$ select public.invocar_funcion('sincronizar') $$);

-- Partes de grabaciones que hayan quedado pendientes: cada 2 minutos.
-- Solo se llama a la funcion si hay algo por hacer.
select cron.schedule('transcribir', '*/2 * * * *', $$
  select public.invocar_funcion('transcribir')
  where exists (
    select 1 from public.recording_parts
    where status in ('pendiente', 'procesando', 'error') and attempts < 3
  ) or exists (
    select 1 from public.recordings where status = 'subida'
  )
$$);
