# ☁️ Workshop Piura — Parte 2: Del contenedor a la nube

> **AWS User Group Piura** · Speaker: Carolina Herrera Monteza
> 🇬🇧 [English version](README.en.md)

¡Tu contenedor ya funciona localmente! Ahora vamos a llevar el juego **Corre Piura 🌊** a AWS usando tres servicios:

| Servicio | Para qué |
|---|---|
| **Amazon ECR** | Guardar tu imagen Docker en la nube |
| **Amazon ECS + Fargate** | Correr el contenedor sin administrar servidores |
| **Amazon CloudWatch** | Ver los logs y métricas de tu app |

> 🌎 **Región:** todo el workshop se hace en **US East (Ohio) `us-east-2`**. Verifica **siempre** en la esquina superior derecha de la consola que diga **Ohio** antes de crear cualquier recurso.

---

## 📑 Contenido

- [0. Prerrequisitos](#0-prerrequisitos)
- [1. Arquitectura](#1-arquitectura)
- [2. Variables de trabajo](#2-variables-de-trabajo)
- [3. Security Group](#3-security-group) ← general, creado por el admin
- [4. CloudWatch Log Group](#4-cloudwatch-log-group)
- [5. Repositorio ECR](#5-repositorio-ecr)
- [6. Cluster de ECS](#6-cluster-de-ecs)
- [7. Rol de ejecución](#7-rol-de-ejecución) ← general, creado por el admin
- [8. Task Definition](#8-task-definition)
- [9. Servicio de ECS](#9-servicio-de-ecs)
- [10. Subir la imagen y jugar](#10-subir-la-imagen-y-jugar)
- [11. Amazon CloudWatch](#11-amazon-cloudwatch)
- [12. Bonus: autocurarse y desplegar v2](#12-bonus-autocurarse-y-desplegar-v2)
- [13. 🧹 Limpieza](#13--limpieza)
- [14. Costos estimados](#14-costos-estimados)
- [15. Solución de problemas](#15-solución-de-problemas)
- [16. 🏆 Sube tu juego al Dashboard](#16--sube-tu-juego-al-dashboard)

---

## 0. Prerrequisitos

Haber completado la **[Parte 1](../workshop-piura-aws-docker-setup/README.md)**:

- [ ] Git, VS Code, Docker y AWS CLI v2 instalados
- [ ] Cuenta de AWS activa y la AWS CLI configurada
- [ ] El código del workshop descargado (`git clone`)
- [ ] La imagen `corre-piura:v1` construida localmente (sección 5 de la Parte 1)

**✅ Verifica antes de empezar:**

```bash
docker images corre-piura                  # debe mostrar la imagen v1
export AWS_PROFILE=workshop          # perfil del workshop
aws sts get-caller-identity                # la CLI tiene credenciales (si falla: aws login --profile workshop)
aws configure get region                   # debe decir us-east-2
```

> 💡 **Windows:** usa **Git Bash** para todos los comandos.

---

## 1. Arquitectura

Lo que vamos a construir:

```mermaid
flowchart TB
    DEV["💻 Tu laptop\ndocker build / push"]
    ECR["🗄️ Amazon ECR\ncorre-piura-&lt;username&gt;"]
    SG["🔒 Security Group\nworkshop-piura-sg\n(general, creado por el admin)"]
    TASK["📦 Tarea Fargate\ncorre-piura:v1\nIP pública · puerto 3000"]
    CW["📊 Amazon CloudWatch\n/ecs/corre-piura-&lt;username&gt;"]
    PLAYER["🧑‍💻 Jugador\nhttp://&lt;IP&gt;:3000"]

    DEV -->|docker push| ECR
    ECR -->|docker pull| TASK
    SG  -.-|protege| TASK
    TASK -->|logs| CW
    PLAYER -->|HTTP :3000| TASK

    subgraph AWS["☁️ AWS · us-east-2 (Ohio) · VPC dev-default"]
        ECR
        SG
        TASK
        CW
    end
```

**Flujo completo:**
1. Tu laptop construye la imagen y hace `docker push` a ECR.
2. ECS Fargate hace `docker pull` desde ECR y lanza la tarea.
3. La tarea recibe tráfico directamente en su IP pública, puerto 3000.
4. Los logs del contenedor van a CloudWatch automáticamente.

| Pieza | Qué es | Analogía |
|---|---|---|
| **Amazon ECR** | Registro privado de imágenes Docker | La **despensa** donde guardas tus recetas |
| **Cluster ECS** | Agrupación lógica de tus contenedores | La **cocina** del restaurante |
| **Task Definition** | Ficha técnica del contenedor: imagen, CPU, RAM, puerto, logs | La **receta** con medidas exactas |
| **Tarea (Task)** | Un contenedor corriendo | Un **plato** servido |
| **Servicio ECS** | Mantiene la tarea corriendo y la reinicia si falla | El **jefe de cocina** |
| **Fargate** | Corre tus tareas sin que administres servidores | La cocina **ya equipada** |
| **Security Group** | Firewall de la tarea | El **portero** |
| **CloudWatch** | Logs, métricas y alarmas | Las **cámaras** del restaurante |

> 💡 **¿Por qué no hay Load Balancer?** Cada estudiante despliega una sola tarea con IP pública directa. Elimina el costo del ALB (~USD 0.03/hora) y hace la arquitectura más fácil de entender. En producción sí usarías un ALB.

---

## 2. Variables de trabajo

Abre una terminal, entra a la carpeta de la app y define estas variables. **Si cierras la terminal, vuelve a ejecutarlas.**

> 🏷️ **Nombre de usuario:** todos tus recursos terminan en `-<username>`. La policy que tienes asignada solo te permite crear y gestionar los que terminan con tu propio nombre — no puedes tocar los de tus compañeros.

```bash
cd workshop-piura-ecs/app

export AWS_PROFILE=workshop
export AWS_REGION=us-east-2
export ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
export IAM_USER=$(aws sts get-caller-identity --query Arn --output text | cut -d'/' -f2)
export ECR_REGISTRY=$ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com
export ECR_URI=$ECR_REGISTRY/corre-piura-$IAM_USER

echo "Usuario  : $IAM_USER"
echo "ECR URI  : $ECR_URI"
# Usuario  : cherrera
# ECR URI  : 564102503701.dkr.ecr.us-east-2.amazonaws.com/corre-piura-cherrera
```

**Resumen de nombres** (`<username>` = tu usuario IAM, p.ej. `cherrera`):

| Recurso | Nombre | Creado por |
|---|---|---|
| Security Group | `workshop-piura-sg` | **Admin** ← general, lo usan todos |
| Log Group | `/ecs/corre-piura-<username>` | Tú |
| Repositorio ECR | `corre-piura-<username>` | Tú |
| Cluster ECS | `workshop-piura-<username>` | Tú |
| Rol de ejecución | `role-ecs-task-execution-workshop` | **Admin** ← general, lo usan todos |
| Task Definition | `corre-piura-task-<username>` | Tú |
| Contenedor | `corre-piura-<username>` | Tú |
| Servicio ECS | `corre-piura-service-<username>` | Tú |

> 📋 **Datos compartidos del workshop** — el admin te proporcionará estos valores al inicio:
>
> | Dato | Valor |
> |---|---|
> | Región | `us-east-2` (Ohio) |
> | VPC | `dev-default` (`vpc-0f4e2fb6296e35bad`) |
> | Security Group (general) | `workshop-piura-sg` (ya creado, **lo usan todos**) |
> | Rol de ejecución (general) | `role-ecs-task-execution-workshop` (ya creado, **lo usan todos**) |
> | Consola AWS | `https://564102503701.signin.aws.amazon.com/console` |
>
> 🔑 El **Security Group** y el **Rol de ejecución** son **uno solo para todo el workshop**: no los creas ni los modificas, solo los **usas** en tu Task Definition y en tu Servicio. Tu usuario no tiene permiso para crear ni cambiar estos dos recursos.
>
> Con estos datos puedes completar la Task Definition y el Servicio.

---

## 3. Security Group

> ✅ **Este recurso ya lo creó el administrador y es el mismo para todos los participantes.** Solo necesitas conocer su nombre: `workshop-piura-sg`. No lo crees ni lo modifiques.

Lo que hace: permite el tráfico TCP en el puerto **3000** desde cualquier IP de internet hacia tu tarea Fargate. También permite todo el tráfico de salida, que la tarea necesita para descargar la imagen de ECR.

Para verificar que existe:

```bash
aws ec2 describe-security-groups \
  --filters "Name=group-name,Values=workshop-piura-sg" \
  --region $AWS_REGION \
  --query 'SecurityGroups[0].{Name:GroupName,Id:GroupId}' --output table
```

---

## 4. CloudWatch Log Group

Aquí llegarán los logs de tu contenedor.

**Consola:**
1. **CloudWatch** → **Logs → Log groups** → **Create log group**.
2. **Log group name:** `/ecs/corre-piura-<username>` (p.ej. `/ecs/corre-piura-cherrera`).
3. **Retention setting:** `1 week`.
4. **Create**.

**CLI (alternativa):**
```bash
aws logs create-log-group \
  --log-group-name /ecs/corre-piura-$IAM_USER \
  --region $AWS_REGION

aws logs put-retention-policy \
  --log-group-name /ecs/corre-piura-$IAM_USER \
  --retention-in-days 7 \
  --region $AWS_REGION
```

![Crear Log Group](images/ecs-01-log-group.png)
<!-- TODO imagen: CloudWatch > Create log group /ecs/corre-piura-cherrera con retención de 1 semana -->

---

## 5. Repositorio ECR

Aquí guardarás tu imagen Docker.

**Consola:**
1. **Elastic Container Registry** → **Private registry → Repositories** → **Create repository**.
2. **Repository name:** `corre-piura-<username>` (p.ej. `corre-piura-cherrera`).
3. **Image tag mutability:** `Mutable`. **Encryption:** `AES-256`.
4. **Create**.

**CLI (alternativa):**
```bash
aws ecr create-repository \
  --repository-name corre-piura-$IAM_USER \
  --image-tag-mutability MUTABLE \
  --region $AWS_REGION
```

![Crear repositorio ECR](images/ecs-02-ecr-repo.png)
<!-- TODO imagen: ECR > Create repository con el nombre corre-piura-cherrera -->

---

## 6. Cluster de ECS

El cluster es la agrupación lógica donde correrá tu tarea.

**Consola:**
1. **Elastic Container Service** → **Clusters** → **Create cluster**.
2. **Cluster name:** `workshop-piura-<username>` (p.ej. `workshop-piura-cherrera`).
3. **Infrastructure:** solo **AWS Fargate (serverless)**.
4. **Create**.

**CLI (alternativa):**
```bash
aws ecs create-cluster \
  --cluster-name workshop-piura-$IAM_USER \
  --region $AWS_REGION
```

![Crear cluster ECS](images/ecs-03-cluster.png)
<!-- TODO imagen: ECS > Create cluster workshop-piura-cherrera con AWS Fargate -->

> 💡 La consola de ECS usa CloudFormation por detrás. Puedes verlo en **CloudFormation → Stacks**.

---

## 7. Rol de ejecución

ECS necesita un rol IAM para bajar la imagen de ECR y escribir logs en CloudWatch.

> ✅ **Este rol ya lo creó el administrador y es el mismo para todos los participantes:** `role-ecs-task-execution-workshop`. No lo crees ni lo modifiques: solo lo **usas** en tu Task Definition (sección 8).

Para verificar que existe y ver su ARN:

```bash
aws iam get-role --role-name role-ecs-task-execution-workshop \
  --query 'Role.Arn' --output text
# arn:aws:iam::564102503701:role/role-ecs-task-execution-workshop
```

---

## 8. Task Definition

La task definition es la "ficha técnica" de tu contenedor: qué imagen usar, cuánta CPU y RAM, qué puerto exponer y dónde escribir los logs.

**Consola:**
1. **ECS** → **Task definitions** → **Create new task definition**.
2. **Task definition family:** `corre-piura-task-<username>`.
3. **Infrastructure requirements:**
   - Launch type: **AWS Fargate** · OS/Architecture: **Linux/X86_64**
   - CPU: **0.25 vCPU** · Memory: **0.5 GB**
   - Task role: *None*
   - Task execution role: `role-ecs-task-execution-workshop`
4. **Container – 1:**
   - Name: `corre-piura-<username>` · Essential: Yes
   - Image URI: `564102503701.dkr.ecr.us-east-2.amazonaws.com/corre-piura-<username>:v1`
   - Port: `3000` TCP HTTP
   - Environment variable: `APP_VERSION` = `v1`
5. **Logging → Amazon CloudWatch:**
   - `awslogs-group`: `/ecs/corre-piura-<username>`
   - `awslogs-region`: `us-east-2`
   - `awslogs-stream-prefix`: `ecs`
   - Elimina `awslogs-create-group` si aparece.
6. **Create**.

**CLI (alternativa):**
```bash
aws ecs register-task-definition \
  --family corre-piura-task-$IAM_USER \
  --requires-compatibilities FARGATE \
  --network-mode awsvpc \
  --cpu 256 --memory 512 \
  --execution-role-arn arn:aws:iam::$ACCOUNT_ID:role/role-ecs-task-execution-workshop \
  --container-definitions "[{
    \"name\": \"corre-piura-$IAM_USER\",
    \"image\": \"$ECR_URI:v1\",
    \"essential\": true,
    \"portMappings\": [{\"containerPort\": 3000, \"protocol\": \"tcp\", \"appProtocol\": \"http\"}],
    \"environment\": [{\"name\": \"APP_VERSION\", \"value\": \"v1\"}],
    \"logConfiguration\": {
      \"logDriver\": \"awslogs\",
      \"options\": {
        \"awslogs-group\": \"/ecs/corre-piura-$IAM_USER\",
        \"awslogs-region\": \"$AWS_REGION\",
        \"awslogs-stream-prefix\": \"ecs\"
      }
    }
  }]" \
  --region $AWS_REGION
```

![Task definition](images/ecs-04-taskdef.png)
<!-- TODO imagen: Task definition con los valores del workshop -->

---

## 9. Servicio de ECS

El servicio mantiene tu tarea corriendo. Si la tarea falla, la reinicia automáticamente.

**Consola:**
1. **ECS** → **Clusters** → `workshop-piura-<username>` → **Services** → **Create**.
2. Task definition: `corre-piura-task-<username>` · Revision: la última.
3. Service name: `corre-piura-service-<username>`.
4. Compute: **Launch type → FARGATE** · Platform: **LATEST**.
5. Deployment: **Replica** · Desired tasks: **1**.
6. Networking:
   - VPC: la **por defecto**
   - Subnets: las **3 subnets públicas**
   - Security group: quita `default`, elige **`workshop-piura-sg`**
   - Public IP: **Turned on** ⚠️
7. Load balancing: **None**.
8. **Create**.

**CLI (alternativa):**
```bash
# Obtener el ID del security group
SG_ID=$(aws ec2 describe-security-groups \
  --filters "Name=group-name,Values=workshop-piura-sg" \
  --region $AWS_REGION \
  --query 'SecurityGroups[0].GroupId' --output text)

# Obtener las subnets por defecto
SUBNETS=$(aws ec2 describe-subnets \
  --filters Name=defaultForAz,Values=true \
  --region $AWS_REGION \
  --query 'Subnets[].SubnetId' --output text | tr '\t' ',')

aws ecs create-service \
  --cluster workshop-piura-$IAM_USER \
  --service-name corre-piura-service-$IAM_USER \
  --task-definition corre-piura-task-$IAM_USER \
  --desired-count 1 \
  --launch-type FARGATE \
  --network-configuration "awsvpcConfiguration={subnets=[$SUBNETS],securityGroups=[$SG_ID],assignPublicIp=ENABLED}" \
  --region $AWS_REGION
```

En **2 a 4 minutos** el servicio mostrará **1/1 tasks running**. ⏳

![Crear servicio](images/ecs-05-service.png)
<!-- TODO imagen: servicio corre-piura-service-cherrera con 1/1 tasks running -->

---

## 10. Subir la imagen y jugar

Ahora que toda la infraestructura está lista, subimos la imagen y la tarea arranca automáticamente.

### 10.1 Construir la imagen para la nube

> ⚠️ Fargate corre en **x86_64 (amd64)**. Las Macs con Apple Silicon (M1–M4) producen imágenes **arm64** que fallan con `exec format error`. Siempre construye con `--platform linux/amd64`.

```bash
# Desde workshop-piura-ecs/app
docker build --platform linux/amd64 -t corre-piura:v1 .
```

### 10.2 Login en ECR y push

```bash
aws ecr get-login-password --region $AWS_REGION \
  | docker login --username AWS --password-stdin $ECR_REGISTRY

docker tag corre-piura:v1 $ECR_URI:v1
docker push $ECR_URI:v1
```

Debe aparecer `Login Succeeded` y luego las capas subiendo. ECS detecta la imagen automáticamente y lanza la tarea.

### 10.3 Obtener la IP pública

```bash
TASK_ARN=$(aws ecs list-tasks \
  --cluster workshop-piura-$IAM_USER \
  --region $AWS_REGION \
  --query 'taskArns[0]' --output text)

ENI=$(aws ecs describe-tasks \
  --cluster workshop-piura-$IAM_USER \
  --tasks $TASK_ARN --region $AWS_REGION \
  --query 'tasks[0].attachments[0].details[?name==`networkInterfaceId`].value' \
  --output text)

aws ec2 describe-network-interfaces \
  --network-interface-ids $ENI --region $AWS_REGION \
  --query 'NetworkInterfaces[0].Association.PublicIp' --output text
```

O desde la consola: **ECS → Clusters → `workshop-piura-<username>` → Tasks → abre la tarea → Public IP**.

### 10.4 Jugar 🎮

Abre **`http://<IP_PÚBLICA>:3000`** en el navegador (no https, el puerto es 3000).

```bash
curl http://<IP>:3000/health    # {"status":"ok"}
curl http://<IP>:3000/api/info  # hostname y versión
```

**Comparte tu URL** con quien tengas al lado y compitan. 🏆

> ⚠️ La IP cambia si la tarea se reinicia. Para el workshop es suficiente; en producción usarías un ALB con DNS fijo.

![Corre Piura en AWS](images/ecs-06-game.png)
<!-- TODO imagen: el juego abierto en http://<IP>:3000 -->

---

## 11. Amazon CloudWatch

CloudWatch recibe los logs de tu contenedor automáticamente. Aquí tienes tres cosas que puedes explorar:

### 11.1 Ver los logs en vivo

**Consola:** CloudWatch → Log groups → `/ecs/corre-piura-<username>` → abre el log stream → verás `server_started`, los `http_request` de cada recarga y un `game_over` cada vez que termina una partida.

**CLI:**
```bash
aws logs tail /ecs/corre-piura-$IAM_USER --follow --region $AWS_REGION
```

### 11.2 🏆 Ranking con Logs Insights

CloudWatch → **Logs Insights** → selecciona `/ecs/corre-piura-<username>` → rango **1h** → pega y ejecuta:

```sql
fields @timestamp, player, character, score, meters, mangos
| filter event = "game_over"
| sort score desc
| limit 10
```

### 11.3 Métricas del servicio

**ECS** → `workshop-piura-<username>` → `corre-piura-service-<username>` → pestaña **Health and metrics**: CPU y memoria en tiempo real.

> 💡 **Para el speaker:** CloudWatch merece una sesión propia. Con los estudiantes puedes mostrar: (1) cómo leer un log stream y filtrar por evento, (2) Logs Insights para hacer preguntas al log sin saber regex, (3) crear una alarma cuando CPU sube sobre 80%, y (4) armar un dashboard con el ranking y la CPU en la misma vista. Son 15–20 minutos que los estudiantes recuerdan porque ven sus propios datos en tiempo real.

---

## 12. Bonus: autocurarse y desplegar v2

### 12.1 Autocuración (self-healing)

**ECS** → cluster → **Tasks** → selecciona la tarea → **Stop**. En segundos ECS lanza una nueva. 💪 La nueva tarea tendrá una IP diferente.

### 12.2 Actualizar el juego (desplegar una nueva versión)

Cada vez que cambies algo del juego (por ejemplo en `public/game.js`) repites **los mismos 4 pasos**. Usa una etiqueta nueva en cada versión: `v2`, `v3`, `v4`… (nunca repitas una).

> 💡 **Si cerraste la terminal**, primero vuelve a ejecutar los comandos de la [sección 2](#2-variables-de-trabajo) (incluye `export AWS_PROFILE=workshop`) y, si pasaron horas, `aws login --profile workshop`.

**Paso 1 — Elige la versión nueva**

```bash
export TAG=v2          # la próxima vez: v3, v4...
```

**Paso 2 — Construir y subir la imagen** (desde `workshop-piura-ecs/app`)

```bash
docker build --platform linux/amd64 -t corre-piura:$TAG .

aws ecr get-login-password --region $AWS_REGION \
  | docker login --username AWS --password-stdin $ECR_REGISTRY

docker tag corre-piura:$TAG $ECR_URI:$TAG
docker push $ECR_URI:$TAG
```

**✅ Verifica:** el push termina con `digest: sha256:...`.

**Paso 3 — Crear una nueva revisión de la task definition con la imagen nueva**

```bash
aws ecs describe-task-definition \
  --task-definition corre-piura-task-$IAM_USER --region $AWS_REGION \
  --query 'taskDefinition.{family:family,networkMode:networkMode,requiresCompatibilities:requiresCompatibilities,cpu:cpu,memory:memory,executionRoleArn:executionRoleArn,containerDefinitions:containerDefinitions}' \
  --output json > task-def.json

# cambia la etiqueta de la imagen y APP_VERSION al nuevo $TAG
sed -e "s|\(corre-piura-$IAM_USER\):v[0-9]*|\1:$TAG|" \
    -e "s|\"value\": \"v[0-9]*\"|\"value\": \"$TAG\"|" \
    task-def.json > task-def-new.json

aws ecs register-task-definition --region $AWS_REGION \
  --cli-input-json file://task-def-new.json \
  --query 'taskDefinition.taskDefinitionArn' --output text
```

**✅ Verifica:** imprime un ARN que termina en `corre-piura-task-<username>:2` (el número de revisión sube en cada versión).

> 🖱️ **¿Prefieres la consola?** ECS → Task definitions → `corre-piura-task-<username>` → **Create new revision** → cambia el *Image URI* a `...:v2` y la variable `APP_VERSION` a `v2` → **Create**.

**Paso 4 — Actualizar el servicio y esperar**

```bash
aws ecs update-service --region $AWS_REGION \
  --cluster workshop-piura-$IAM_USER \
  --service corre-piura-service-$IAM_USER \
  --task-definition corre-piura-task-$IAM_USER \
  --force-new-deployment --query 'service.serviceName' --output text

aws ecs wait services-stable --region $AWS_REGION \
  --cluster workshop-piura-$IAM_USER \
  --services corre-piura-service-$IAM_USER
```

El comando `wait` termina cuando la tarea nueva ya está corriendo (1–3 minutos).

**Paso 5 — Obtener la nueva IP y jugar**

La tarea nueva tiene **otra IP pública**. Repite los comandos de la [sección 10.3](#103-obtener-la-ip-pública) y abre `http://<IP>:3000`. Haz recarga forzada (**Cmd/Ctrl + Shift + R**) para no ver la versión anterior en caché.

> 🔙 **¿Salió mal?** Vuelve a la versión anterior con `export TAG=v1` y repite los pasos 3 y 4: la imagen `v1` sigue guardada en ECR.

---

## 13. 🧹 Limpieza

> 💸 Fargate cobra por hora. Elimina todo al terminar.

**Opción A — CLI (más rápido):**

```bash
# 1. Eliminar el servicio
aws ecs update-service \
  --cluster workshop-piura-$IAM_USER \
  --service corre-piura-service-$IAM_USER \
  --desired-count 0 --region $AWS_REGION
aws ecs delete-service \
  --cluster workshop-piura-$IAM_USER \
  --service corre-piura-service-$IAM_USER \
  --force --region $AWS_REGION

# 2. Eliminar el cluster
aws ecs delete-cluster \
  --cluster workshop-piura-$IAM_USER \
  --region $AWS_REGION

# 3. Eliminar el repositorio ECR (con todas sus imágenes)
aws ecr delete-repository \
  --repository-name corre-piura-$IAM_USER \
  --force --region $AWS_REGION

# 4. Eliminar el log group
aws logs delete-log-group \
  --log-group-name /ecs/corre-piura-$IAM_USER \
  --region $AWS_REGION

# 5. Eliminar la task definition (desregistrar todas las revisiones)
for rev in $(aws ecs list-task-definitions \
  --family-prefix corre-piura-task-$IAM_USER \
  --region $AWS_REGION --query 'taskDefinitionArns[]' --output text); do
  aws ecs deregister-task-definition --task-definition $rev --region $AWS_REGION
done
```

> ℹ️ **No borres** el security group `workshop-piura-sg` ni el rol `role-ecs-task-execution-workshop`: son generales y los usan todos. El administrador los elimina al final del workshop.

**Opción B — Consola** (en este orden):

| # | Recurso | Dónde |
|---|---|---|
| 1 | Servicio `corre-piura-service-<username>` | ECS → cluster → Services → **Delete service** (marca *Force delete*) |
| 2 | Cluster `workshop-piura-<username>` | ECS → Clusters → **Delete cluster** |
| 3 | Repositorio ECR `corre-piura-<username>` | ECR → Repositories → **Delete** |
| 4 | Log group `/ecs/corre-piura-<username>` | CloudWatch → Log groups → **Delete** |
| 5 | Task definition | ECS → Task definitions → revisiones → **Deregister** → **Delete** |

---

## 14. Costos estimados

| Recurso | ≈ USD/hora |
|---|---|
| 1 tarea Fargate (0.25 vCPU, 0.5 GB) | ~0.012 |
| IPv4 pública | ~0.005 |
| ECR + CloudWatch Logs | ~0 |
| **Total** | **≈ USD 0.017/hora** |

Un workshop de 3 horas cuesta **≈ USD 0.05**. Si olvidas limpiar, son **≈ USD 12 al mes**.

---

## 15. Solución de problemas

| Síntoma | Causa probable | Solución |
|---|---|---|
| `exec format error` en la tarea | Imagen arm64 en Fargate x86_64 | Reconstruye con `--platform linux/amd64` |
| `CannotPullContainerError` | ECR vacío, IP pública desactivada o URI incorrecto | Verifica que hiciste push; revisa que Public IP esté activado y el URI exacto |
| `ResourceInitializationError ... logs` | Nombre del log group incorrecto | Verifica que en la task definition diga `/ecs/corre-piura-<username>` exacto |
| El navegador no carga | Puerto incorrecto o `https://` | Usa `http://<IP>:3000` exactamente |
| `AccessDenied` al crear un recurso | El nombre no termina en `-<username>` | El nombre del recurso debe terminar en `-<username>` |
| `AccessDenied` en la consola | Región incorrecta | Verifica que la consola diga **Ohio** arriba a la derecha |
| `no basic auth credentials` en `docker push` | Login expirado (caduca a las 12h) | Repite el paso de login en ECR |
| `AccessDeniedException ... iam:PassRole` al crear la task definition | Usaste otro rol | Usa exactamente `role-ecs-task-execution-workshop` (el rol general) |

---

## 16. 🏆 Sube tu juego al Dashboard

¡Tu juego ya está en la nube! Ahora muéstraselo a todos en el **Dashboard del workshop**:

### 👉 [Abrir el Dashboard — Corre Piura](http://workshop-piura-dashboard-564102503701.s3-website.us-east-2.amazonaws.com)

1. Obtén la URL de tu juego: `http://<IP-PÚBLICA>:3000` (la IP de la [sección 10.3](#103-obtener-la-ip-pública)).
2. Abre el Dashboard y completa el formulario **¡Agrega tu despliegue!**:
   - **Tu usuario IAM:** el mismo que usaste en el workshop (por ejemplo `cherrera`).
   - **URL de tu juego:** `http://<IP-PÚBLICA>:3000`
   - **Estado:** ⏳ *En Progreso* mientras terminas, ✅ *Terminado* cuando ya lo tengas funcionando.
3. Haz clic en **🎉 ¡Únete al leaderboard!** — ¡salen fuegos artificiales! 🎆
4. Entra a los juegos de tus compañeros y vota ❤️ el que más te guste.

**¿Te equivocaste o cambió tu IP?** (cambia cada vez que se crea una tarea nueva, por ejemplo después de [actualizar el juego](#122-actualizar-el-juego-desplegar-una-nueva-versión)): en tu tarjeta usa ✏️ para editar la URL o el estado y 🗑️ para borrarla.

> ⚠️ **No hagas la [limpieza (sección 13)](#13--limpieza) todavía.** Si borras tu servicio, el enlace de tu juego deja de funcionar y tus compañeros no podrán jugarlo ni votarlo. Primero participa en la votación y haz la limpieza al final.

---

## 🎉 ¡Lo lograste!

Llevaste una app **del código → al contenedor → a la nube**:

- ✅ Imagen publicada en **Amazon ECR**
- ✅ Contenedor corriendo en **Amazon ECS + Fargate**
- ✅ Logs en **Amazon CloudWatch**

**Siguientes pasos si quieres ir más lejos:** agregar un ALB con DNS fijo, HTTPS con ACM, auto scaling por CPU, CI/CD con GitHub Actions, o Infraestructura como Código con AWS CDK.

⬅️ [Parte 1 — Del código al contenedor](../workshop-piura-aws-docker-setup/README.md)

#AWSUserGroupPiura #AWSCommunity #AWS #Docker #Containers #AmazonECS
