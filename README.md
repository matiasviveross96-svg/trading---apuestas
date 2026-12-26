# Mis apuestas

Página personal para ver partidos, probar apuestas y llevar un registro. No apuesta por vos.

## Publicarla en GitHub Pages

1. En GitHub, creá un repositorio nuevo.
2. Tocá **uploading an existing file** y arrastrá todos los archivos de esta carpeta. Confirmá con **Commit changes**.
3. Entrá a **Settings > Pages**. En **Branch** elegí `main` y `/ (root)`, y guardá.
4. A los pocos minutos aparece ahí el link de tu página.

Con la cuenta gratis de GitHub, Pages pide que el repositorio sea público. El código se ve, pero tus datos no: están en Supabase y piden usuario y clave.

## Dónde se guardan los datos

En el proyecto weep de Supabase, en tres tablas propias: `apuestas_registro`, `apuestas_partidos` y `apuestas_ajustes`. No están conectadas con las tablas de weep. Cada usuario ve solo lo suyo.

La clave `sb_publishable_...` de `app.js` es pública por diseño. Nunca pongas acá la clave `service_role` ni una `sb_secret_...`.

## Sacarla del todo

Borra las apuestas guardadas y no toca weep. En el editor SQL de Supabase:

```sql
drop table public.apuestas_registro, public.apuestas_partidos, public.apuestas_ajustes;
```
