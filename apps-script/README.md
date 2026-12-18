# Actualización automática de métricas

Flujo: respuesta nueva en el formulario → Apps Script de la planilla calcula
métricas agregadas → sube `data.json` a `main` → GitHub Pages redeploya →
`index.html` lee `data.json`.

`data.json` solo contiene agregados (promedios, conteos). No incluye texto libre,
nombres ni datos de contacto.

## Setup (una sola vez)

1. **Token de GitHub**: crear un *fine-grained personal access token*
   (GitHub → Settings → Developer settings → Fine-grained tokens):
   - Repository access: solo `agrojas/is2-metricas-cursada`
   - Permissions: *Contents* → Read and write
   - Anotar la fecha de expiración: al vencer, el sitio deja de actualizarse.
2. En la planilla de respuestas: **Extensiones → Apps Script**.
   Pegar el contenido de `Code.gs` (reemplazando lo que haya) y guardar.
3. **Configuración del proyecto (⚙️) → Propiedades de la secuencia de comandos**:
   agregar `GITHUB_TOKEN` = el token del paso 1.
4. En el editor, elegir la función `installTrigger` → **Ejecutar**.
   Aceptar los permisos (lectura de la planilla y acceso a servicios externos).
5. Elegir la función `publish` → **Ejecutar** para validar. Si `data.json`
   no cambió, no se hace commit.

## Mantenimiento

- Forzar actualización: ejecutar `publish`.
- Errores del trigger: Apps Script → **Ejecuciones**.
- Nuevas columnas/categorías: ajustar `COL` y `STACK` en `Code.gs`
  (y volver a pegarlo en la planilla).
- Nuevo cuatrimestre: mover los valores actuales a `HIST` en `index.html`.

## Test local

```sh
node -e '
const fs=require("fs"),vm=require("vm"),ctx={module:{exports:{}}};
vm.runInNewContext(fs.readFileSync("apps-script/Code.gs","utf8"),ctx);
const rows=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); // matriz con header
console.log(JSON.stringify(ctx.module.exports.computeMetrics(rows),null,2));' filas.json
```
