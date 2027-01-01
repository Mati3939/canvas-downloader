-- Etapa 3: clases que se pueden escuchar, buscar y resumir, y conexion con
-- Claude (servidor MCP) sin API key.
--
-- 1. Transcripcion por tramos (con tiempo y quien habla), momentos de cada
--    clase (con la cita textual que los respalda) y borrado del audio viejo.
-- 2. Guias de estudio que Claude guarda desde el conector.
-- 3. Busqueda en clases, anuncios, tareas, material y guias.
-- 4. Candados para los tokens OAuth: una app conectada (Claude) lee y guarda
--    guias, pero no puede tocar nada mas.

-- ---------------------------------------------------------------- apps conectadas

/**
 * true si la peticion viene de una app conectada por OAuth (el token trae
 * `client_id`) y no de la propia Better Canvas. Los permisos de OAuth no
 * limitan la base por si solos: eso lo hacen las policies de mas abajo.
 */
create or replace function public.es_app_conectada()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'client_id', '') <> '';
$$;

-- ---------------------------------------------------------------- tareas

-- Lo ya entregado en Canvas deja de aparecer como pendiente y no se avisa.
alter table public.assignments
  add column if not exists entregada boolean not null default false;

-- ---------------------------------------------------------------- recordings

alter table public.recordings
  -- null: todavia no toca; 'pendiente': transcrita, falta el resumen.
  add column if not exists analisis_estado text
    check (analisis_estado in ('pendiente', 'procesando', 'listo', 'error')),
  add column if not exists analisis_intentos integer not null default 0,
  add column if not exists analisis_desde timestamptz,
  -- true solo al crear la columna: el audio que ya existia se queda (al grabarlo
  -- nadie aviso que se borraria). Las clases nuevas parten en false, abajo.
  add column if not exists conservar_audio boolean not null default true,
  add column if not exists audio_borrado_at timestamptz;

alter table public.recordings alter column conservar_audio set default false;

/** El usuario decide si el audio de una clase se guarda mas alla del plazo.
 * Es una funcion porque una clase ya transcrita no se puede editar directo. */
create or replace function public.conservar_audio(p_id uuid, p_conservar boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or public.es_app_conectada() then
    raise exception 'sin permiso' using errcode = '42501';
  end if;
  update public.recordings set conservar_audio = p_conservar
  where id = p_id and user_id = auth.uid();
end;
$$;

revoke all on function public.conservar_audio(uuid, boolean) from public, anon;
grant execute on function public.conservar_audio(uuid, boolean) to authenticated;

alter table public.recording_parts
  -- Tramos de esta parte, con segundos contados desde su inicio.
  add column if not exists segments jsonb;

-- ---------------------------------------------------------------- transcript_segments

/** Quita tildes y pasa a minusculas (la ene se conserva), para que buscar
 * "integracion" encuentre "integración". Inmutable: se usa en un indice. */
create or replace function public.sin_tildes(p_texto text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select translate(lower(coalesce(p_texto, '')), 'áàäâéèëêíìïîóòöôúùüû', 'aaaaeeeeiiiioooouuuu');
$$;

create table if not exists public.transcript_segments (
  recording_id uuid not null references public.recordings(id) on delete cascade,
  n integer not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  inicio_s numeric not null,
  hablante text,
  texto text not null,
  busqueda tsvector generated always as (
    to_tsvector('pg_catalog.spanish'::regconfig, public.sin_tildes(texto))
  ) stored,
  primary key (recording_id, n)
);

create index if not exists transcript_segments_busqueda_idx
  on public.transcript_segments using gin (busqueda);
create index if not exists transcript_segments_user_idx
  on public.transcript_segments (user_id);

alter table public.transcript_segments enable row level security;

create policy transcript_segments_select_own on public.transcript_segments
  for select using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- class_moments

-- Temas, avisos con fecha y cosas que se marcaron como importantes. Cada
-- uno guarda la cita textual: la edge function descarta los que no aparecen
-- de verdad en la transcripcion.
create table if not exists public.class_moments (
  recording_id uuid not null references public.recordings(id) on delete cascade,
  n integer not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id bigint,
  tipo text not null check (tipo in ('tema', 'importante', 'fecha')),
  titulo text not null,
  cita text not null,
  inicio_s numeric not null,
  fecha date,
  primary key (recording_id, n)
);

create index if not exists class_moments_user_fecha_idx
  on public.class_moments (user_id, fecha) where fecha is not null;

alter table public.class_moments enable row level security;

create policy class_moments_select_own on public.class_moments
  for select using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- guides

create table if not exists public.guides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id bigint,
  title text not null check (char_length(title) between 1 and 200),
  content_md text not null check (char_length(content_md) between 1 and 200000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists guides_user_updated_idx
  on public.guides (user_id, updated_at desc);

alter table public.guides enable row level security;

create policy guides_select_own on public.guides
  for select using (user_id = (select auth.uid()));
create policy guides_insert_own on public.guides
  for insert with check (user_id = (select auth.uid()));
create policy guides_update_own on public.guides
  for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy guides_delete_own on public.guides
  for delete using (user_id = (select auth.uid()));

-- El perfil del ramo (como se ensena y como se pregunta) lo escribe Claude
-- o el propio usuario.
create policy course_profiles_insert_own on public.course_profiles
  for insert with check (user_id = (select auth.uid()));
create policy course_profiles_update_own on public.course_profiles
  for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy course_profiles_delete_own on public.course_profiles
  for delete using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- candados para apps conectadas

-- Restrictivas: se suman a las policies de cada tabla y no dan permisos
-- nuevos. Una app conectada no ve la configuracion, los dispositivos ni las
-- corridas, y en el resto de las tablas solo puede leer.
do $$
declare
  t text;
begin
  foreach t in array array[
    'sync_config', 'sync_secrets', 'worker_runs', 'push_suscripciones',
    'avisos_preferencias', 'avisos_enviados', 'push_vapid', 'recording_parts'
  ] loop
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated
         using (not (select public.es_app_conectada()))
         with check (not (select public.es_app_conectada()))',
      t || '_sin_apps', t);
  end loop;

  foreach t in array array[
    'courses', 'announcements', 'assignments', 'modules', 'module_items', 'files',
    'calendar_events', 'recordings', 'transcript_segments', 'class_moments'
  ] loop
    execute format(
      'create policy %I on public.%I as restrictive for insert to authenticated
         with check (not (select public.es_app_conectada()))', t || '_apps_no_insertan', t);
    execute format(
      'create policy %I on public.%I as restrictive for update to authenticated
         using (not (select public.es_app_conectada()))', t || '_apps_no_editan', t);
    execute format(
      'create policy %I on public.%I as restrictive for delete to authenticated
         using (not (select public.es_app_conectada()))', t || '_apps_no_borran', t);
  end loop;

  -- Guias y perfiles: pueden guardar y corregir, no borrar.
  foreach t in array array['guides', 'course_profiles'] loop
    execute format(
      'create policy %I on public.%I as restrictive for delete to authenticated
         using (not (select public.es_app_conectada()))', t || '_apps_no_borran', t);
  end loop;
end;
$$;

-- El audio de las clases no se entrega a apps conectadas.
create policy grabaciones_sin_apps on storage.objects
  as restrictive for all to authenticated
  using (bucket_id <> 'grabaciones' or not (select public.es_app_conectada()))
  with check (bucket_id <> 'grabaciones' or not (select public.es_app_conectada()));

-- `guardar_config_sync` corre como definer (se salta las policies): el
-- candado va en un trigger sobre las tablas que escribe.
create or replace function public.rechazar_app_conectada()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.es_app_conectada() then
    raise exception 'una app conectada no puede cambiar esta configuracion'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger sync_config_sin_apps before insert or update on public.sync_config
  for each row execute function public.rechazar_app_conectada();
create trigger sync_secrets_sin_apps before insert or update on public.sync_secrets
  for each row execute function public.rechazar_app_conectada();

-- ---------------------------------------------------------------- buscar

/** Texto plano de un HTML de Canvas, solo para buscar en el. */
create or replace function public.texto_plano(p_html text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select regexp_replace(
    replace(replace(regexp_replace(coalesce(p_html, ''), '<[^>]*>', ' ', 'g'), '&nbsp;', ' '), '&amp;', '&'),
    '\s+', ' ', 'g');
$$;

/** Un trozo de `p_texto` alrededor de la primera palabra encontrada. Como
 * `sin_tildes` no cambia el largo, las posiciones calzan con el original. */
create or replace function public.extracto_de(p_texto text, p_palabras text[])
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  plano text := public.sin_tildes(p_texto);
  w text;
  pos integer;
  primera integer := 0;
  desde integer;
begin
  foreach w in array coalesce(p_palabras, '{}') loop
    if length(w) < 3 then continue; end if;
    -- Se busca por el comienzo de la palabra, para calzar plurales y verbos.
    pos := strpos(plano, left(w, greatest(4, length(w) - 2)));
    if pos > 0 and (primera = 0 or pos < primera) then primera := pos; end if;
  end loop;
  desde := greatest(1, primera - 70);
  -- Empieza en un limite de palabra.
  if desde > 1 then
    desde := desde + strpos(substr(p_texto, desde, 30), ' ');
  end if;
  return case when desde > 1 then '…' else '' end
    || trim(substr(p_texto, desde, 220))
    || case when length(p_texto) > desde + 220 then '…' else '' end;
end;
$$;

/**
 * Busca en todo lo del usuario que llama (RLS decide que filas ve) y
 * devuelve lo mas parecido primero. Cada palabra se busca por su raiz y por
 * su comienzo ("deriv" encuentra "derivadas"), sin tildes.
 */
create or replace function public.buscar(
  p_texto text,
  p_limite integer default 30,
  p_curso bigint default null
)
returns table (
  tipo text,
  id text,
  course_id bigint,
  titulo text,
  extracto text,
  fecha timestamptz,
  inicio_s numeric,
  enlace text,
  puntaje real
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  palabras text[];
  q tsquery;
begin
  palabras := regexp_split_to_array(
    trim(regexp_replace(public.sin_tildes(left(p_texto, 200)), '[^a-z0-9ñ]+', ' ', 'g')), ' +');

  -- Las palabras vacias ("de", "la") no cuentan.
  select string_agg(
    '(' || plainto_tsquery('pg_catalog.spanish', w)::text || ' | ' || quote_literal(w) || ':*)', ' & '
  )::tsquery
  into q
  from unnest(palabras) w
  where w <> '' and numnode(plainto_tsquery('pg_catalog.spanish', w)) > 0;
  if q is null then return; end if;

  return query
  with todo as (
    select 'clase'::text as t_tipo, s.recording_id::text as t_id, r.course_id as t_curso,
           r.title as t_titulo, s.texto as t_cuerpo, r.started_at as t_fecha,
           s.inicio_s as t_inicio, null::text as t_enlace, s.busqueda as v
    from public.transcript_segments s
    join public.recordings r on r.id = s.recording_id
    where s.busqueda @@ q
    union all
    select 'anuncio', a.canvas_id::text, a.course_id, a.title, public.texto_plano(a.message_html),
           a.posted_at, null, null,
           to_tsvector('pg_catalog.spanish',
             public.sin_tildes(a.title || ' ' || public.texto_plano(a.message_html)))
    from public.announcements a
    union all
    select 'tarea', x.canvas_id::text, x.course_id, x.name, public.texto_plano(x.description_html),
           x.canvas_due_at, null, null,
           to_tsvector('pg_catalog.spanish',
             public.sin_tildes(x.name || ' ' || public.texto_plano(x.description_html)))
    from public.assignments x
    union all
    select 'archivo', f.canvas_id::text, f.course_id, f.name, f.source_label,
           f.modified_at, null, coalesce(f.drive_url, f.canvas_url),
           to_tsvector('pg_catalog.spanish',
             public.sin_tildes(regexp_replace(f.name || ' ' || f.source_label, '[._-]+', ' ', 'g')))
    from public.files f
    union all
    select 'guia', g.id::text, g.course_id, g.title, g.content_md, g.updated_at, null, null,
           to_tsvector('pg_catalog.spanish', public.sin_tildes(g.title || ' ' || g.content_md))
    from public.guides g
  )
  select t.t_tipo, t.t_id, t.t_curso, t.t_titulo, public.extracto_de(t.t_cuerpo, palabras),
         t.t_fecha, t.t_inicio, t.t_enlace,
         (ts_rank(t.v, q) + case
           when to_tsvector('pg_catalog.spanish', public.sin_tildes(t.t_titulo)) @@ q then 0.5 else 0
         end)::real
  from todo t
  where t.v @@ q and (p_curso is null or t.t_curso = p_curso)
  order by 9 desc, t.t_fecha desc nulls last
  limit least(greatest(coalesce(p_limite, 30), 1), 100);
end;
$$;

revoke all on function public.buscar(text, integer, bigint) from public, anon;
grant execute on function public.buscar(text, integer, bigint) to authenticated;

-- ---------------------------------------------------------------- resumen de la clase

/**
 * Toma una clase transcrita que espera su resumen (o uno que quedo colgado)
 * y la marca como 'procesando'. Solo para la service key.
 */
create or replace function public.tomar_analisis_pendiente(
  p_user_id uuid default null,
  p_max_intentos integer default 3
)
returns setof public.recordings
language sql
security definer
set search_path = ''
as $$
  update public.recordings r set
    analisis_estado = 'procesando',
    analisis_desde = now(),
    analisis_intentos = r.analisis_intentos + 1
  where r.id = (
    select q.id
    from public.recordings q
    where (p_user_id is null or q.user_id = p_user_id)
      and q.status = 'transcrita'
      and q.analisis_intentos < p_max_intentos
      and (
        q.analisis_estado = 'pendiente'
        -- Un error espera 10 minutos (suele ser la cuota gratis por minuto).
        or (q.analisis_estado = 'error' and q.analisis_desde < now() - interval '10 minutes')
        or (q.analisis_estado = 'procesando' and q.analisis_desde < now() - interval '6 minutes')
      )
    order by q.started_at
    limit 1
    for update skip locked
  )
  returning r.*;
$$;

revoke all on function public.tomar_analisis_pendiente(uuid, integer) from public, anon, authenticated;
grant execute on function public.tomar_analisis_pendiente(uuid, integer) to service_role;

-- ---------------------------------------------------------------- tarea programada

-- Igual que en la 0004, mas las clases que esperan su resumen y el audio que
-- ya cumplio su plazo (el plan gratis de Supabase guarda 1 GB).
select cron.schedule('transcribir', '*/2 * * * *', $$
  select public.invocar_funcion('transcribir')
  where exists (
    select 1 from public.recording_parts
    where status in ('pendiente', 'procesando', 'error') and attempts < 3
  ) or exists (
    select 1 from public.recordings where status = 'subida'
  ) or exists (
    select 1 from public.recordings
    where status = 'transcrita' and analisis_intentos < 3
      and (analisis_estado = 'pendiente'
        or (analisis_estado in ('error', 'procesando') and analisis_desde < now() - interval '10 minutes'))
  ) or exists (
    select 1 from public.recordings
    where status = 'transcrita' and audio_borrado_at is null and not conservar_audio
      and ended_at < now() - interval '21 days'
  )
$$);
