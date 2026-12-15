# OpenDataViz Dashboard

Observatoire statique des indicateurs de développement africains : carte 3D,
fiches pays, catalogue, studio d'analyse et exports. Astro + Tailwind, aucune
dépendance serveur, aucun appel d'API depuis le navigateur.

Ce dépôt est la **couche de présentation** du projet OpenDataViz. Les données
sont produites par le dépôt [opendataviz-agent](https://github.com/grimael/opendataviz-agent)
et publiées ici sous forme de JSON, rafraîchies chaque jour.

---

## Sommaire

- [Architecture](#architecture)
- [Contrat de données](#contrat-de-données)
- [Démarrage rapide](#démarrage-rapide)
- [Pages](#pages)
- [Exports](#exports)
- [Déploiement](#déploiement)
- [Sécurité](#sécurité)

---

## Architecture

```
dashboard/
  src/
    pages/          index, marketplace (données), statistiques, resources,
                    [pole], country/[iso3], sitemap
    components/     Header, Footer, PageHero, BentoCard, ScenePoster, KpiTile...
    layouts/        Layout.astro (SEO, JSON-LD, polices, animations)
    lib/            data.ts (chargement JSON), data-page.ts (catalogue/exports),
                    country-app.ts, statistics-app.ts, pipeline3d.ts...
    styles/         global.css (tokens, thème, 3D, motion)
  public/
    data/           JSON publiés par l'agent (contrat partagé)
    fonts/          polices auto-hébergées
    _headers        CSP, HSTS, cache
  scripts/          génération de l'index pays et de la carte
```

Le site est **entièrement statique** : chaque valeur affichée provient d'un
fichier JSON de `public/data/`. Il n'y a ni base de données, ni route serveur,
ni copilote, ni page API.

## Contrat de données

Le dépôt agent écrit ces fichiers dans `public/data/` :

| Fichier | Usage |
|---|---|
| `indicators.json` | Catalogue groupé par pôle (88 indicateurs) |
| `country_profiles.json` | Fiches pays : dernières valeurs, tendances, provenance |
| `rankings.json` | Classements continentaux |
| `summary_stats.json` | Statistiques agrégées |
| `projections.json` | Projections ML (chargées uniquement par les pages qui les affichent) |
| `quality_report.json` | Rapport qualité et date d'audit |
| `map-data.json` | Séries utilisées par la carte 3D |
| `countries.json` | Index des pays pour la recherche et le sitemap |

Les données sont collectées quotidiennement, avec les mêmes sources et les mêmes
méthodes d'imputation que celles exposées par l'agent. Le workflow quotidien du
dépôt agent pousse ces fichiers ici ; un commit `chore: update dashboard data`
suffit à déclencher un redéploiement.

## Démarrage rapide

Prérequis : Node 22.12+.

```bash
cd dashboard
npm ci
npm run dev        # http://localhost:4321
```

Si `public/data/` est vide, clone le dépôt agent et pointe l'export vers ce
dossier :

```bash
# dans le dépôt agent
DASHBOARD_DATA_DIR=/chemin/vers/opendataviz-dashboard/dashboard/public/data \
  python -m pipeline.main export
```

Commandes utiles :

```bash
npm run build      # build de production (64 pages)
npm run preview    # sert le build
npx astro check    # vérification TypeScript/Astro
```

## Pages

| Route | Contenu |
|---|---|
| `/` | Vue d'ensemble : carte 3D, KPI continentaux, pôles, classements |
| `/marketplace/` | **Données & indicateurs** : recherche, filtres par pôle, aperçu des séries, exports |
| `/country/{iso3}/` | Fiche pays : KPI, scores, radar, séries, projections, comparaison |
| `/economy/`, `/health/`, `/education/`, `/infrastructure/` | Pages de pôle |
| `/statistiques/` | Studio : corrélations, distributions, séries comparées |
| `/resources/` | Méthodologie, sources, qualité, imputation |

Compatibilité : `/data/` redirige vers `/marketplace/`, `/explorer/` vers la carte.

## Exports

Depuis `/marketplace/`, sélectionnez un ou plusieurs indicateurs puis exportez :

- **CSV** — structure longue, une ligne par pays / indicateur / année, avec
  `status` (`observed` / `imputed`) et en-tête UTF-8 BOM pour Excel.
- **JSON** — même contenu, plus les métadonnées de génération.

Le fichier est généré **dans le navigateur** à partir des JSON publiés : aucun
appel réseau, aucun quota, aucune clé. Le périmètre « Observé pur » exclut les
valeurs imputées.

## Déploiement

Site statique sur Render (ou Netlify / Cloudflare Pages) :

| Champ | Valeur |
|---|---|
| Root Directory | `dashboard` |
| Build Command | `npm ci && npm run build` |
| Publish Directory | `dashboard/dist` |
| Node | 22 |

Variable optionnelle : `PUBLIC_SITE_URL` (URL canonique du site).

Détails : [DEPLOY.md](DEPLOY.md).

## Sécurité

- CSP stricte, `connect-src 'self'` : le site ne contacte aucun domaine externe.
- `X-Frame-Options: DENY`, HSTS, `Referrer-Policy` stricte, COOP/CORP.
- Aucune clé, aucun secret dans le bundle.
- `npm audit` en CI, Dependabot sur npm et GitHub Actions.

Voir [SECURITY.md](SECURITY.md).

## Licence

MIT — voir [LICENSE](LICENSE).
