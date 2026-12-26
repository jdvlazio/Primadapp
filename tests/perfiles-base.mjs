// Prueba perfiles.sql contra un Postgres de verdad en memoria. No está en npm test.
// Uso: node tests/perfiles-base.mjs <carpeta node_modules con @electric-sql/pglite>
import { readFileSync } from 'fs'; import { base, sembrar, ANA } from './reloj-apoyo.mjs';
const { db, como } = await base(process.argv[2]), id = c => '00000000-0000-0000-0000-00000000000' + c, JEFE = id('b'), EDI = id('c'), SIN = id('d');
const sql = f => readFileSync(new URL('../supabase/' + f, import.meta.url), 'utf8');
let si = 0, no = 0; const ok = (t, x, v) => { x ? si++ : (no++, console.log('FALLA', t, v ?? '')); };
const uno = async q => (await db.query(q)).rows[0], cod = p => p.then(() => 'pasó', e => e.code);
// Como la base real: rol con su lista, RLS en profiles, personas y settings solo de admin.
await db.exec(`alter table profiles add constraint profiles_role_check check (role in ('admin','miembro')); alter table profiles enable row level security; grant select,insert,update,delete on profiles to authenticated;
  create policy profiles_select_own on profiles for select to authenticated using (user_id = (select auth.uid()));
  create policy profiles_admin_write on profiles for all to authenticated using (public.is_admin()) with check (public.is_admin());
  create policy personas_insert_all on personas for insert to authenticated with check (true);
  create policy personas_update_admin on personas for update to authenticated using (public.is_admin()) with check (public.is_admin());
  create policy personas_delete_admin on personas for delete to authenticated using (public.is_admin());
  create policy settings_admin_write on settings for all to authenticated using (public.is_admin()) with check (public.is_admin());
  alter function public.is_admin() set search_path = public;`);
await db.query(`insert into profiles values ($1,'ana@x','miembro'),($2,'jefe@x','admin'),($3,'edi@x','miembro')`, [ANA, JEFE, EDI]);
await db.exec(`insert into settings values ('singleton','{"cover":1}')`); await sembrar(db, '2026-12-26');
await db.exec(sql('perfiles.sql')); await db.exec(sql('perfiles.sql')); await db.query(`update profiles set role='editor' where user_id=$1`, [EDI]);

const soy = (u, p) => como(u, 'select soy_persona($1) r', [p]).then(r => r[0].r, e => e.code);
ok('dice quién es', await soy(ANA, 'per0') === 'per0'); ok('queda fijo: pedir otro no cambia', await soy(ANA, 'per1') === 'per0');
ok('un nombre con dueño no se toma', await soy(EDI, 'per0') === '23505'); ok('una persona que no existe', await soy(EDI, 'zz') === 'P0002');
ok('sin entrar no', await soy(null, 'per2') === '42501'); ok('sin perfil no', await soy(SIN, 'per2') === 'P0002');
ok('nadie se la cambia a mano', (await como(ANA, `update profiles set persona_id='per2' where user_id='${ANA}' returning 1`)).length === 0);
ok('nadie se da permisos', (await como(ANA, `update profiles set role='admin' returning 1`)).length === 0 && (await como(EDI, `update profiles set role='admin' returning 1`)).length === 0);
ok('nombres tomados: solo ids', JSON.stringify(await como(EDI, 'select * from personas_con_cuenta()')) === '[{"personas_con_cuenta":"per0"}]' && await cod(como(null, 'select * from personas_con_cuenta()')) === '42501');
ok('cada quien ve solo su correo', (await como(ANA, 'select * from profiles')).length === 1 && (await como(EDI, 'select * from profiles')).length === 1 && (await como(JEFE, 'select * from profiles')).length === 3);

const nom = u => como(u, `update personas set nombre='N' where id='per3' returning 1`).then(r => r.length), cov = u => como(u, `update settings set data='{"cover":2}' returning 1`).then(r => r.length);
ok('un miembro no edita personas ni cover', await nom(ANA) === 0 && await cov(ANA) === 0); ok('un editor sí', await nom(EDI) === 1 && await cov(EDI) === 1); ok('un admin sí', await nom(JEFE) === 1 && await cov(JEFE) === 1);
ok('sin entrar no', await cod(como(null, `update personas set nombre='X'`)) === '42501');
await como(EDI, `insert into personas(id,nombre) values ('nueva','Nueva') on conflict (id) do update set nombre=excluded.nombre`); ok('un editor agrega', !!(await uno(`select 1 from personas where id='nueva'`)));
await como(EDI, `insert into settings values ('singleton','{"cover":3}') on conflict (id) do update set data=excluded.data`); ok('y guarda el cover como lo guarda la app', (await uno('select data d from settings')).d.cover === 3);
ok('pero no borra personas ni el cover', (await como(EDI, `delete from personas where id='nueva' returning 1`)).length === 0 && (await como(EDI, `delete from settings returning 1`)).length === 0);

ok('solo el admin suelta un nombre', (await como(EDI, `update profiles set persona_id=null where persona_id='per0' returning 1`)).length === 0 && (await como(JEFE, `update profiles set persona_id=null where persona_id='per0' returning 1`)).length === 1);
ok('y la cuenta vuelve a elegir', await soy(ANA, 'per1') === 'per1');
await db.exec(`insert into personas(id,nombre) values ('sola','Sola')`); await soy(EDI, 'sola'); await como(JEFE, `delete from personas where id='sola'`); ok('si la persona se va, la cuenta sigue', (await uno(`select persona_id p from profiles where user_id='${EDI}'`)).p === null);
await db.query('delete from profiles where user_id=$1', [ANA]); ok('borrar la cuenta libera el nombre', await soy(EDI, 'per1') === 'per1');
console.log(`PERFILES: ${si} pasaron, ${no} fallaron`); process.exit(no ? 1 : 0);
