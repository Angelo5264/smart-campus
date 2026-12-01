# SmartCampus — MVP Flask + Machine Learning

SmartCampus usa Flask y PostgreSQL 16 para importar registros anónimos de UCI 697, servir predicciones y conservar su historial. React y TypeScript consumen la API. Cuatro clasificadores scikit-learn estiman abandono y K-Means explora perfiles académicos. El stack anterior descrito en `SPEC.md` y `AGENTS.md` queda como antecedente.

Todos los resultados son **EXPERIMENTAL**, nunca `VALIDATED`. Apoyan revisión humana, no sanciones. El dataset reúne estudiantes de educación superior en Portugal. Los modelos no han sido validados para universidades peruanas.

```mermaid
flowchart LR
  UCI[UCI 697] --> CSV[CSV y auditoría]
  CSV --> Import[Importación idempotente]
  Import --> DB[(PostgreSQL 16)]
  CSV --> Train[Entrenamiento offline]
  Train --> Models[Pipelines Joblib y metadatos]
  Client[React + TypeScript / Nginx] --> API[Flask Blueprints]
  Models --> API
  API --> DB
```

## Arranque reproducible con Docker

Requisitos: Docker Engine, Docker Compose v2, acceso a Internet para imágenes, dependencias y UCI. Puertos locales 5173, 5000 y 55432 libres. Ejecute desde la raíz del repositorio.

```bash
test -f .env || cp .env.example .env
# Si acaba de crear .env, reemplace ambas apariciones de replace-with-local-password.
# Use una contraseña local aleatoria alfanumérica (evita escapes en URL).
docker compose up --build -d
docker compose exec api flask --app run init-db
# Solo si todavía falta el CSV de UCI 697.
docker compose exec api python -m ml.download_dataset
docker compose exec api flask --app run import-dataset
# Solo si no existe ml/artifacts/random_forest.json.
docker compose exec api python -m ml.train_classifier --publish-random-forest
docker compose exec api python -m ml.train_classifier --model all
# Solo si todavía falta el artefacto K-Means.
docker compose exec api python -m ml.train_clustering
docker compose restart api
curl -fsS http://localhost:5000/api/v1/health
```

Los comandos de inicialización y entrenamiento son explícitos: la API no descarga datos ni reentrena al recibir peticiones. `up` inicia PostgreSQL, Flask y Nginx; el resto prepara el dataset y los artefactos. Repetir la importación del mismo CSV inserta cero filas. Una fuente modificada exige otra base, evitando duplicar la cohorte silenciosamente. Las claves internas combinan SHA-256 del CSV y posición original; los IDs de la API no son identificadores institucionales.

Datos y modelos quedan en `data/` y `ml/artifacts/`, montados en los contenedores y excluidos de Git; la base usa un volumen persistente. Tras reentrenar reinicie la API: cada proceso cachea los artefactos. Cargue únicamente artefactos joblib creados por estos scripts y con las mismas dependencias. `docker compose down` detiene la demo y conserva la base.


## Interfaz web — Entregas D y E

Abra **http://localhost:5173/dashboard** después de `docker compose up --build -d` y de preparar los datos/modelos. Incluye dashboard, filtros académicos combinables, ficha con 36 variables, selector de clasificador, comparación de predicciones, evaluación de clasificadores y perfiles K-Means. La interfaz consume la API existente y muestra resultados experimentales sin inferir datos adicionales. La Entrega E mejora `/students/:id` con notas semestrales sobre 20, evolución, actividad curricular, atributos desplegables y semáforo predictivo con persistencia.

Para desarrollar sin el contenedor web:

```bash
docker compose stop web
docker compose up -d db api
cd frontend
npm install
npm run dev
```

Requiere Node.js 24. La variable `VITE_API_BASE_URL` usa `/api/v1` por defecto; Vite y Nginx resuelven el proxy hacia Flask. La web se publica únicamente en loopback. Consulte [frontend/README.md](frontend/README.md) para arquitectura, pruebas y límites.

## Desarrollo local del backend

Python 3.11+ y PostgreSQL 16. Cree `.env` como arriba, con `DATABASE_URL` apuntando a su PostgreSQL local (puerto publicado 55432, configurable con POSTGRES_PORT).

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
docker compose up -d db
flask --app run init-db
# Solo si falta data/raw/students.csv.
python -m ml.download_dataset
flask --app run import-dataset
# Solo si falta el Random Forest activo.
python -m ml.train_classifier --publish-random-forest
python -m ml.train_classifier --model all
# Solo si falta K-Means.
python -m ml.train_clustering
python run.py
```

## API

Base: `http://localhost:5000/api/v1`. JSON; sin autenticación para esta demo local. CORS limitado a `CORS_ORIGINS`; no es un mecanismo de autenticación. Listados devuelven solo IDs; el detalle contiene los atributos públicos del dataset, sin nombres, teléfonos ni información institucional inventada.

| Método | Ruta | Resultado |
|---|---|---|
| GET | `/health` | Estado y conexión SQL |
| GET | `/students?page=1&per_page=20` | IDs paginados y filtros de disponibilidad; máximo 100 |
| GET | `/students/{id}` | 36 variables y etiqueta observada, separada de predicciones |
| POST | `/predictions` | Clasifica por ID o variables, persiste y devuelve el semáforo de Flask. `model` es opcional |
| GET | `/predictions/{student_id}` | Última predicción. Acepta `?model=...` |
| GET | `/predictions/{student_id}/history` | Historial descendente por fecha e ID. Acepta `?model=...&page=1&per_page=20` |
| POST | `/predictions/compare` | Calcula y guarda cuatro resultados independientes para el mismo estudiante |
| POST | `/clusters/predict` | Asignación persistida, sin semáforo |
| GET | `/clusters` | Estadísticas de los perfiles del entrenamiento |
| GET | `/analytics/summary` | Conteos y distribución de etiquetas observadas |
| GET | `/models/metrics` | Métricas, versiones, columnas y esquema de los artefactos activos |
| GET | `/models/comparison` | Evaluación supervisada común, con el Random Forest de referencia |

Los POST de predicción individual y clustering aceptan `{"student_id": 1}` o `{"features": {...}}` con las 36 columnas originales. En `/predictions`, el campo opcional `model` admite `random_forest` (predeterminado), `logistic_regression`, `decision_tree` y `gradient_boosting`. El POST de comparación recibe exclusivamente `student_id`. Nunca incluya `Target` dentro de `features`. Use el detalle como plantilla exacta (incluye nombres originales como `Nacionality`). Se rechazan columnas faltantes/extra, nulos, booleanos, números no finitos, fracciones en campos enteros y valores fuera del rango de esta demo. No se imputan datos académicos. Para datos fuera de distribución se requiere revisar el esquema y revalidar el modelo.

```bash
curl -fsS 'http://localhost:5000/api/v1/students?per_page=2'
curl -fsS 'http://localhost:5000/api/v1/students?academic_data=complete&semester_availability=both&evaluation_status=with&evaluation_semester=first'
curl -fsS http://localhost:5000/api/v1/students/1
curl -fsS -X POST http://localhost:5000/api/v1/predictions \
  -H 'Content-Type: application/json' -d '{"student_id":1,"model":"logistic_regression"}'
curl -fsS 'http://localhost:5000/api/v1/predictions/1?model=logistic_regression'
curl -fsS 'http://localhost:5000/api/v1/predictions/1/history?per_page=20'
curl -fsS -X POST http://localhost:5000/api/v1/predictions/compare \
  -H 'Content-Type: application/json' -d '{"student_id":1}'
curl -fsS http://localhost:5000/api/v1/models/comparison
curl -fsS -X POST http://localhost:5000/api/v1/clusters/predict \
  -H 'Content-Type: application/json' -d '{"student_id":1}'
curl -fsS http://localhost:5000/api/v1/clusters
curl -fsS http://localhost:5000/api/v1/analytics/summary
curl -fsS http://localhost:5000/api/v1/models/metrics
```

### Respuestas de clasificación y comparación

Ejemplo abreviado de una predicción guardada en la verificación local:

```json
{
  "student_id": 1,
  "model": "logistic_regression",
  "model_version": "20261201T005350977390Z-4b15c8e0",
  "predicted_class": 1,
  "predicted_label": "Dropout",
  "dropout_probability": 0.7238540360104577,
  "risk_level": "HIGH",
  "prediction_mode": "EXPERIMENTAL",
  "created_at": "2026-12-01T01:00:51.173379+00:00"
}
```

- El GET de última predicción sin parámetro devuelve el registro más reciente de cualquier clasificador. Los registros históricos pueden carecer de `predicted_class` y `predicted_label`. El historial devuelve `items`, `page`, `per_page` y `has_next`.
- El POST de comparación devuelve `student_id` y un arreglo `predictions` con cuatro respuestas completas y sus IDs. Un fallo de inferencia devuelve HTTP 503 y conserva el historial anterior.
- La respuesta de métricas activas usa las claves de los cinco modelos. Un clasificador nuevo ausente figura con valor JSON `null`. La consulta sin parámetros conserva HTTP 503 si falta Random Forest activo o K-Means. Con `?availability=partial`, cualquier artefacto ausente figura como `null`.
- La comparación de métricas devuelve `models`, `comparable`, `split`, `positive_class`, `priority_metrics`, `random_forest_source` y `timing_scope`. Los valores de `models` incluyen versiones, hiperparámetros, validación cruzada, curvas ROC e interpretabilidad. `comparable` requiere cuatro artefactos de evaluación alineados por dataset, partición, clase positiva y variables.

### Filtros de disponibilidad académica

`GET /students` conserva su contrato de listado y admite estos parámetros opcionales. Los filtros se aplican en PostgreSQL antes de paginar; `academic_summary` siempre resume la cohorte completa, no solo el resultado filtrado.

| Parámetro | Valores |
|---|---|
| `academic_data` | `all`, `complete`, `partial`, `none` |
| `semester_availability` | `all`, `first_only`, `second_only`, `both`, `none` |
| `evaluation_status`, `approval_status` | `all`, `with`, `without`, `zero`, `unknown` |
| `evaluation_semester`, `approval_semester` | `any`, `first`, `second` |

La disponibilidad usa las ocho variables curriculares reales: matriculadas, aprobadas, evaluaciones y nota de cada semestre. Un número, incluido `0`, está disponible; `NULL`, clave ausente, valor vacío, texto o booleano no lo están. `complete` requiere los ocho números, `partial` entre uno y siete y `none` ninguno. Un semestre está disponible si al menos uno de sus cuatro campos es numérico. Los estados «con» evalúan al menos un conteo positivo en el semestre elegido; «sin» significa que no hay positivos, `zero` exige ceros conocidos en todos los campos seleccionados y `unknown` señala algún campo no disponible. Estos criterios describen registros, no la etapa académica.

POST exitoso: 201; entrada inválida: 400; tipo de contenido incorrecto: 415; inexistente/sin predicción: 404; base o modelo no disponible: 503. Errores JSON con `error.code` y `error.message`. Sin modelo no se fabrican probabilidades. Fechas ISO 8601 UTC. Modelo/versión y métricas se registran en `model_runs` en la primera inferencia de esa versión; predicciones y clusters guardan esa referencia, resultado y fecha. La relación con `model_runs` distingue algoritmo y versión. Cada cálculo agrega registros y conserva el historial existente, sin cambios de esquema.

Semáforo provisional: `LOW` si p < 0.30; `MEDIUM` si 0.30 ≤ p < 0.70; `HIGH` si p ≥ 0.70. Configure `RISK_LOW_THRESHOLD` y `RISK_HIGH_THRESHOLD`. Estos umbrales no son criterios científicos ni institucionales validados; las métricas del clasificador usan su decisión binaria estándar, no el semáforo.

## Dataset y evaluación

Fuente única: [Predict Students' Dropout and Academic Success, UCI 697](https://archive.ics.uci.edu/dataset/697/predict), Realinho, Vieira Martins, Machado y Baptista (2021), [DOI 10.24432/C5MC89](https://doi.org/10.24432/C5MC89), licencia CC BY 4.0. Procede de educación superior portuguesa. El objetivo observado corresponde al resultado al final de la duración normal del curso.

`python -m ml.download_dataset` usa `fetch_ucirepo(id=697)` y guarda columnas, tipos, faltantes, duplicados y distribución en `data/raw/audit.json`, además del diccionario original en `variables.json`. La descarga verificada contiene 4,424 filas, 36 entradas, cero duplicados y cero faltantes; 1,421 Dropout, 794 Enrolled y 2,209 Graduate. No contiene asistencia diaria, eventos LMS, teléfonos ni identidad institucional.

**Cohorte supervisada.** Dropout = 1, Graduate = 0. Se excluyen 794 Enrolled y se eliminan vectores de entrada duplicados antes de estratificar. Los cuatro modelos comparten la partición original 80/20 con semilla 42 y el mismo orden de filas (2,904 entrenamiento, 726 prueba). `split.id` identifica el hash del CSV y las posiciones ordenadas de ambos conjuntos. Se usan las 36 variables originales, excluyendo `Target` e identificadores de importación. Los nulos se rechazan y el cero numérico conserva su valor. Las notas retienen sus escalas en el CSV y la API.

**Ajuste.** `ml/preprocess.py` documenta los 17 campos categóricos codificados mediante one-hot. Random Forest y regresión logística también aplican StandardScaler a las entradas numéricas. El árbol y Gradient Boosting usan las escalas originales. Cada fold ajusta sus transformadores solo con su entrenamiento. Se usa validación cruzada estratificada de cinco particiones para elegir por F1 antes de medir el holdout. Random Forest mantiene sus 200 árboles y balanceo original. La regresión logística evalúa pesos balanceados y uniformes, con un máximo de 3,000 iteraciones. El árbol busca profundidad 3, 5 u 8 y mínimo 10, 25 o 50 ejemplos por hoja. Gradient Boosting busca 80 o 150 estimadores, tasa 0.05 o 0.1, y profundidad 2 o 3.

**Interpretación.** Los coeficientes corresponden a la asociación en las variables transformadas. Las importancias corresponden a reducción de impureza en los modelos de árboles. Se conserva el signo de los coeficientes y se publica una vista reducida del árbol con profundidad y número de nodos totales. Ninguna de esas medidas demuestra causalidad.

**K-Means:** 12 variables curriculares de ambos semestres, `Course` (one-hot) y `Admission grade`; escalado de variables numéricas. Sin Target ni selección basada en etiquetas. Evalúa K=2…6 con silueta sobre muestra reproducible de hasta 1,500 registros, `n_init=10`; conserva el mayor valor. Las medias y frecuencias por curso describen los grupos. Es una evaluación interna exploratoria, sin validación externa ni garantía de estabilidad; los números de cluster son arbitrarios y pueden cambiar entre versiones.

### Entrenar o evaluar un algoritmo

Ejecute desde la raíz, con el CSV UCI 697 disponible. También puede anteponer `docker compose exec api` a los comandos Python.

```bash
python -m ml.train_classifier --model logistic_regression
python -m ml.train_classifier --model decision_tree
python -m ml.train_classifier --model gradient_boosting
python -m ml.train_classifier --model random_forest
python -m ml.train_clustering
python -m ml.train_classifier --model all
python -m ml.train_classifier --model logistic_regression --evaluate-only
python -m ml.train_classifier --model all --evaluate-only
```

El entrenamiento crea un JSON y un Joblib versionado con el Pipeline completo en `ml/artifacts/`. El Random Forest de evaluación se guarda en `ml/artifacts/comparison/`. La API de predicción sigue usando el Random Forest activo de `ml/artifacts/`. `--publish-random-forest` sirve para inicializar un directorio sin ese modelo y devuelve error si ya existe. `--evaluate-only` verifica la partición y mide el pipeline guardado sin ajustarlo. Reinicie Flask tras actualizar artefactos activos para recargarlos.

### Evaluación verificada

| Algoritmo | Accuracy | Precision | Recall | F1 | ROC-AUC | FP | FN | Ajuste final (s) | Inferencia (ms/fila) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Random Forest de referencia | 0.92149 | 0.92830 | 0.86620 | 0.89617 | 0.97108 | 19 | 38 | 0.701 | 0.145 |
| Regresión logística | 0.92011 | 0.86688 | 0.94014 | 0.90203 | 0.97574 | 41 | 17 | 0.135 | 0.035 |
| Árbol de decisión | 0.89532 | 0.92975 | 0.79225 | 0.85551 | 0.92888 | 17 | 59 | 0.037 | 0.025 |
| Gradient Boosting | 0.92700 | 0.91398 | 0.89789 | 0.90586 | 0.97574 | 24 | 29 | 2.045 | 0.030 |

La regresión logística detectó 267 de los 284 abandonos, con 41 falsos positivos sobre 442 graduados. Gradient Boosting detectó 255, con 24 falsos positivos, y obtuvo el mayor F1. La inferencia cronometra `predict` y `predict_proba` sobre todo el lote, con preprocesamiento incluido. Los tiempos dependen del equipo. La [evaluación versionada](reports/supervised_comparison.json) incluye matrices completas, hiperparámetros y los resultados por fold del candidato seleccionado. Los JSON de artefactos tienen los resultados de todos los candidatos y las curvas ROC. El K-Means activo tiene dos grupos de 4,144 y 280 registros, con silueta 0.54866.

**Límites.** Estos modelos experimentales usan indicadores del segundo semestre. Requieren que ese semestre esté disponible y no sirven como alerta al ingreso. La población académica es portuguesa y los modelos no han sido validados para universidades peruanas. Las probabilidades sin calibrar describen Dropout vs Graduate y pueden diferir entre algoritmos para un mismo perfil. Las inferencias sobre registros del CSV son una demostración que puede incluir casos del entrenamiento. Faltan validación temporal e institucional, calibración y evaluación de sesgos antes de un piloto.

## Pruebas

```bash
# Unitarias y flujo completo con SQLite aislado; exige dataset/modelos para no omitir integración.
pytest -q
# Integración real con PostgreSQL: crea y elimina un esquema de prueba independiente.
docker compose exec api sh -c 'TEST_DATABASE_URL="$DATABASE_URL" pytest -q'
# Compilación Python
docker compose exec api python -m compileall -q app ml run.py tests
```

Las pruebas de inferencia requieren el CSV y los artefactos de evaluación y despliegue. La suite PostgreSQL crea y elimina exclusivamente esquemas de prueba de nombre generado. Las pruebas de navegador requieren Flask y React en ejecución con 4,424 estudiantes importados. Use una base de pruebas porque crean predicciones y asignaciones.

```bash
npm test --prefix frontend
npm run build --prefix frontend
cd frontend
npx playwright install chromium
npm run test:e2e
```

Verificación HTTP adicional desde la raíz:

```bash
python scripts/smoke.py
```

Consulte [PROGRESS.md](PROGRESS.md) para los resultados de la ejecución. La aplicación está configurada para demostración local. Autenticación, roles, LMS, push e intervenciones quedan fuera de esta entrega.
