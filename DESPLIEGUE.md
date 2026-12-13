# Corre Piura · versión 2.1

El juego se ejecuta en el navegador. La aplicación Express sirve el menú, las ilustraciones y el ranking. En el proyecto personal usa API Gateway HTTP, Lambda con Node.js 24 y DynamoDB en Ohio. No depende de la tarea ECS del taller.

## Jugar en local

Usa Node.js 24 o posterior. Desde la raíz del repositorio:

```powershell
Set-Location app
npm.cmd ci
npm.cmd test
$env:HOST = "127.0.0.1"
npm.cmd start
```

Abre [el juego local](http://127.0.0.1:3000/). También puedes construir el Dockerfile desde el directorio `app`. Sin `SCORES_TABLE`, el servidor mantiene los resultados en `app/.data/scores.json`. En Docker, monta un volumen en `/app/.data` si quieres conservarlos al reemplazar el contenedor. Este modo es para una sola instancia local.

## Volver a publicar

En Windows, usa PowerShell 7.3 o posterior, AWS CLI v2, Node.js 24 o posterior y el tar de Windows. Comprueba el proyecto en AWS Settings → View all projects → Overview → Additional Info. El script comprueba el identificador del proyecto antes de crear o actualizar los recursos en `us-east-2`.

```powershell
# Desde la raíz, con la sesión de hackathon-aws iniciada
npm.cmd ci --prefix app --omit=dev --ignore-scripts
$projectId = Read-Host "ID de 12 dígitos del proyecto personal en AWS Settings"
./infra/deploy.ps1 -ProfileName hackathon-aws -ProjectId $projectId
```

Para renovar la sesión cuando haga falta, usa `aws login --region us-east-2 --profile hackathon-aws`. El script ejecuta las pruebas, empaqueta la aplicación en un ZIP y actualiza dos pilas de CloudFormation.

- `corre-piura-artifacts` mantiene las versiones del ZIP en S3 privado. Cada versión tiene como nombre el SHA-256 del paquete.
- `corre-piura` crea la API pública, su integración, la función, un rol de ejecución restringido al ranking y los registros, la tabla y el grupo de logs con retención de siete días. La salida `Url` contiene la dirección HTTPS y `Table` identifica la tabla.

## Comprobar el juego

En la portada, abre **El Niño en Piura** sin introducir un apodo. Recorre las cuatro fechas con los botones o con las flechas izquierda y derecha. Verifica que cambien la imagen, el título y las fuentes. El último capítulo cita un pronóstico fechado. Para actualizarlo, edita las dos traducciones y los enlaces en [history.mjs](app/public/history.mjs). Las cuatro fotos de referencia están en [app/public/historia](app/public/historia). Cada capítulo usa el campo `photo` para elegir su archivo WebP y `alt` para describirlo en ambos idiomas.

Prueba ambos personajes. Al correr hacia la derecha, el pie apoyado se mueve a la izquierda al ritmo de la pista. El movimiento de las piernas se calcula en [stride.mjs](app/public/stride.mjs) y se dibuja en [game.js](app/public/game.js).

Abre `/health`, `/api/info` y `/api/leaderboard` desde la dirección del despliegue. Prueba una partida con tres corazones y vuelve a entrar con el mismo apodo. Una partida de menor puntaje conserva la marca anterior.

El ranking identifica a las personas por apodo, normaliza Unicode, mayúsculas y espacios, y conserva la primera grafía. Las partidas suman un punto por metro y diez por mango. DynamoDB condiciona cada escritura a que mejore la marca y ordena el ranking mediante el índice `byScore`. El índice puede tardar un instante en reflejar cambios. El servidor comprueba el formato y la suma de puntos. Los apodos son públicos y no hay autenticación ni verificación independiente de la partida. Está pensado para juego casual.

## Costes y mantenimiento

La API, Lambda y DynamoDB facturan por uso. S3, CloudWatch y la tabla pueden generar cargos de almacenamiento. Los límites de solicitudes de la API ayudan a controlar ráfagas, pero no garantizan un tope de gasto. Los ZIP y la tabla se conservan al eliminar sus pilas para evitar perder versiones y récords. Revísalos por separado si retiras el juego. La limpieza de ECS del README original corresponde exclusivamente al taller.
