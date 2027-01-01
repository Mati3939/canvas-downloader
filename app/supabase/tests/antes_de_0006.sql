-- Una clase grabada con la version anterior, para ver que le hace la 0006.
insert into auth.users values ('00000000-0000-0000-0000-00000000000c');
insert into public.courses (user_id, canvas_id, name, role, canvas_url) values
  ('00000000-0000-0000-0000-00000000000c', 3, 'Ramo antiguo', 'student', 'https://x/3');
insert into public.recordings (id, user_id, course_id, title, started_at, ended_at, status) values
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000c', 3, 'Antigua',
   '2026-11-03 10:00-03', '2026-11-03 11:00-03', 'transcrita');
