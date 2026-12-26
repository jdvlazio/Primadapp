// Prueba primadas_admin.sql y lugares.sql contra un Postgres de verdad en memoria. No está en npm test.
// Uso: node tests/primadas-base.mjs <carpeta node_modules con @electric-sql/pglite>
import { readFileSync } from 'fs'; import { base, sembrar, ANA } from './reloj-apoyo.mjs';
const { db, como } = await base(process.argv[2]), JEFE = '00000000-0000-0000-0000-00000000000b';
const sql = f => readFileSync(new URL('../supabase/' + f, import.meta.url), 'utf8');
let si = 0, no = 0; const ok = (t, x, v) => { x ? si++ : (no++, console.log('FALLA', t, v ?? '')); };
const uno = async q => (await db.query(q)).rows[0], cod = p => p.then(() => 'pasó', e => e.code);
await db.exec('create table if not exists auth.users(id uuid primary key)'); await db.query(`insert into auth.users values ($1),($2) on conflict do nothing`, [ANA, JEFE]);
await db.query(`insert into profiles values ($1,'x','miembro'),($2,'y','admin')`, [ANA, JEFE]);
// pg_cron de mentira: guarda lo agendado
await db.exec(`create schema cron; create table cron.job(jobid bigint generated always as identity, jobname text unique, schedule text, command text);
  create function cron.schedule(n text, s text, c text) returns bigint language sql as $$ insert into cron.job(jobname,schedule,command) values (n,s,c) on conflict (jobname) do update set schedule=excluded.schedule returning jobid $$;
  create function cron.unschedule(j bigint) returns boolean language sql as $$ delete from cron.job where jobid=j returning true $$;`);
await db.exec('alter function public.is_admin() set search_path = public');   // como la real
await db.exec('drop policy escribe on primadas; create policy primadas_write_all on primadas for all to authenticated using (true) with check (true)');
for (const f of ['primadas_admin.sql', 'primadas_admin.sql', 'lugares.sql', 'lugares.sql']) await db.exec(sql(f).replace('create extension if not exists pg_cron;', ''));
const dia = async n => (await uno(`select ((now() at time zone 'America/Bogota')::date + ${n})::text d`)).d;
await sembrar(db, await dia(10)); const foto = async () => JSON.stringify([await uno(`select to_jsonb(p)-'updated_at' f from primadas p where id='p1'`), (await db.query('select * from consumos order by id')).rows]);

// Eliminar
await como(ANA, `delete from primadas where id='p1'`); ok('sin ser admin no se elimina', !!(await uno(`select 1 from primadas where id='p1'`)));
await como(ANA, `update primadas set nombre='Otra' where id='p1'`); ok('sí se edita', (await uno(`select nombre n from primadas where id='p1'`)).n === 'Otra');
await como(ANA, `insert into primadas(id,nombre,fecha,mes_contable) values ('p2','Dos',current_date,'2027-01')`); ok('sí se crea', !!(await uno(`select 1 from primadas where id='p2'`)));
await db.query(`update primadas set estado='cerrada' where id='p1'`); const antes = await foto(), cuantos = async () => (await uno('select count(*)::int c from consumos')).c, eran = await cuantos();
await como(JEFE, `delete from primadas where id='p1'`); ok('el admin elimina', !(await uno(`select 1 from primadas where id='p1'`)) && (await uno('select count(*)::int c from consumos')).c === 0);

// Recuperar
ok('la lista es solo del admin', await cod(como(ANA, 'select * from primadas_eliminadas()')) === '42501' && await cod(como(null, 'select * from primadas_eliminadas()')) === '42501');
let l = await como(JEFE, 'select * from primadas_eliminadas()'); ok('sale en la lista con su nombre', l.length === 1 && l[0].nombre === 'Otra' && l[0].primada_id === 'p1' && l[0].fecha === await dia(10), l);
ok('recuperar es solo del admin', await cod(como(ANA, 'select recuperar_primada($1)', [l[0].id])) === '42501');
ok('un renglón que no es', await cod(como(JEFE, 'select recuperar_primada(1)')) === 'P0002');
await como(JEFE, 'select recuperar_primada($1)', [l[0].id]); ok('vuelve idéntica con sus consumos, aun cerrada', await foto() === antes);
await db.query(`update primadas set nombre='Nueva' where id='p1'`); await como(JEFE, 'select recuperar_primada($1)', [l[0].id]); ok('repetirlo no pisa lo nuevo', (await uno(`select nombre n from primadas where id='p1'`)).n === 'Nueva');
ok('ya no sale en la lista', !(await como(JEFE, 'select * from primadas_eliminadas()')).length);
const pausa = () => new Promise(r => setTimeout(r, 5)); await pausa();   // el reloj de esta base cuenta milisegundos; el real, microsegundos
await db.query(`delete from consumos where id='e0'`); await pausa(); await como(JEFE, `delete from primadas where id='p1'`); l = await como(JEFE, 'select * from primadas_eliminadas()');
ok('de cada una, solo la última vez', l.length === 1); await como(JEFE, 'select recuperar_primada($1)', [l[0].id]); ok('lo que se había quitado antes no vuelve', await cuantos() === eran - 1, await cuantos());
await como(JEFE, `delete from primadas where id='p2'`); await db.query(`update historial set cuando=now()-interval '31 days' where fila_id='p2'`); ok('a los 30 días sale de la lista', !(await como(JEFE, 'select * from primadas_eliminadas()')).length);

await db.query(`delete from historial where fila_id='p2'`); { await db.query(`insert into primadas(id,nombre,fecha,mes_contable) values ('p2','Dos',current_date,'2027-01')`); await como(JEFE, `delete from primadas where id='p2'`); const h = (await uno(`select id from historial where fila_id='p2' and accion='borrado' order by id desc limit 1`)).id; await db.query(`update historial set cuando=now()-interval '31 days' where id=$1`, [h]); ok('ni se recupera por su número', await cod(como(JEFE, 'select recuperar_primada($1)', [h])) === 'P0002'); }
await db.query(`insert into personas(id,nombre,estado) values ('solo','Solo','ahorrador')`); await db.query(`insert into primadas(id,nombre,fecha,mes_contable,organizador_principal_id) values ('p4','Cuatro',current_date,'2027-01','solo')`); await pausa(); await como(JEFE, `delete from primadas where id='p4'`); await db.query(`delete from personas where id='solo'`);
l = await como(JEFE, 'select * from primadas_eliminadas()'); await como(JEFE, 'select recuperar_primada($1)', [l.find(x => x.primada_id === 'p4').id]); ok('sin su anfitrión en el directorio también vuelve', !!(await uno(`select 1 from primadas where id='p4' and organizador_principal_id is null`)));
await db.query(`update consumos set apuntado_por=$1 where primada_id='p1'`, [ANA]); await pausa(); await como(JEFE, `delete from primadas where id='p1'`); await db.query('delete from auth.users where id=$1', [ANA]); l = await como(JEFE, 'select * from primadas_eliminadas()'); await como(JEFE, 'select recuperar_primada($1)', [l.find(x => x.primada_id === 'p1').id]);
ok('quien apuntó borró su cuenta: los consumos vuelven sin su nombre', await cuantos() === eran - 1 && !(await uno('select 1 from consumos where apuntado_por is not null')));

// Dirección
const pon = (id, d) => como(ANA, `insert into lugares values ($1,$2) on conflict (id) do update set direccion=excluded.direccion`, [id, d]), reloj = async () => (await uno(`select schedule s from cron.job where jobname='lugares'`) || {}).s;
ok('sin direcciones no hay reloj', !(await reloj()));
await pon('p1', 'Calle 10'); ok('quien entró la ve', (await como(ANA, 'select direccion d from lugares'))[0].d === 'Calle 10'); ok('sin entrar no', await cod(como(null, 'select * from lugares')) === '42501' && await cod(como(null, `insert into lugares values ('p1','x')`)) === '42501');
ok('hay reloj, 6 a. m.', await reloj() === '0 11 * * *', await reloj());
await pon('p1', 'Calle 11'); ok('se corrige', (await uno('select direccion d from lugares')).d === 'Calle 11');
ok('vacía o larguísima no entra', await cod(pon('p1', '  ')) === '23514' && await cod(pon('p1', 'x'.repeat(201))) === '23514'); ok('de una primada que no existe no entra', await cod(pon('zz', 'x')) === '42501');
const mover = d => como(ANA, `update primadas set fecha=$1::text::date, data=data||jsonb_build_object('fecha',$1::text) where id='p1'`, [d]);
const ve = async () => (await como(ANA, 'select id from lugares')).map(x => x.id).join();
await mover(await dia(-3)); ok('por un día que ya pasó: no se ve', await ve() === ''); await mover(await dia(20)); ok('y al corregirlo sigue ahí', await ve() === 'p1');
await db.query(`insert into primadas(id,nombre,fecha,mes_contable,data) values ('p3','Tres',$1::text::date,'x',jsonb_build_object('fecha',$1::text))`, [await dia(3)]); await pon('p3', 'Calle 3');
await mover(await dia(-2)); await db.exec('select lugares_al_dia()'); ok('vencida, se borra; la otra sigue', (await db.query('select id from lugares')).rows.map(r => r.id).join() === 'p3' && !!(await reloj()));
await como(JEFE, `delete from primadas where id='p3'`); ok('se va con la primada y se quita el reloj', !(await uno('select 1 from lugares')) && !(await reloj()), await reloj());
ok('en una que ya pasó no entra', await cod(pon('p1', 'Calle 9')) === '42501' && !(await reloj()));
await db.query(`update primadas set fecha=date_trunc('month', now())::date, data=data||'{"fecha":""}' where id='p1'`); await pon('p1', 'Calle 8'); ok('sin día, dura el mes', await ve() === 'p1');
await como(ANA, `delete from lugares`); ok('quitarla quita el reloj', !(await reloj()));
ok('nadie corre la limpieza a mano', await cod(como(ANA, 'select lugares_al_dia()')) === '42501');
ok('la dirección no queda en el historial', !(await uno(`select 1 from historial where fila::text ilike '%calle%' or tabla='lugares'`)));
console.log(`BASE: ${si} pasaron, ${no} fallaron`); process.exit(no ? 1 : 0);
