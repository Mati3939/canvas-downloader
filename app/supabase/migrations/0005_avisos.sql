-- Avisos al celular (Web Push): suscripciones por dispositivo, que avisos
-- quiere cada usuario, registro de lo enviado y la tarea programada.

-- ---------------------------------------------------------------- suscripciones

create table if not exists public.push_suscripciones (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  dispositivo text,
  creada timestamptz not null default now()
);

create index if not exists push_suscripciones_user_idx on public.push_suscripciones (user_id);

alter table public.push_suscripciones enable row level security;

create policy push_suscripciones_select_own on public.push_suscripciones
  for select using (user_id = (select auth.uid()));
create policy push_suscripciones_insert_own on public.push_suscripciones
  for insert with check (user_id = (select auth.uid()));
create policy push_suscripciones_update_own on public.push_suscripciones
  for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy push_suscripciones_delete_own on public.push_suscripciones
  for delete using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- preferencias

create table if not exists public.avisos_preferencias (
  user_id uuid primary key references auth.users(id) on delete cascade,
  clases boolean not null default true,
  anuncios boolean not null default true,
  entregas boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.avisos_preferencias enable row level security;

create policy avisos_preferencias_select_own on public.avisos_preferencias
  for select using (user_id = (select auth.uid()));
create policy avisos_preferencias_insert_own on public.avisos_preferencias
  for insert with check (user_id = (select auth.uid()));
create policy avisos_preferencias_update_own on public.avisos_preferencias
  for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- enviados y claves

-- Lo ya avisado, para no repetir. Solo la service key (sin policies).
create table if not exists public.avisos_enviados (
  user_id uuid not null references auth.users(id) on delete cascade,
  clave text not null,
  enviado_at timestamptz not null default now(),
  primary key (user_id, clave)
);

alter table public.avisos_enviados enable row level security;

-- Par de claves VAPID del servidor de avisos. Lo crea la edge function la
-- primera vez. Solo la service key (sin policies).
create table if not exists public.push_vapid (
  id smallint primary key default 1 check (id = 1),
  publica text not null,
  privada jsonb not null,
  creada timestamptz not null default now()
);

alter table public.push_vapid enable row level security;

-- ---------------------------------------------------------------- tarea programada

-- Cada 5 minutos, solo si alguien activo los avisos.
select cron.schedule('avisos', '*/5 * * * *', $$
  select public.invocar_funcion('avisos')
  where exists (select 1 from public.push_suscripciones)
$$);
