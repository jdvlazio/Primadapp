-- Personas que ya no participan (esquema v10). No borra nada: solo dejan de salir en las listas para elegir gente.
-- Solo agrega una columna, así que las versiones viejas de la app siguen funcionando. Admite null (= visible) para que
-- los rescates desde `historial` de filas anteriores a la columna no fallen.
alter table public.personas add column if not exists oculta boolean default false;
