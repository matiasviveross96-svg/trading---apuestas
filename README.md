# Mis apuestas

Página personal para ver partidos, probar apuestas y llevar un registro. No apuesta por vos.

## Publicarla en GitHub Pages

1. En GitHub, creá un repositorio nuevo.
2. Tocá **uploading an existing file** y arrastrá todos los archivos de esta carpeta. Confirmá con **Commit changes**.
3. Entrá a **Settings > Pages**. En **Branch** elegí `main` y `/ (root)`, y guardá.
4. A los pocos minutos aparece ahí el link de tu página.

Con la cuenta gratis de GitHub, Pages pide que el repositorio sea público. El código se ve, pero tus datos no: están en Supabase y piden usuario y clave.

## Dónde se guardan los datos

En el proyecto weep de Supabase, en tablas propias: `apuestas_tablero` (partidos), `apuestas_registro` (tus apuestas), `apuestas_combinadas` (las que propone la app), `apuestas_ajustes` (tu límite y la llave de datos) y `apuestas_partidos` (versión vieja). No están conectadas con las tablas de weep. Cada usuario ve solo lo suyo.

La clave `sb_publishable_...` de `app.js` es pública por diseño. Nunca pongas acá la clave `service_role` ni una `sb_secret_...`.

## De dónde salen los datos

La función `apuestas-actualizar` de Supabase (copia del código en `servidor/`) consulta The Odds API la primera vez que abrís la app cada día y cuando tocás Actualizar. También cierra las apuestas con resultado. Tu llave se carga desde la app, en Más. No la pongas en este repositorio.

## Sacarla del todo

Borra las apuestas guardadas y no toca weep. Borrá la función `apuestas-actualizar` en Edge Functions y, en el editor SQL de Supabase:

```sql
drop table public.apuestas_tablero, public.apuestas_combinadas, public.apuestas_registro, public.apuestas_partidos, public.apuestas_ajustes;
```
