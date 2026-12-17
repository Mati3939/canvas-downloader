-- Etapa 2: el trabajador pasa a la nube y la app graba clases.
--
-- 1. Configuracion de sincronizacion por usuario. El token de Canvas y la
--    direccion secreta del calendario se guardan en `sync_secrets`, una
--    tabla sin ninguna policy: el navegador puede escribirlos (a traves de
--    `guardar_config_sync`, security definer) pero nunca leerlos de vuelta.
--    Solo las edge functions, con la service key, los leen.
-- 2. Grabaciones de clases, divididas en partes de ~10 minutos que se
--    transcriben por separado con Gemini.
-- 3. Tablas para las etapas siguientes (resumen por clase, perfil del profe).

-- ---------------------------------------------------------------- courses

-- La sincronizacion en la nube descubre sola los ramos activos de Canvas.
-- `visible` permite esconder desde Ajustes los que no interesan.
alter table public.courses
  add column if not exists visible boolean not null default true,
  add column if not exists activo boolean not null default true;

create policy courses_update_visible_own
  on public.courses
  for update
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke update on public.courses from authenticated;
grant update (visible) on public.courses to authenticated;

-- ---------------------------------------------------------------- sync_config

create table if not exists public.sync_config (
  user_id uuid primary key references auth.users(id) on delete cascade,
  canvas_url text,
  canvas_configurado boolean not null default false,
  canvas_token_expira date,
  calendario_configurado boolean not null default false,
  horario_marca text not null default '[Horario',
  -- 'ok' | 'token_invalido' | 'error' | null (todavia no corre)
  canvas_estado text,
  calendario_estado text,
  ultimo_error text,
  updated_at timestamptz not null default now()
);

alter table public.sync_config enable row level security;

create policy sync_config_select_own
  on public.sync_config
  for select
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- sync_secrets

create table if not exists public.sync_secrets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  canvas_token text,
  calendario_ics_url text,
  updated_at timestamptz not null default now()
);

-- RLS sin policies: ni anon ni authenticated pueden leer ni escribir.
alter table public.sync_secrets enable row level security;
revoke all on public.sync_secrets from anon, authenticated;

/**
 * Guarda la configuracion de sincronizacion del usuario que llama. Un
 * parametro null deja el valor anterior; un texto vacio lo borra.
 */
create or replace function public.guardar_config_sync(
  p_canvas_url text default null,
  p_canvas_token text default null,
  p_canvas_token_expira date default null,
  p_calendario_ics_url text default null,
  p_horario_marca text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'sin sesion';
  end if;
  if p_canvas_url is not null and p_canvas_url <> ''
     and p_canvas_url !~ '^https://[a-z0-9.-]+(/)?$' then
    raise exception 'la URL de Canvas debe ser https://tu-institucion.instructure.com';
  end if;
  if p_calendario_ics_url is not null and p_calendario_ics_url <> ''
     and p_calendario_ics_url !~ '^https://calendar\.google\.com/calendar/ical/.+\.ics$' then
    raise exception 'la direccion del calendario debe ser la direccion secreta en formato iCal de Google Calendar';
  end if;

  insert into public.sync_secrets (user_id) values (uid)
  on conflict (user_id) do nothing;
  insert into public.sync_config (user_id) values (uid)
  on conflict (user_id) do nothing;

  update public.sync_secrets s set
    canvas_token = case
      when p_canvas_token is null then s.canvas_token
      else nullif(trim(p_canvas_token), '') end,
    calendario_ics_url = case
      when p_calendario_ics_url is null then s.calendario_ics_url
      else nullif(trim(p_calendario_ics_url), '') end,
    updated_at = now()
  where s.user_id = uid;

  update public.sync_config c set
    canvas_url = case
      when p_canvas_url is null then c.canvas_url
      else nullif(rtrim(trim(p_canvas_url), '/'), '') end,
    canvas_token_expira = case
      when p_canvas_token is null then c.canvas_token_expira
      else p_canvas_token_expira end,
    horario_marca = coalesce(nullif(trim(p_horario_marca), ''), c.horario_marca),
    -- Un token nuevo merece una nueva oportunidad.
    canvas_estado = case when p_canvas_token is null then c.canvas_estado else null end,
    calendario_estado = case when p_calendario_ics_url is null then c.calendario_estado else null end,
    updated_at = now()
  where c.user_id = uid;

  update public.sync_config c set
    canvas_configurado = (s.canvas_token is not null and c.canvas_url is not null),
    calendario_configurado = (s.calendario_ics_url is not null)
  from public.sync_secrets s
  where c.user_id = uid and s.user_id = uid;
end;
$$;

revoke all on function public.guardar_config_sync(text, text, date, text, text) from public, anon;
grant execute on function public.guardar_config_sync(text, text, date, text, text) to authenticated;

-- ---------------------------------------------------------------- recordings

create table if not exists public.recordings (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id bigint,
  calendar_google_id text,
  title text not null,
  started_at timestamptz not null,
  ended_at timestamptz,
  -- 'grabando' -> 'subida' (todas las partes arriba) -> 'transcrita'
  -- 'error' si alguna parte agoto sus reintentos.
  status text not null default 'grabando'
    check (status in ('grabando', 'subida', 'transcrita', 'error')),
  transcript text,
  -- Etapas siguientes: resumen de la clase en Markdown.
  summary_md text,
  created_at timestamptz not null default now()
);

create index if not exists recordings_user_started_idx
  on public.recordings (user_id, started_at desc);

alter table public.recordings enable row level security;

create policy recordings_select_own
  on public.recordings for select
  using (user_id = (select auth.uid()));
create policy recordings_insert_own
  on public.recordings for insert
  with check (user_id = (select auth.uid()) and status = 'grabando');
create policy recordings_update_own
  on public.recordings for update
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and status in ('grabando', 'subida'));
create policy recordings_delete_own
  on public.recordings for delete
  using (user_id = (select auth.uid()));

revoke update on public.recordings from authenticated;
grant update (title, course_id, ended_at, status) on public.recordings to authenticated;

-- ---------------------------------------------------------------- recording_parts

create table if not exists public.recording_parts (
  recording_id uuid not null references public.recordings(id) on delete cascade,
  idx integer not null check (idx >= 0),
  user_id uuid not null references auth.users(id) on delete cascade,
  storage_path text not null,
  mime_type text not null,
  size_bytes bigint not null,
  duration_s numeric not null,
  status text not null default 'pendiente'
    check (status in ('pendiente', 'procesando', 'transcrita', 'error')),
  attempts integer not null default 0,
  claimed_at timestamptz,
  transcript text,
  finish_reason text,
  last_error text,
  created_at timestamptz not null default now(),
  primary key (recording_id, idx)
);

alter table public.recording_parts enable row level security;

create policy recording_parts_select_own
  on public.recording_parts for select
  using (user_id = (select auth.uid()));
create policy recording_parts_insert_own
  on public.recording_parts for insert
  with check (
    user_id = (select auth.uid())
    and status = 'pendiente'
    and storage_path like (select auth.uid())::text || '/%'
    and exists (
      select 1 from public.recordings r
      where r.id = recording_id and r.user_id = (select auth.uid())
    )
  );

/**
 * Toma la proxima parte por transcribir (o una que quedo colgada o fallo
 * con reintentos disponibles) y la marca como 'procesando'. Solo para la
 * service key: lo llama la edge function `transcribir`.
 */
create or replace function public.tomar_parte_pendiente(
  p_user_id uuid default null,
  p_max_intentos integer default 3
)
returns setof public.recording_parts
language sql
security definer
set search_path = ''
as $$
  update public.recording_parts p set
    status = 'procesando',
    claimed_at = now(),
    attempts = p.attempts + 1
  where (p.recording_id, p.idx) = (
    select q.recording_id, q.idx
    from public.recording_parts q
    where (p_user_id is null or q.user_id = p_user_id)
      and q.attempts < p_max_intentos
      and (
        q.status = 'pendiente'
        or q.status = 'error'
        or (q.status = 'procesando' and q.claimed_at < now() - interval '6 minutes')
      )
    order by q.created_at
    limit 1
    for update skip locked
  )
  returning p.*;
$$;

revoke all on function public.tomar_parte_pendiente(uuid, integer) from public, anon, authenticated;
grant execute on function public.tomar_parte_pendiente(uuid, integer) to service_role;

-- ---------------------------------------------------------------- etapas siguientes

-- Lo que se va aprendiendo de cada profe/ramo a partir de los resumenes:
-- que enfatiza, como pregunta, lo que no sale en el material oficial.
create table if not exists public.course_profiles (
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id bigint not null,
  profile_md text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, course_id)
);

alter table public.course_profiles enable row level security;

create policy course_profiles_select_own
  on public.course_profiles for select
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- storage

insert into storage.buckets (id, name, public, file_size_limit)
values ('grabaciones', 'grabaciones', false, 52428800)
on conflict (id) do nothing;

-- Cada usuario solo ve y sube a su carpeta `<user_id>/...`.
create policy grabaciones_insert_own
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'grabaciones'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
create policy grabaciones_select_own
  on storage.objects for select to authenticated
  using (
    bucket_id = 'grabaciones'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
create policy grabaciones_delete_own
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'grabaciones'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
