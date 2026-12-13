# Corre Piura

**[Jugar en el navegador](https://v9pscz3l0d.execute-api.us-east-2.amazonaws.com/)** · [Cómo jugar](#cómo-jugar) · [Ejecutar en local](#ejecutar-en-local) · [Desplegar en AWS](#desplegar-en-aws)

Corre por la ribera del río Piura, salta los obstáculos y recoge mangos antes de que te alcance la ola. Cada choque te cuesta un corazón y acerca el agua. ¿Cuántos metros puedes recorrer con tres vidas?

<p align="center">
  <img src="app/public/chico.webp" width="49%" alt="Piuranito corre delante de la ola junto al río Piura">
  <img src="app/public/chica.webp" width="49%" alt="Piuranita salta para recoger mangos en la ribera">
</p>

El juego está disponible en **español e inglés** para computadora y celular. La ola representa la crecida del río durante las lluvias de El Niño. Desde la portada también puedes conocer la historia que inspiró la carrera.

## Cómo jugar

Escribe un apodo, elige a **Piuranito** o **Piuranita** y pulsa **Jugar**. El personaje corre automáticamente y gana velocidad a medida que avanza.

| Acción | Teclado | Pantalla táctil |
| --- | --- | --- |
| Saltar | Espacio, ↑ o W | Toca la pantalla |
| Saltar más alto | Mantén la tecla pulsada | Mantén el dedo en la pantalla |
| Hacer un doble salto | Vuelve a pulsar en el aire | Toca otra vez en el aire |
| Pausar o continuar | P o Esc | Pulsa **Pausa** o **Continuar** |

Cada metro vale **1 punto** y cada mango suma **10 puntos**. Si recorres 125 metros y recoges 7 mangos, terminas con **195 puntos**. La partida acaba al perder el tercer corazón.

El **ranking** conserva la mejor puntuación de cada apodo. Si vuelves como `Sol`, `sol` o `SOL`, juegas por el mismo récord. Elige un apodo que puedas compartir en público. Cualquier persona puede usarlo porque el juego no requiere una cuenta.

## El Niño en Piura

Abre **El Niño en Piura** en la portada, incluso sin escribir un apodo. Usa los botones de año o las flechas ← y → para recorrer cuatro capítulos con fotografías de referencia y enlaces a las fuentes.

| Período | Historia |
| --- | --- |
| 1982–1983 | Las calles inundadas de Piura y la caída del puente Independencia. |
| 1997–1998 | La pérdida del puente Bolognesi, que conectaba Piura y Castilla. |
| 2017 | El desborde del río y la Carpa de la Alegría en Pedregal Grande, Catacaos. |
| 2026 | La relación entre la ola del juego y el pronóstico de la comisión ENFEN del 30 de noviembre. |

La guía reúne material de la Universidad de Piura, SENAMHI, UNICEF Perú y ENFEN. El último capítulo recoge un pronóstico fechado. Para conocer la situación actual, consulta los [comunicados oficiales de ENFEN](https://enfen.imarpe.gob.pe/comunicados/).

## Ejecutar en local

Necesitas **Node.js 24** y **npm** para seguir estos pasos. El juego funciona en local sin credenciales de AWS.

Desde la raíz del repositorio, ejecuta estos comandos en una terminal.

```sh
cd app
npm ci
npm test
npm start
```

Abre [http://localhost:3000](http://localhost:3000). Para detener el servidor, pulsa **Ctrl + C**. En PowerShell puedes usar `npm.cmd` si la terminal bloquea `npm.ps1`.

El servidor guarda los récords en `app/.data/scores.json` desde la primera partida completada. Los resultados locales son independientes del ranking público.

<details>
<summary>Ejecutar con Docker</summary>

Desde la raíz del repositorio, construye la imagen con el [Dockerfile](app/Dockerfile). El volumen conserva los récords al reemplazar el contenedor.

```sh
docker build -t corre-piura ./app
docker run --rm -p 127.0.0.1:3000:3000 -v corre-piura-datos:/app/.data corre-piura
```

Abre [http://localhost:3000](http://localhost:3000).

</details>

<details>
<summary>Comprobar la instalación</summary>

- [Salud del servidor](http://localhost:3000/health) debe devolver `{"status":"ok"}`.
- [Ranking local](http://localhost:3000/api/leaderboard) muestra los resultados de tu instalación.
- Si las fuentes devuelven un error 503, comprueba que instalaste las dependencias con `npm ci` y que la ruta del proyecto no pasa por carpetas que empiezan por punto, como `.build`.

Las [pruebas automáticas](app/test/game.test.js) cubren los récords, los empates, la paginación, la validación de partidas, la zancada, la guía histórica y la entrega de archivos desde Lambda.

</details>

## Cómo funciona

El navegador dibuja la carrera con **JavaScript y Canvas 2D**. El servidor **Express** entrega los archivos del juego y recibe el resultado al terminar cada partida. Comprueba la suma de puntos y conserva el récord si la nueva puntuación supera la anterior.

```mermaid
flowchart LR
    A[Navegador] -->|HTTPS| B[Amazon API Gateway]
    B --> C[AWS Lambda · Express]
    C -->|Récords| D[(Amazon DynamoDB)]
    C -->|Registros| E[Amazon CloudWatch Logs]
```

| Para modificar… | Consulta |
| --- | --- |
| La portada y el diseño adaptable | [index.html](app/public/index.html) y [style.css](app/public/style.css) |
| Los saltos, la ola, los obstáculos y el puntaje | [game.js](app/public/game.js) |
| La animación de las piernas | [stride.mjs](app/public/stride.mjs) |
| Los capítulos, las fuentes y las fotografías | [history.mjs](app/public/history.mjs) y [carpeta de fotos](app/public/historia/) |
| La API y el almacenamiento de récords | [server.js](app/server.js) y [leaderboard.js](app/leaderboard.js) |

## Desplegar en AWS

La versión pública usa la región **Ohio (`us-east-2`)**. El [script de despliegue](infra/deploy.ps1) verifica el proyecto de destino, ejecuta las pruebas, empaqueta la aplicación en un ZIP y lo sube a un bucket privado de Amazon S3. CloudFormation crea o actualiza los recursos definidos en [artifacts.yml](infra/artifacts.yml) y [game.yml](infra/game.yml).

Consulta la **[guía de despliegue](DESPLIEGUE.md)** para configurar el perfil de AWS, ejecutar el script desde PowerShell y verificar la URL publicada. Los recursos de AWS pueden generar cargos por uso y almacenamiento.

## Créditos

Corre Piura nació a partir del [taller de Docker y Amazon ECS](https://github.com/carotechie/workshop-piura-ecs/blob/dae942424802173aec5e6de8e73ee91c51ca53b8/README.md) de **AWS User Group Piura**, presentado por **Carolina Herrera Monteza**. Esta versión incorpora dos personajes, tres vidas, un ranking compartido y el recorrido histórico sobre El Niño en la región.
