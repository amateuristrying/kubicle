begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(8);

insert into auth.users (id, role, aud) values
 ('94e5312e-bb32-4907-b024-96ff8532ac5b', 'authenticated', 'authenticated'),
 ('c58e96e5-589a-4f3a-a48a-2bb3c050b896', 'authenticated', 'authenticated');

insert into public.profiles(user_id, display_name, time_zone) values
 ('94e5312e-bb32-4907-b024-96ff8532ac5b', 'Mira K.', 'Asia/Kolkata'),
 ('c58e96e5-589a-4f3a-a48a-2bb3c050b896', 'Dev R.', 'Europe/London');

select ok(not has_column_privilege('anon', 'public.profiles', 'user_id', 'SELECT'), 'no public reads');
select ok(not has_table_privilege('authenticated', 'public.profiles', 'INSERT'), 'cannot insert');
select ok(not has_table_privilege('authenticated', 'public.profiles', 'UPDATE'), 'cannot update');
select ok(not has_table_privilege('authenticated', 'public.profiles', 'DELETE'), 'cannot delete');

set local role authenticated;
set local request.jwt.claims = '{"sub":"94e5312e-bb32-4907-b024-96ff8532ac5b","role":"authenticated","is_anonymous":false}';
select results_eq('select display_name from public.profiles', array['Mira K.']::text[], 'only own row');
select is_empty($$select user_id from public.profiles where user_id = 'c58e96e5-589a-4f3a-a48a-2bb3c050b896'$$, 'other owner invisible');

set local request.jwt.claims = '{"sub":"94e5312e-bb32-4907-b024-96ff8532ac5b","role":"authenticated","is_anonymous":true}';
select is_empty('select user_id from public.profiles', 'anonymous identity denied');
reset role;
delete from auth.users where id = '94e5312e-bb32-4907-b024-96ff8532ac5b';
select is_empty($$select user_id from public.profiles where user_id = '94e5312e-bb32-4907-b024-96ff8532ac5b'$$, 'erasure cascades');

select * from finish();
rollback;
