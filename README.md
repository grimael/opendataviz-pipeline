# OpenDataViz

**Un observatoire de données pour les 54 pays africains.** Le catalogue vérifié sur `main` couvre **88 indicateurs issus de 10 sources** en économie, santé, éducation et infrastructure. Le pipeline Python normalise les séries, impute certaines lacunes et produit des projections pour les indicateurs éligibles. Les données sont accessibles dans le dashboard Astro, via l’API REST et dans le Copilote.

Par **Grimael** — [GitHub](https://github.com/grimael) · [LinkedIn](https://linkedin.com/in/grimael)

[![Python 3.12+](https://img.shields.io/badge/python-3.12+-blue.svg)](https://python.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

---

## Aperçu de la Plateforme

| Vue d'ensemble (Globe 3D & Cartographie) | API REST & Banque de Données (Passerelle 3D) |
|---|---|
| ![Accueil OpenDataViz avec globe 3D interactif et cartographie continentale](docs/screenshots/overview.png) | ![Centre Unifié API REST et Banque de Données multi-formats](docs/screenshots/data.png) |

| Studio d'Analyse (Tenseur Multidimensionnel 3D) | Gouvernance & Méthodologie (Pipeline 3D) |
|---|---|
| ![Atelier d'exploration multidimensionnelle avec matrice 3D](docs/screenshots/statistiques.png) | ![Architecture de données et pipeline de confiance de bout en bout](docs/screenshots/api-docs.png) |

**Copilote IA Conversationnel Plein Écran** — Ancré sur l'entrepôt DuckDB avec Orbe holographique 3D réactif :

![Copilote IA OpenDataViz avec interface plein écran et orbe 3D](docs/screenshots/assistant.png)

| Navigation Mobile Responsive | Fiche & Analyse par Pôle |
|---|---|
| <img src="docs/screenshots/mobile-navigation.png" alt="Navigation mobile fluide et responsive avec stickers 3D" width="340"> | ![Analyse détaillée par pôle thématique](docs/screenshots/pole-economy.png) |

---

## Sommaire

- [Fonctionnalités](#fonctionnalités)
- [Architecture](#architecture)
- [Couverture des données](#couverture-des-données)
- [Démarrage rapide](#démarrage-rapide)
- [Déploiement](#déploiement)
- [Le dashboard](#le-dashboard)
- [L'API](#lapi)
- [L'assistant conversationnel](#lassistant-conversationnel)
- [Sécurité](#sécurité)
- [Structure du projet](#structure-du-projet)
- [Modèle dimensionnel](#modèle-dimensionnel)
- [Accès aux données](#accès-aux-données)
- [Qualité des données](#qualité-des-données)
- [Ingestion Phase 1](#ingestion-phase-1)
- [Tests](#tests)
- [Stack technique](#stack-technique)
- [Auteur](#auteur)

## Fonctionnalités

| Fonctionnalité | Description |
|---|---|
| Pipeline ETL | Charge les séries de dix fournisseurs via leurs API ou téléchargements officiels et les normalise dans DuckDB |
| Modèle en étoile | Modèle dimensionnel dans DuckDB (table de faits + 3 dimensions + projections) |
| Imputation ML | Imputation multivariée KNN / itérative, entièrement flaguée et auditable |
| Projections | Prévisions à 5 ans par sélection déterministe entre quatre modèles, backtest rolling-origin, filtre de fiabilité et garde-fou de plausibilité vérifié sur chaque point de l’horizon |
| Qualité des données | Score automatisé sur complétude, validité, fraîcheur + transparence sur l'imputation |
| API REST | Service FastAPI, doc Swagger, limitation de débit, export CSV / Excel / Stata / SPSS / Parquet |
| Dashboard | Astro + Chart.js, design en bento-grid, 4 pages pôle + une vue d'ensemble globale |
| Statistiques Avancées | Un véritable atelier statistique dans le navigateur : distributions, corrélations, comparaisons, tendances, classements sur 8 types de graphiques |
| Onglet Données | Catalogue filtrable par pôle et par source, aperçu des séries et téléchargements |
| Assistant IA | Agent conversationnel (Groq/Gemini) ancré dans l'entrepôt de données via function calling — chaque chiffre qu'il donne est récupéré en direct, jamais rappelé de la mémoire du modèle |
| Rafraîchissement quotidien | Un cron GitHub Actions relance tout le pipeline chaque matin |

## Architecture

```
┌────────────────────────┐
│   Dix sources          │  API et téléchargements officiels
└──────────┬─────────────┘
           │ Extraction (httpx + retry)
           ▼
┌────────────────────────┐
│  Transformation (Python)│  Nettoyage, enrichissement, calcul YoY
└──────────┬─────────────┘
           │ Chargement
           ▼
┌────────────────────────┐
│   Entrepôt DuckDB       │  Modèle en étoile : fact_indicators + 3 dims + projections
└──────────┬─────────────┘
           │
     ┌─────┴─────┐
     ▼           ▼
┌─────────┐  ┌───────────┐
│ Imputer │  │ Projeter  │  KNN / Itérative        sélection multi-modèle, horizon 5 ans
│ (ML)    │  │ (ML)      │
└─────────┘  └───────────┘
           │
           ▼
┌────────────────────────┐      ┌──────────────────────────────┐
│  Qualité + Export       │─────▶│   FastAPI (api/)              │  REST + Swagger, CORS restreint,
└──────────┬─────────────┘      │   rate-limited, /agent/chat   │  connexion DuckDB read-only/requête
           │                    └──────────────┬────────────────┘
           ▼                                   │ tous les téléchargements + requêtes IA
┌────────────────────────┐      ┌──────────────▼────────────────┐
│  Dashboard Astro         │◄────▶│  Onglet Données + Assistant IA │
│  (dashboard/, statique)   │      │  (parcourir, exporter, poser des questions)│
└────────────────────────┘      └──────────────────────────────┘
```

En développement, le serveur Vite du dashboard fait proxy de `/api/*` (et `/openapi.json`) vers le processus FastAPI sur `localhost:8000` : le navigateur ne parle donc qu'à une seule origine (`localhost:4321`) — voir `dashboard/astro.config.mjs`.

## Couverture des données

**88 indicateurs publiés** dans 4 pôles · **54 pays** · **10 sources**. La couverture par pays et par année varie selon l’indicateur et son fournisseur.

Banque mondiale (WDI), FMI (WEO), UNICEF, ILOSTAT, FAOSTAT, OMS, UIT, UNESCO (ISU), UN Comtrade et Banque africaine de développement (IATI).

| Pôle | Exemples |
|---|---|
| Économie | PIB, PIB/habitant PPA, inflation, GINI, dette extérieure, taux de change, dette publique |
| Santé | Espérance de vie, dépenses de santé, mortalité infantile/maternelle, prévalence VIH, immunisation |
| Éducation | Taux de scolarisation (primaire/secondaire/tertiaire), alphabétisation, dépenses d'éducation, ratio élèves/enseignant |
| Infrastructure | Accès à l'électricité, utilisateurs internet, eau/assainissement, mobile/haut débit, routes pavées |

Le catalogue publié est disponible dans `dashboard/public/data/indicators.json` et via `GET /indicators`. Le dashboard calcule ses compteurs à partir des fichiers exportés. Les liens de source ouvrent le catalogue avec le filtre correspondant.

## Démarrage rapide

### Prérequis
- Python 3.12+
- Node.js 22+ (pour le dashboard)

### 1. Pipeline

```bash
pip install -r requirements.txt

# Tout exécuter : extraction → transformation → chargement → imputation → projection → qualité → export
python -m pipeline.main all

# Ou étape par étape
python -m pipeline.main pipeline   # ETL seul
python -m pipeline.main impute     # Imputation ML seule
python -m pipeline.main project    # Projections 5 ans seules
python -m pipeline.main quality    # Vérifications qualité seules
python -m pipeline.main export     # Export JSON pour le dashboard seul
```

> **Base antérieure à CS-01c** — La migration qui ajoute la colonne `projections.is_plausible` est appliquée par l’étape de projection. Avant d’exécuter un export seul sur une telle base, lancer :
>
> ```bash
> python -m pipeline.main project
> python -m pipeline.main export
> ```
>
> `export` ouvre l’entrepôt en lecture seule et ne peut pas appliquer cette migration. Le chemin nominal `python -m pipeline.main all` exécute déjà les étapes dans le bon ordre.

Cela remplit `data/warehouse.duckdb` et les fichiers JSON que le dashboard lit depuis `dashboard/public/data/`.

### 2. API

```bash
uvicorn api.main:app --reload
# Swagger UI sur http://localhost:8000/docs
```

Ou via Docker (utile si l'installation native des dépendances compilées de FastAPI est bloquée par une politique de contrôle applicatif au niveau OS) :

```bash
docker build -f api/Dockerfile -t opendataviz-api .
docker run -d -p 8000:8000 -v "$(pwd)/data:/app/data" -v "$(pwd)/dashboard/public/data:/app/dashboard/data" opendataviz-api
```

### 3. Dashboard

```bash
cd dashboard
npm install
npm run dev      # http://localhost:4321
npm run build    # sortie statique dans dashboard/dist/
```

Lance l'API et le dashboard ensemble — pas besoin d'ouvrir deux ports manuellement ni de gérer le CORS en dev, le proxy s'en occupe.

### 4. Assistant conversationnel (optionnel)

L'onglet Assistant IA (`/assistant/`) a besoin d'une clé LLM. Copie `.env.example` vers `.env` à la racine du dépôt et renseigne l'une de ces clés :

```bash
GROQ_API_KEY=...    # https://console.groq.com/keys
GEMINI_API_KEY=...  # https://aistudio.google.com/apikey
```

Les deux passent par leurs endpoints compatibles OpenAI (`api/llm.py`), donc changer de fournisseur revient juste à modifier `LLM_PROVIDER=groq|gemini` dans `.env` — sans toucher au code. Modèles par défaut : `openai/gpt-oss-120b` (Groq), `gemini-3.6-flash` (Gemini) — surcharge possible avec `LLM_MODEL` si un fournisseur retire son modèle par défaut. Sans clé configurée, tout le reste du dashboard fonctionne normalement ; seul `/agent/chat` renvoie un 503 expliquant ce qui manque.

## Déploiement

Guide complet, pas à pas, pour déployer l'API et le dashboard gratuitement sur Render : **[DEPLOY.md](DEPLOY.md)**.

## Le dashboard

Astro 5 + Tailwind CSS v4, généré statiquement (aucun rendu côté serveur à l'exécution — chaque page est du HTML pré-généré qui s'hydrate avec un peu de TypeScript vanilla par page). Voir `dashboard/README.md` pour le détail page par page, les tokens de design et le workflow de dev.

Depuis **Overview** (`/`), la recherche et la carte ouvrent directement l’une des **54 fiches pays** (`/country/{ISO3}/`). Chaque fiche rassemble les scores, l’analyse avec filtres, la comparaison avec un autre pays et les valeurs annuelles. Les anciens liens `/explorer/` mènent à la fiche si un pays est indiqué et à la carte dans les autres cas. Le catalogue (`/data/`), l’atelier statistique (`/statistiques/`), la Méthodologie (`/resources/`), le Copilote (`/assistant/`) et l’API Marketplace (`/marketplace/`) restent accessibles séparément.

## L'API

FastAPI, documentée en direct sur `/docs` (Swagger) et `/redoc`. Chaque route lit via une connexion DuckDB en lecture seule, ouverte par requête (`api/db.py`) — l'API ne détient jamais de verrou d'écriture qui pourrait entrer en collision avec le cron ETL nocturne.

| Route | Rôle |
|---|---|
| `GET /indicators` | Liste les indicateurs ayant des données, groupés par pôle, avec leur source |
| `GET /countries` | Liste les 54 pays avec métadonnées région/revenu |
| `GET /data/{indicator}` | Série complète observée + imputée pour un indicateur |
| `GET /projections/{indicator}` | Projections disponibles pour un indicateur ; `reliable_only=true` limite la réponse aux lignes fiables ; chaque point expose `is_plausible` |
| `GET /v1/countries/{iso3}/intelligence` | Digital twin pays : scores économie/santé/éducation/infrastructures, couverture observée, valeurs clés, rangs régionaux et projections fiables |
| `POST /v1/copilot/ask` | Copilote ancré sur l'entrepôt : réponse, citations, outils utilisés et intention détectée |
| `GET /v1/meta` | Métadonnées publiques : couverture, version, catalogue d'endpoints et paliers |
| `GET /export/bundle?indicators=A,B` | Export groupé de plusieurs indicateurs en CSV, Excel ou Parquet (scope observé/complet) |
| `GET /export/{indicator}` | Téléchargement d'un indicateur en CSV / Excel / Stata / SPSS / Parquet |
| `GET /health` | Connectivité de l'entrepôt, comptes de lignes, dernier score qualité et état de configuration du LLM |
| `POST /agent/chat` | Assistant conversationnel complet (LLM + 18 outils, réponse sourcée) |
| `POST /agent/chat/stream` | Même agent, diffusé en Server-Sent Events (texte + outils + citations + graphiques) |

### Copilote (LangGraph)

Le copilote (`api/copilot.py`) est un graphe LangGraph déterministe :

1. `classify` — détecte les pays (noms/ISO3), l'indicateur et l'intention (profil, valeur, comparaison, projection, classement, aide) ;
2. `collect` — interroge l'entrepôt (dernières valeurs, scores, projections fiables) ;
3. `answer` — compose une réponse avec la provenance de la série ou du modèle utilisé.

```bash
curl -X POST "$API_BASE_URL/v1/copilot/ask" \
  -H "Content-Type: application/json" \
  -d '{"question": "Compare le Kenya et le Nigeria"}'
```

La réponse expose `answer`, `citations`, `tools_used`, `intent` et `mode`
(`deterministic`). Voir la section « L'assistant conversationnel » ci-dessous
pour l'agent LLM qui sert de cerveau principal.

Tous les paramètres de requête qui sélectionnent un format, un scope ou un pôle sont validés par FastAPI lui-même via une regex/enum fixe (`Query(pattern=...)`), et chaque requête SQL de chaque route est paramétrée — aucune requête construite par concaténation n'inclut jamais directement une valeur fournie par le client.

## L'assistant conversationnel

`POST /agent/chat` (et sa variante streaming `POST /agent/chat/stream`) ancre un LLM (Groq ou Gemini, function calling compatible OpenAI) dans l'entrepôt de données en direct. L'agent est le **cerveau principal** de l'interface : le copilote déterministe `/v1/copilot/ask` ne sert plus que de repli lorsque le fournisseur LLM est indisponible.

L'agent dispose de **18 outils** (`api/agent_tools.py`) :

- **Catalogue** : lister indicateurs et pays.
- **Séries** : série temporelle, classement, comparaison de pays, fiche pays, digital twin (scores percentiles, rangs, projections fiables).
- **Projections** : projections backtestées jugées fiables, avec méthode, MASE et année de base.
- **Analyse** : croissance et CAGR, agrégats régionaux (moyenne/médiane/somme/min/max), corrélation de Pearson entre deux indicateurs, détection d'outliers (z-score), top movers entre deux années.
- **Qualité** : couverture observée vs imputée par pays, par indicateur ou par pôle, et score qualité global.
- **Visuels** : `make_chart` génère une spec de graphique (courbe, barres, nuage de points) rendue dans la conversation, exportable en PNG et CSV.
- **Documentation (RAG)** : `search_documentation` retrouve les passages pertinents du README, de SECURITY.md, de DEPLOY.md et de l'audit (méthodologie, imputation, projections, qualité, sécurité) via un index BM25 local — aucun service d'embeddings ni appel réseau.
- **SQL garde-fou** : `run_sql` exécute une requête SELECT en lecture seule sur les seules tables de l'entrepôt, sans commentaire, sans instruction multiple, sans fonction fichier, avec un plafond de 200 lignes (`api/sql_guard.py`).

Chaque chiffre est récupéré en direct et étiqueté observé / imputé / projeté, jamais rappelé des données d'entraînement du modèle. La réponse inclut les **citations** des sources réellement interrogées et, le cas échéant, les **specs de graphiques** (`charts`). Le streaming SSE émet des événements `delta` (texte), `tool` (outil exécuté), `done` (citations + journal d'outils + graphiques) et `error`. Un plafond strict (`MAX_TOOL_ROUNDS = 6`, `max_tokens = 2200`) empêche toute boucle incontrôlée, et les échecs fournisseur (limite de débit, clé invalide, timeout) sont traduits en messages courts en français plutôt que de laisser fuir le corps brut de l'erreur du fournisseur.

Côté navigateur, l'ordre de repli est : streaming de l'agent → agent non-streaming → copilote déterministe. L'interface affiche les outils utilisés, les sources et des suggestions de suivi.

## Sécurité

Ce projet a fait l'objet d'une revue de sécurité dédiée ; voir **[SECURITY.md](SECURITY.md)** pour l'audit complet — ce qui a été vérifié, ce qui a été trouvé, et comment chaque point a été corrigé (restriction CORS, limitation de débit par endpoint, limites de taille de requête, absence de fuite d'exceptions brutes, en-têtes de sécurité, garanties de paramétrage SQL). En bref : pour signaler un problème suspecté, ouvre une issue GitHub avec une reproduction claire — il n'y a pas de programme de bug bounty.

## Structure du projet

```
opendataviz-pipeline/
├── pipeline/                  # Package Python ETL + ML
│   ├── config.py               # Indicateurs (60, 4 pôles), pays, seuils qualité
│   ├── extract.py              # Extraction API World Bank avec retry
│   ├── transform.py            # Transformation des données & calcul YoY
│   ├── load.py                 # Chargement du modèle en étoile DuckDB
│   ├── imputation.py           # Comblement ML des lacunes (KNN/Itérative), par pôle
│   ├── projection.py           # Prévisions 5 ans, backtest rolling-origin
│   ├── quality.py              # Framework qualité (complétude/validité/fraîcheur/imputation)
│   ├── export.py               # Export JSON pour le dashboard
│   └── main.py                 # Point d'entrée CLI
│
├── api/                       # Service REST FastAPI
│   ├── main.py                  # Setup app : CORS, rate limiter, en-têtes sécurité, enregistrement des routes
│   ├── db.py                    # Connexion DuckDB read-only par requête
│   ├── limiter.py                # Instance slowapi Limiter partagée
│   ├── llm.py                    # Abstraction client Groq/Gemini pour l'assistant
│   ├── agent_tools.py            # 18 outils function-calling + dispatcher
│   ├── models.py                  # Modèles de réponse Pydantic
│   ├── utils.py                    # Résolution du code indicateur
│   ├── routes/                      # /indicators /countries /data /projections /export /health /agent
│   └── Dockerfile
│
├── dashboard/                  # Dashboard Astro statique — voir dashboard/README.md
│   ├── src/pages/                # index, [pole], data, statistiques, resources, assistant
│   ├── src/components/            # Sidebar, Header, Footer, BentoCard, KpiTile, IconSprite
│   ├── src/lib/                    # récupération des données, thème des graphiques, moteur stats, logique par page
│   └── public/data/                 # JSON généré (cible d'export du pipeline, versionné)
│
├── .github/workflows/etl.yml   # Cron GitHub Actions ETL quotidien
├── tests/                       # pytest — pipeline, imputation, projection, API
├── SECURITY.md                  # Audit de sécurité + référence de durcissement
└── data/                        # Entrepôt DuckDB (gitignored)
```

## Modèle dimensionnel

```
dim_country ◄──── fact_indicators ────► dim_indicator
     │                  │                     │
     │                  │                     │
dim_region         dim_date              (4 pôles)
                        │
                   projections (prévision 5 ans, par pays/indicateur)
```

- **fact_indicators** : séries pays-indicateur-année, flags `is_imputed` et `imputation_method`, variation annuelle lorsqu’elle est disponible
- **dim_country** : 54 pays africains avec métadonnées (niveau de revenu, coordonnées, capitale)
- **dim_indicator** : indicateurs du catalogue, avec pôle et unité
- **dim_date** : années couvertes par les séries chargées
- **projections** : prévision à cinq ans, méthode, MASE-style, intervalles, fiabilité, plausibilité (`is_plausible`), clip et année de base

## Accès aux données

Chaque téléchargement — brut ou corrigé par ML, dans n'importe quel format — n'est disponible qu'à un seul endroit : l'onglet **Données** du dashboard (`/data/`). Il n'est pas dupliqué sur les pages pôle, qui y renvoient à la place. Depuis là :

- Choisis un **pôle** et un **indicateur** pour prévisualiser la série complète 54 pays × 25 ans (observé vs imputé clairement indiqué).
- Télécharge les **observations du fournisseur** (`scope=observed`) ou la **série complète** (`scope=all`, valeurs imputées signalées lorsqu’elles existent) en **CSV, Excel (.xlsx), Stata (.dta), SPSS (.sav) ou Parquet**.
- Dans `summary_stats.json`, `observed_pct_latest` et `imputed_pct_latest` décrivent uniquement la provenance des derniers points non nuls utilisés dans les agrégats. Leur dénominateur est le nombre de pays disposant d'un tel point, et non l'ensemble de l'historique.

Les deux scopes et tous les formats sont servis par le même endpoint : `GET /export/{indicator_code}?format=csv|xlsx|dta|sav|parquet&scope=observed|all`.
- Besoin de R ? Lis le CSV avec `read.csv()`, ou les fichiers Stata/SPSS avec `haven::read_dta()` / `haven::read_sav()`.

L'onglet **Statistiques Avancées** (`/statistiques/`) va plus loin : choisis 2+ indicateurs/pays et obtiens des distributions (histogramme + règle de Sturges, boxplot avec bornes 1.5×IQR), des corrélations (r de Pearson, régression OLS, matrice de corrélation en heatmap avec suppression par paires), des comparaisons, tendances et classements, tous exportables en PNG.

L'onglet **Ressources** (`/resources/`) documente le pipeline, les sources et la méthodologie qualité en langage clair pour les lecteurs non techniques.

## Qualité des données

Framework qualité automatisé qui note quatre dimensions — la complétude est mesurée uniquement sur les données **réellement observées** ; les valeurs imputées sont suivies séparément pour la transparence, jamais comptées dans la complétude :

Le champ `mase` est un ratio de MAE rolling-origin par rapport à la baseline naïve, de style MASE, et non le MASE canonique. Une projection est affichée uniquement si elle améliore cette baseline d’au moins 5 %, dispose d’un historique suffisant et récent, et n’a pas été clippée. Les intervalles sont heuristiques, construits à partir des erreurs de backtest. Lorsqu’un point est clippé, l’intervalle reste centré sur ce point et peut sortir des bornes de qualité.

Un second garde-fou, indépendant du backtest, vérifie chaque point de l’horizon. Si le ratio signé `projection / dernière_observation` sort de `[1/3 ; 3]` pour au moins une année, toute la série est marquée `is_plausible = false` et `is_reliable = false`. Quand la dernière observation vaut exactement 0, chaque projection est comparée à l’amplitude observée (`3 × max|valeur observée|`). Aucune ligne n’est supprimée : ces séries restent en base et dans l’API pour l’audit, mais ne sont ni affichées ni renvoyées par `reliable_only=true`.

| Dimension | Ce qui est vérifié |
|---|---|
| Complétude | % de valeurs non nulles, non imputées par indicateur |
| Validité | Valeurs dans les plages attendues |
| Fraîcheur | Ancienneté médiane des dernières observations réelles par pays, par rapport à l'année civile précédente ; les imputations sont exclues |
| Imputation | % de l'entrepôt comblé par ML, par méthode |

Scores en direct : `GET /health` sur l'API, ou le badge qualité présent dans la barre latérale de chaque page du dashboard. `latest_year` et `countries_with_data` conservent leur sémantique historique (toute valeur non nulle, imputations comprises) ; `latest_observed_year`, `median_lag_years`, `coverage_pct` et `countries_without_observation` décrivent les observations réelles. Les champs `llm_provider`, `llm_model` et `llm_configured` décrivent la configuration de l'assistant ; `llm_configured=true` confirme seulement la présence d'une clé, pas sa validité ni la disponibilité du fournisseur.

## Ingestion Phase 1

La couche d’ingestion Phase 1 archive les données brutes de manière
versionnée, sans modifier le pipeline produit existant.

Installez ses dépendances séparément :

```bash
pip install -r requirements-ingest.txt
```

Exécutez une ingestion World Bank WDI :

```bash
python -m ingest worldbank \
  --start-year 2000 \
  --end-year 2025
```

Un sous-ensemble peut être sélectionné avec les codes WDI ou les noms
courts configurés dans `pipeline/config.py` :

```bash
python -m ingest worldbank \
  --start-year 2020 \
  --end-year 2025 \
  --indicators population,NY.GDP.MKTP.CD
```

L’ordre de traitement est strict :

1. extraction et normalisation en mémoire ;
2. publication du Parquet et du manifeste ;
3. chargement du même lot dans `data/ingest.duckdb` avec `dlt`.

L’archive brute est donc la source de vérité. Si le chargement DuckDB
échoue après sa publication, la commande retourne un code non nul et
écrit sur stderr un objet JSON contenant notamment :

- `archive_status: "valid"` ;
- le `run_id` ;
- `vintage_dir` ;
- `parquet_path` ;
- `manifest_path`.

Le Parquet et le manifeste ne doivent pas être supprimés dans ce cas.
Ils permettent un rechargement hors ligne sans nouvel appel à l’API.
La commande dédiée de rechargement depuis Parquet sera ajoutée dans un
slice ultérieur.

Par défaut, une extraction ne contenant aucune ligne retenue échoue
avant la création du manifeste. Le message indique l’endpoint, les
indicateurs et la période concernés.

Pour archiver un résultat vide intentionnel :

```bash
python -m ingest worldbank \
  --start-year 2024 \
  --end-year 2024 \
  --indicators population \
  --allow-empty
```

Cette option publie un Parquet typé vide et un manifeste ayant
`row_count=0`.

Les archives utilisent l’arborescence suivante :

```text
data/
├── .dlt/
├── ingest.duckdb
└── raw/
    └── worldbank/
        └── wdi/
            └── vintage=YYYY-MM-DD/
                ├── observations.parquet
                ├── observations-<run_id>.parquet
                └── manifest.json
```

La règle `/data/` déjà présente dans le `.gitignore` canonique couvre
`data/raw/`, `data/.dlt/` et `data/ingest.duckdb` ; aucune règle
supplémentaire n’est nécessaire.

`observations.parquet` est le premier contenu extrait du vintage. Une
nouvelle extraction identique réutilise ce fichier. Si son contenu
diffère, un nouveau fichier suffixé par le `run_id` est créé. Aucun
Parquet existant n’est remplacé.

### Verrou de manifeste

Une mise à jour du manifeste crée temporairement :

```text
data/raw/<source>/<dataset>/vintage=YYYY-MM-DD/.manifest.lock
```

Si ce verrou existe, l’ingestion échoue avec `RawStoreBusyError` et
affiche son chemin exact. Le verrou n’est jamais supprimé
automatiquement lorsqu’il n’a pas été acquis par le processus courant.

Pour traiter un verrou potentiellement orphelin :

1. vérifier qu’aucune ingestion n’utilise le vintage ;
2. conserver les fichiers Parquet et `manifest.json` ;
3. supprimer manuellement uniquement le fichier `.manifest.lock`
   indiqué par l’erreur ;
4. relancer l’ingestion.

Aucun TTL ni nettoyage silencieux n’est appliqué dans ce slice.

### Limite mémoire

Le slice 1 conserve toutes les lignes normalisées d’un run dans une
liste Python. Cette liste sert d’abord à écrire l’archive, puis alimente
`dlt` sans second appel réseau.

Ce mode est limité aux lots ne dépassant pas :

- 500 000 lignes ; et
- 512 MiB de mémoire estimée ou mesurée pour le lot en mémoire.

Le premier seuil atteint déclenche le changement d’architecture pour le
connecteur concerné. L’extraction devra alors écrire par lots dans un
DuckDB de staging temporaire, puis utiliser un export DuckDB streaming
`COPY ... TO ... (FORMAT PARQUET)` avant la publication atomique du
manifeste. Le chargement final devra lire l’archive publiée, toujours
sans répéter l’appel réseau.

Les World Development Indicators de la Banque mondiale sont distribués
sous licence
[Creative Commons Attribution 4.0 International](https://datacatalog.worldbank.org/public-licenses),
avec les conditions additionnelles publiées par la Banque mondiale.

### Sources secondaires publiées dans le dashboard

| Source | Accès et couverture |
| --- | --- |
| UNICEF | [API SDMX](https://data.unicef.org/sdmx-api-documentation/), séries nationales tous sexes. Les valeurs contradictoires pour un même pays et une même année sont écartées. |
| ILOSTAT | [Téléchargements programmatiques de l’OIT](https://ilostat.ilo.org/data/bulk/), séries annuelles nationales. |
| FAOSTAT | [Catalogue FAOSTAT](https://www.fao.org/faostat/), archive officielle de sécurité alimentaire. La prévalence de la sous-alimentation est une moyenne triennale affichée à l’année médiane. [Conditions FAO](https://www.fao.org/contact-us/terms/en/). |
| OMS | [Global Health Observatory](https://www.who.int/data/gho), séries nationales de santé. |
| UIT | [Base mondiale des ODD](https://unstats.un.org/sdgapi/swagger/), séries dont l’UIT assure le suivi international. |
| UNESCO | [API de l’Institut de statistique](https://databrowser.uis.unesco.org/resources), séries nationales d’éducation. |
| UN Comtrade | [API publique](https://comtrade.un.org/en/api-docs), totaux annuels de marchandises sur les trois dernières années civiles terminées. Le solde est calculé lorsque les deux flux existent. |
| Banque africaine de développement | [Publication IATI de la BAD](https://www.afdb.org/en/topics-and-sectors/topics/quality-assurance-results/afdb-and-iati/iati-data), via [d-portal](https://d-portal.iatistandard.org/about.html). Le catalogue compte les activités déclarées par pays bénéficiaire et année de début. |

### IMF World Economic Outlook

Le connecteur IMF WEO utilise l’endpoint SDMX-JSON suivant :

```text
https://api.imf.org/external/sdmx/2.1/data/WEO/.<indicator>.A
```

Le segment pays est laissé vide afin de demander toutes les séries
annuelles disponibles. Les résultats sont ensuite limités aux 54 codes
ISO3 configurés dans `pipeline/config.py`. Les agrégats IMF sont exclus.

Les sept indicateurs configurés sont :

| Code | Indicateur | Unité normalisée |
|---|---|---|
| `NGDP_RPCH` | Real GDP growth | `%` |
| `NGDPD` | Gross domestic product, current prices | `USD billions` |
| `NGDPDPC` | Gross domestic product per capita, current prices | `USD` |
| `PCPIPCH` | Inflation, average consumer prices | `%` |
| `LUR` | Unemployment rate | `%` |
| `GGXWDG_NGDP` | General government gross debt | `% GDP` |
| `BCA_NGDPD` | Current account balance | `% GDP` |

Exemple d’ingestion complète :

```bash
python -m ingest imf_weo \
  --start-year 2000 \
  --end-year 2031
```

Un sous-ensemble peut être sélectionné :

```bash
python -m ingest imf_weo \
  --start-year 2020 \
  --end-year 2031 \
  --indicators NGDP_RPCH,PCPIPCH,GGXWDG_NGDP
```

Le WEO contient des observations et des projections. Chaque ligne est
marquée `is_forecast=true` lorsque son année est supérieure ou égale
à l’année du vintage d’extraction. Cette règle est une convention
technique de la couche brute ; elle ne remplace pas les métadonnées
officielles de publication du WEO.

Les archives IMF sont écrites sous :

```text
data/raw/imf/weo/vintage=YYYY-MM-DD/
```

Elles sont ensuite chargées dans le dataset DuckDB
`raw_imf_weo`, table `observations`.

Les données IMF restent soumises aux
[conditions d’utilisation du FMI](https://www.imf.org/external/terms.htm).
Le manifeste de chaque vintage conserve cette référence. Ces conditions
doivent être vérifiées avant toute redistribution ou exploitation
commerciale.

## Transformation dbt (Phase 1)

La couche de transformation SQL utilise `dbt-duckdb` (projet `transform/`).
Elle lit les archives brutes versionnées (Parquet) et produit un mart
consolidé, sans modifier l'entrepôt produit ni l'API.

```text
transform/
├── dbt_project.yml
├── profiles.yml                  # DuckDB : data/analytics.duckdb
└── models/
    ├── staging/                  # Observations typées des dix sources
    ├── intermediate/             # union + dernier vintage par source
    └── marts/                    # un point par pays/indicateur/année
```

Installation et exécution :

```bash
pip install -r requirements-transform.txt
python scripts/seed_dbt_fixtures.py --output data/raw   # fixtures CI uniquement
export RAW_DATA_DIR="$PWD/data/raw"
export DBT_DUCKDB_PATH="$PWD/data/analytics.duckdb"
dbt build --project-dir transform --profiles-dir transform
```

Le mart `mart_country_indicator_year` applique la priorité de source
(World Bank avant IMF), conserve le dernier vintage par source et expose
`is_forecast`, `source_count` et `is_multi_source`. Les tests dbt couvrent
l'unicité des clés, les valeurs non nulles et les valeurs acceptées.

## Orchestration & validation

La validation des contrats bruts utilise **Pandera** (`ingest/validation.py`) :
les schémas World Bank et IMF vérifient codes pays ISO3, année, type de valeur,
fréquence et drapeau de prévision avant toute publication du vintage.

L'orchestration est décrite avec **Dagster** (`orchestration/definitions.py`) :

- assets `raw_worldbank`, `raw_imf_weo`, `dbt_mart` ;
- job `daily_pipeline` ;
- schedule `daily_pipeline_schedule` (06:00 UTC).

```bash
pip install -r requirements-ingest.txt -r requirements-orchestration.txt
dagster dev -m orchestration.definitions   # UI locale optionnelle
python -m pytest tests/test_orchestration.py -q
```

Le job CI `Orchestration (Dagster)` valide le graphe d'assets ; le job backend
exécute les tests Pandera et d'ingestion.

## Tests

```bash
python -m pytest              # pipeline, imputation, projection, API
ruff check .                  # lint minimal (E4, E7, E9, F)
```

La CI GitHub Actions (`.github/workflows/ci.yml`) exécute `ruff` et `pytest` sur Python 3.12, puis `npm ci && npm run build` sur Node 22. Les dépendances de développement sont dans `requirements-dev.txt` ; elles ne font pas partie du runtime.

`tests/test_api.py` démarre l'app FastAPI contre un fichier DuckDB temporaire pré-rempli via `TestClient`, en surchargeant la dépendance `get_connection` — aucun appel réseau, aucun entrepôt réel nécessaire. `tests/test_imputation.py` requiert les extensions compilées de scikit-learn ; sur une machine où une politique de contrôle applicatif bloque les DLL natives, ce fichier est celui qui a le plus de chances d'échouer pour des raisons sans rapport avec le code.

## Stack technique

- **Python 3.12** — pipeline ETL
- **httpx** — client HTTP avec support retry
- **DuckDB** — base analytique in-process
- **scikit-learn** — imputation KNN/Itérative
- **NumPy** — modèles de projection déterministes et backtests
- **pandas** — manipulation de données pour les étapes ML
- **openpyxl / pyreadstat** — export Excel et Stata/SPSS
- **openai SDK** — client unifié pour Groq/Gemini (endpoints compatibles OpenAI), alimente l'Assistant IA
- **FastAPI** — API REST avec doc Swagger auto-générée
- **slowapi** — limitation de débit par endpoint
- **Astro 5** — génération de site statique pour le dashboard
- **Chart.js 4** (+ `@sgratzl/chartjs-chart-boxplot`) — graphiques interactifs (barres, lignes, nuage de points, donut, camembert, radar, boxplot, violin)
- **Leaflet.js** — carte choroplèthe de l'Afrique
- **Tailwind CSS v4** — système de design tokens CSS-first
- **GitHub Actions** — rafraîchissement automatique quotidien des données

## Auteur

Conçu et développé par **Grimael**.

- GitHub : [github.com/grimael](https://github.com/grimael)
- LinkedIn : [linkedin.com/in/grimael](https://linkedin.com/in/grimael)

## Licence

Licence MIT — voir [LICENSE](LICENSE) pour les détails.
