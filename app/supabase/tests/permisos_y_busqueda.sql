-- Pruebas de la migracion 0006: que ve cada quien, que puede tocar una app
-- conectada por OAuth (Claude) y que encuentra la busqueda.
\set ON_ERROR_STOP on
\set QUIET on

create function pg_temp.igual(que text, obtenido anyelement, esperado anyelement) returns void
language plpgsql as $$ begin
  if obtenido is distinct from esperado then
    raise exception 'FALLA %: % (se esperaba %)', que, obtenido, esperado;
  end if;
  raise notice 'ok  %', que;
end $$;

/** Corre `sql` y devuelve cuantas filas toco, o -1 si se rechazo. */
create function pg_temp.intentar(sql text) returns integer
language plpgsql as $$ declare n integer; begin
  execute sql; get diagnostics n = row_count; return n;
exception when insufficient_privilege or raise_exception then return -1;
end $$;

select pg_temp.igual('el audio de las clases que ya existian se conserva',
  (select conservar_audio from public.recordings where title = 'Antigua'), true);

insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');

insert into public.courses (user_id, canvas_id, name, role, canvas_url) values
  ('00000000-0000-0000-0000-00000000000a', 1, 'Cálculo Multivariable', 'student', 'https://x/1'),
  ('00000000-0000-0000-0000-00000000000b', 2, 'Otro ramo', 'student', 'https://x/2');
insert into public.recordings (id, user_id, course_id, title, started_at, status, analisis_estado) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 1, 'Cálculo', '2026-11-03 10:00-03', 'transcrita', 'pendiente'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b', 2, 'Ajena', '2026-11-03 10:00-03', 'transcrita', null);
insert into public.transcript_segments (recording_id, n, user_id, inicio_s, hablante, texto) values
  ('10000000-0000-0000-0000-000000000001', 0, '00000000-0000-0000-0000-00000000000a', 0, 'Profe', 'Hoy vamos a ver la integración por partes y las derivadas parciales.'),
  ('10000000-0000-0000-0000-000000000001', 1, '00000000-0000-0000-0000-00000000000a', 64.5, 'Profe', 'El gradiente apunta hacia donde la función crece más rápido.'),
  ('10000000-0000-0000-0000-000000000002', 0, '00000000-0000-0000-0000-00000000000b', 0, null, 'El gradiente de otra persona.');
insert into public.announcements (user_id, canvas_id, course_id, title, message_html, posted_at, canvas_url) values
  ('00000000-0000-0000-0000-00000000000a', 7, 1, 'Control 2', '<p>Entra <b>gradiente</b>&nbsp;y optimización</p>', now(), 'https://x/a7');
insert into public.assignments (user_id, canvas_id, course_id, name, description_html, canvas_created_at, canvas_url) values
  ('00000000-0000-0000-0000-00000000000a', 8, 1, 'Tarea 3', '<p>Ejercicios</p>', now(), 'https://x/t8');
insert into public.files (user_id, canvas_id, course_id, name, size, modified_at, source, source_label, canvas_url) values
  ('00000000-0000-0000-0000-00000000000a', 9, 1, 'Clase_05-Optimizacion.pdf', 10, now(), 'modulos', 'Unidad 2', 'https://x/f9');
insert into public.sync_config (user_id, canvas_url) values ('00000000-0000-0000-0000-00000000000a', 'https://x');
insert into storage.objects (bucket_id, name) values
  ('grabaciones', '00000000-0000-0000-0000-00000000000a/r/000.m4a');

-- --------------------------------------------- el usuario en su propia app
set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select pg_temp.igual('el usuario ve solo sus clases', (select count(*) from public.recordings), 1::bigint);
select pg_temp.igual('y solo sus tramos', (select count(*) from public.transcript_segments), 2::bigint);
select pg_temp.igual('ve su audio', (select count(*) from storage.objects), 1::bigint);
select pg_temp.igual('puede conservar el audio',
  pg_temp.intentar($$select public.conservar_audio('10000000-0000-0000-0000-000000000001', true)$$), 1);
select pg_temp.igual('y queda guardado', (select conservar_audio from public.recordings), true);
select pg_temp.igual('el de otra persona no cambia',
  pg_temp.intentar($$select public.conservar_audio('10000000-0000-0000-0000-000000000002', true)$$), 1);
select pg_temp.igual('no puede inventar el resumen',
  pg_temp.intentar('update public.recordings set summary_md = ''x'''), -1);
select pg_temp.igual('no puede escribir momentos',
  pg_temp.intentar($$insert into public.class_moments values ('10000000-0000-0000-0000-000000000001', 0, '00000000-0000-0000-0000-00000000000a', 1, 'tema', 'x', 'x', 0, null)$$), -1);
select pg_temp.igual('puede guardar su configuracion',
  pg_temp.intentar($$select public.guardar_config_sync(p_canvas_url => 'https://udd.instructure.com')$$), 1);
select pg_temp.igual('nunca lee los secretos',
  pg_temp.intentar('select * from public.sync_secrets'), -1);
select pg_temp.igual('no toma resumenes pendientes (solo la service key)',
  pg_temp.intentar('select * from public.tomar_analisis_pendiente()'), -1);

-- busqueda
select pg_temp.igual('sin tilde encuentra con tilde',
  (select array_agg(tipo order by tipo) from public.buscar('integracion')), array['clase']);
select pg_temp.igual('gradiente: clase y anuncio, nada ajeno',
  (select array_agg(tipo order by tipo) from public.buscar('gradiente')), array['anuncio', 'clase']);
select pg_temp.igual('trae el minuto', (select inicio_s from public.buscar('gradiente') where tipo = 'clase'), 64.5);
select pg_temp.igual('el extracto conserva las tildes',
  (select extracto like '%función crece%' from public.buscar('funcion crece')), true);
select pg_temp.igual('busca por comienzo de palabra',
  (select count(*) from public.buscar('deriv')), 1::bigint);
select pg_temp.igual('varias palabras tienen que estar todas',
  (select count(*) from public.buscar('gradiente optimización')), 1::bigint);
select pg_temp.igual('palabras dentro de nombres de archivo',
  (select titulo from public.buscar('optimizacion') where tipo = 'archivo'), 'Clase_05-Optimizacion.pdf');
select pg_temp.igual('palabras vacias no rompen', (select count(*) from public.buscar('de la')), 0::bigint);
select pg_temp.igual('simbolos no rompen', (select count(*) from public.buscar(''' & | ! :* ) (')), 0::bigint);
select pg_temp.igual('texto vacio', (select count(*) from public.buscar('')), 0::bigint);
select pg_temp.igual('filtra por ramo', (select count(*) from public.buscar('gradiente', 30, 99)), 0::bigint);

-- --------------------------------------------- Claude (token OAuth, con client_id)
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated","client_id":"claude"}';

select pg_temp.igual('la app conectada lee las clases', (select count(*) from public.recordings), 1::bigint);
select pg_temp.igual('y busca', (select count(*) from public.buscar('gradiente')), 2::bigint);
select pg_temp.igual('no ve el audio', (select count(*) from storage.objects), 0::bigint);
select pg_temp.igual('no ve la configuracion', (select count(*) from public.sync_config), 0::bigint);
select pg_temp.igual('no cambia el token de Canvas',
  pg_temp.intentar($$select public.guardar_config_sync(p_canvas_token => 'robado')$$), -1);
select pg_temp.igual('no borra clases', pg_temp.intentar('delete from public.recordings'), 0);
select pg_temp.igual('no edita clases', pg_temp.intentar('update public.recordings set title = ''x'''), 0);
select pg_temp.igual('no crea clases',
  pg_temp.intentar($$insert into public.recordings (id, user_id, title, started_at) values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', now())$$), -1);
select pg_temp.igual('no decide sobre el audio',
  pg_temp.intentar($$select public.conservar_audio('10000000-0000-0000-0000-000000000001', false)$$), -1);
select pg_temp.igual('no esconde ramos', pg_temp.intentar('update public.courses set visible = false'), 0);
select pg_temp.igual('no registra dispositivos',
  pg_temp.intentar($$insert into public.push_suscripciones (endpoint, user_id, p256dh, auth) values ('https://malo', '00000000-0000-0000-0000-00000000000a', 'x', 'x')$$), -1);
select pg_temp.igual('guarda una guia',
  pg_temp.intentar($$insert into public.guides (course_id, title, content_md) values (1, 'Gradiente', '# Hola')$$), 1);
select pg_temp.igual('la corrige', pg_temp.intentar('update public.guides set title = ''Gradiente v2'''), 1);
select pg_temp.igual('no la borra', pg_temp.intentar('delete from public.guides'), 0);
select pg_temp.igual('no guarda guias a nombre de otro',
  pg_temp.intentar($$insert into public.guides (user_id, title, content_md) values ('00000000-0000-0000-0000-00000000000b', 'x', 'x')$$), -1);
select pg_temp.igual('guarda el perfil del ramo',
  pg_temp.intentar($$insert into public.course_profiles (user_id, course_id, profile_md) values ('00000000-0000-0000-0000-00000000000a', 1, 'x')$$), 1);

-- --------------------------------------------- otra persona y sin sesion
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select pg_temp.igual('otra persona no ve la guia', (select count(*) from public.guides), 0::bigint);
select pg_temp.igual('ni la encuentra', (select count(*) from public.buscar('gradiente') where tipo <> 'clase'), 0::bigint);

reset role;
set role anon;
set request.jwt.claims = '';
select pg_temp.igual('sin sesion no se busca', pg_temp.intentar('select * from public.buscar(''gradiente'')'), -1);
reset role;

-- --------------------------------------------- cola de resumenes
select pg_temp.igual('la clase ajena sigue igual',
  (select conservar_audio from public.recordings where title = 'Ajena'), false);
select pg_temp.igual('toma la clase pendiente',
  (select title from public.tomar_analisis_pendiente()), 'Cálculo');
select pg_temp.igual('no la toma dos veces', (select count(*) from public.tomar_analisis_pendiente()), 0::bigint);
select pg_temp.igual('una sola tarea de transcribir', (select count(*) from cron.job where jobname = 'transcribir'), 1::bigint);
