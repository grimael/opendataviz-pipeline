# Déploiement (Render, gratuit)

Deux services séparés sur Render : l'**API** (service web Docker) et le **dashboard** (site statique). Free tier des deux côtés — aucune carte bancaire requise pour un site statique, et le service web gratuit suffit pour ce projet.

## Avant de commencer

- Un compte [Render](https://render.com) connecté à ton GitHub (`grimael`).
- Une clé API Groq ou Gemini à disposition (`GROQ_API_KEY` et/ou `GEMINI_API_KEY`) — nécessaire pour l'Assistant IA. Sans elle, tout le reste du dashboard fonctionne quand même ; seul `/agent/chat` répondra 503.
- Le dépôt [github.com/grimael/opendataviz-pipeline](https://github.com/grimael/opendataviz-pipeline) est déjà à jour et public.

## Étape 1 — Déployer l'API

Sur Render : **New +** → **Web Service** → connecte `grimael/opendataviz-pipeline`.

| Champ | Valeur |
|---|---|
| Environnement | Docker |
| Branch | `main` |
| Dockerfile Path | `api/Dockerfile` |
| Docker Build Context Directory | `.` (racine du dépôt) |
| Instance Type | Free |

Variables d'environnement (**Environment** → **Add Environment Variable**) :

| Clé | Valeur |
|---|---|
| `GROQ_API_KEY` | ta clé Groq (laisse vide si tu utilises seulement Gemini) |
| `GEMINI_API_KEY` | ta clé Gemini (laisse vide si tu utilises seulement Groq) |
| `LLM_PROVIDER` | `groq` (ou `gemini`) |
| `ALLOWED_ORIGINS` | laisse temporairement vide — à renseigner à l'étape 3, une fois l'URL du dashboard connue |

Clique **Deploy**. L’image installe les dépendances et exécute `python -m pipeline.main all` pour charger les séries des fournisseurs, produire les imputations et les projections disponibles, puis embarquer l’entrepôt DuckDB. Le build peut prendre plusieurs minutes.

Une fois déployé, Render donne une URL du type `https://opendataviz-api.onrender.com`. Vérifie avec :

```bash
curl https://opendataviz-api.onrender.com/health
```

Note cette URL — elle est nécessaire à l'étape 2.

## Étape 2 — Déployer le dashboard

**New +** → **Static Site** → même dépôt `grimael/opendataviz-pipeline`.

| Champ | Valeur |
|---|---|
| Root Directory | `dashboard` |
| Branch | `main` |
| Build Command | `npm ci && npm run build` |
| Publish Directory | `dist` |

Variable d'environnement :

| Clé | Valeur |
|---|---|
| `PUBLIC_API_BASE_URL` | l'URL de l'API notée à l'étape 1, ex `https://opendataviz-api.onrender.com` |

Clique **Deploy**. Render donne une URL du type `https://opendataviz-dashboard.onrender.com`.

## Étape 3 — Boucler le CORS

Retourne sur le service **API** (étape 1) → **Environment** → renseigne enfin :

| Clé | Valeur |
|---|---|
| `ALLOWED_ORIGINS` | l'URL du dashboard notée à l'étape 2, ex `https://opendataviz-dashboard.onrender.com` |

Sauvegarder redémarre automatiquement le service. Sans cette étape, le navigateur bloquera les appels du dashboard vers `/agent/chat` et `/export/*` (CORS) — voir [SECURITY.md](SECURITY.md).

## Vérifier que tout fonctionne

Vérifie que les deux services suivent `main` et que le dernier déploiement correspond au commit attendu. Le catalogue de référence contient 88 indicateurs et 10 sources. Compare les compteurs affichés avec `GET /v1/meta`, puis vérifie les champs `source` de `GET /indicators`. Des écarts peuvent subsister pendant un déploiement ou selon les séries renvoyées par les fournisseurs.

Sur mobile, ouvre le menu depuis l’en-tête et navigue vers **Données & Exports**. Dans le catalogue, sélectionne une source et vérifie que les indicateurs affichés appartiennent à cette source.

Ouvre l'URL du dashboard et teste : la Vue d'ensemble (lit `public/data/*.json`, fonctionne toujours), l'onglet **Données** (télécharge via l'API), et l'**Assistant IA** (appelle l'API). Si l'Assistant ou le téléchargement échouent, vérifie dans l'ordre : `PUBLIC_API_BASE_URL` bien défini au *build* du dashboard (pas seulement au runtime — un site statique n'a pas de runtime), `ALLOWED_ORIGINS` sur l'API correspond exactement à l'origine du dashboard (schéma + domaine, sans slash final), et que le service API n'est pas encore en train de se réveiller (voir note ci-dessous).

## À savoir sur le tier gratuit Render

- **Mise en veille** : un service web gratuit inactif 15 minutes s'endort ; la requête suivante le réveille en ~30-60s (normal, pas un bug — le dashboard affichera une erreur réseau le temps que l'API redémarre, puis ça repasse).
- **Données figées entre deux déploiements** : comme il n'y a pas de disque persistant, les données ne se rafraîchissent qu'au *build* de l'image. C'est géré automatiquement : `.github/workflows/etl.yml` tourne chaque jour à 6h UTC, régénère les données, commit le JSON du dashboard (Render redéploie le site statique automatiquement sur ce push) puis appelle le *Deploy Hook* de Render pour reconstruire l'image de l'API avec les données fraîches — les deux services restent synchronisés sur le même cycle quotidien, sans action manuelle. L'URL du hook est stockée comme secret GitHub (`RENDER_DEPLOY_HOOK_URL`, Settings → Secrets and variables → Actions du dépôt), jamais dans le code. Pour rafraîchir manuellement entre deux exécutions du cron : onglet **Actions** du dépôt GitHub → workflow **Daily ETL Pipeline** → **Run workflow**.
