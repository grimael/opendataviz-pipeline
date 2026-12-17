# OpenDataViz Dashboard

Observatoire statique des indicateurs de développement africains : carte 3D,
fiches pays, catalogue, studio d'analyse BI et exports. Astro + Tailwind,
aucune dépendance serveur, aucun appel d'API depuis le navigateur.

Ce dépôt est la **couche de présentation** du projet OpenDataViz. Les données
sont produites par le dépôt [opendataviz-agent](https://github.com/grimael/opendataviz-agent)
et publiées ici sous forme de JSON, rafraîchies chaque jour.

**En chiffres** : 54 pays · 124 indicateurs · 10 pôles · 10 sources officielles · 70 pages statiques.

---

## Aperçu

| Vue d'ensemble — globe 3D filaire monochrome | Cartographie & Palmarès Afrique |
|---|---|
| ![Vue d'ensemble](docs/screenshots/overview.png) | ![Carte de l'Afrique](docs/screenshots/map-africa.png) |

| Tiroir de fiche pays (trajectoire 2020–2025*) | Fiche pays complète (Kenya) |
|---|---|
| ![Tiroir fiche pays](docs/screenshots/country-drawer.png) | ![Fiche pays Kenya](docs/screenshots/country-kenya.png) |

| Données & indicateurs — Data Vault 3D | Studio d'analyse BI |
|---|---|
| ![Catalogue de données](docs/screenshots/data.png) | ![Studio d'analyse](docs/screenshots/statistiques.png) |

| Tiroir de filtres du studio | Configuration d'un graphique (tiroir Visualisation) |
|---|---|
| ![Filtres du studio](docs/screenshots/studio-drawer.png) | ![Configuration du studio](docs/screenshots/studio-config.png) |

| Méthodologie — pipeline ETL 3D | Vue mobile (390 px) |
|---|---|
| ![Méthodologie](docs/screenshots/resources.png) | <img src="docs/screenshots/mobile-navigation.png" alt="Vue mobile" width="300" /> |

---

## Sommaire

- [Fonctionnalités](#fonctionnalités)
- [Architecture](#architecture)
- [Démarrage rapide](#démarrage-rapide)
- [Scripts npm](#scripts-npm)
- [Pages et routes](#pages-et-routes)
- [Contrat de données](#contrat-de-données)
- [Studio d'analyse en détail](#studio-danalyse-en-détail)
- [Exports](#exports)
- [Scènes 3D et accessibilité](#scènes-3d-et-accessibilité)
- [Tests et intégration continue](#tests-et-intégration-continue)
- [Déploiement](#déploiement)
- [Mise à jour des données](#mise-à-jour-des-données)
- [Sécurité](#sécurité)
- [Licence](#licence)

---

## Fonctionnalités

### Vue d'ensemble et carte de l'Afrique

- **Identité Brutalisme Suisse / Terminal Quant** : aplats francs (`#FFFFFF`, `#F4F5F7`), filets de `1px` (`#D8DCE3`, `#0D0F12`), signature unique bleu cobalt `#0047FF`, typographie `Space Grotesk` + `IBM Plex Mono` (`tabular-nums`), et badges de provenance sémantiques (`Observé`, `Imputé`, `Projeté`).
- **Globe 3D filaire monochrome** : contours réels de l'Afrique (`africa.geojson`), méridiens et parallèles en `#D8DCE3`, nœuds des grandes économies en bleu cobalt `#0047FF` au survol ou à la sélection, rotation rapide (`2,6 rad/s`) et glisser-déposer avec inertie.
- **Cartographie & Palmarès Afrique** : layout en miroir (~65 % carte interactive à gauche, ~35 % palmarès à droite) avec synchronisation bidirectionnelle au survol et au clic, modes choroplèthe / bulles / flux, choix de l'indicateur (124), de la période (`2000–2024 Publié` vs `2025* Estimé`) et de la région.
- **Tiroir de fiche pays** : un clic sur un pays (carte, palmarès, ticker ou recherche `⌘K` / `K`) ouvre un panneau latéral droit avec les KPI clés, les badges de provenance, la trajectoire SVG `2020–2025*` et l'accès direct à la fiche complète.

### Studio d'analyse (`/statistiques/`)

Un atelier BI **figé** (pas de héros ni de carrousel), organisé en **pages** et
**panneaux** :

- **Pagination multi-pages** : ajouter, renommer (double-clic sur l'onglet),
  dupliquer et supprimer une page. Chaque page conserve ses panneaux, le
  panneau actif et les périmètres de chaque panneau. La dernière page ne peut
  pas être supprimée.
- **17 types de graphiques** : Nuage, Bulles, Ligne, Aire, Combo, Classement,
  Groupées, Empilées, Histo, Donut, Camembert, Radar, Radar pays, Polaire,
  Treemap, Heatmap, Boîtes.
- **Modèles prêts à l'emploi** et « Nouveau graphique » pour composer un
  panneau sur mesure (variables X / Y multiples, dimensions, agrégats).
- **Tiroirs superposés ouverts au clic** : *Filtres*, *Visualisation* et la
  configuration d'un panneau (roue crantée). Ils s'affichent en surimpression
  à toutes les largeurs, sans déplacer la mise en page ; fermeture par ✕,
  clic sur le fond ou touche Échap.
- **Filtres** : année, région, revenu, valeurs imputées (ML), et filtre
  **pays** mono ou multi-sélection (54 pays, recherche). Cible au choix :
  « Tous les panneaux » ou « Panneau actif ».
- **Périmètre indépendant par panneau** : chaque panneau peut redéfinir son
  propre périmètre dans « Visualisation ».
- **Exports** : PNG du panneau actif ou de tous les panneaux, SVG, et CSV des
  données du graphique.
- Responsive jusqu'à 320 px.

### Fiches pays (`/country/{iso3}/`)

- Carte 3D du pays **extrudée au drapeau** : flottement de type drapeau
  (lévitation, léger balancement lacet/roulis/tangage, glisser borné), sans
  rotation à 360° qui retournerait le drapeau. Anneaux gravitationnels
  contre-rotatifs rapides, particules montantes accélérées, halo.
- Sélecteur de **pôle** (10 pôles) : KPI clés, indicateurs du pôle, séries
  comparées, comparaison régionale (jusqu'à 3 pays), projections ML.
- **Projections en temps réel** : cocher ou décocher « Projections disponibles »
  (prévisions FMI et projections ODIP) reconstruit immédiatement le tableau et
  la courbe. La fenêtre d'années suit les bornes disponibles lorsqu'elle était
  déjà au bord (elle s'étend jusqu'à l'horizon projeté, puis revient aux
  observations si on décoche), sans écraser une plage personnalisée. L'état des
  cases est resynchronisé au retour sur la page (`pageshow`, bfcache,
  changement d'onglet).

### Données & indicateurs (`/marketplace/`)

- Catalogue des 124 indicateurs par pôle, recherche, aperçu des séries.
- Scène 3D *Data Vault* : strates hexagonales en rotation rapide (~2 s par
  tour, 3 rad/s), anneaux de confinement accélérés, scan vertical, colis
  d'export en orbite rapide, particules montantes.
- Export CSV / JSON, périmètre « Observé pur » ou « Toutes valeurs ».

### Méthodologie (`/resources/`)

- Chaîne de traitement en 5 étapes : chaque étape se déplie au clic (ou au
  clavier) pour montrer sa méthode, ses chiffres clés et son schéma — flux
  d'ingestion, schéma en étoile, matrice d'imputation KNN, backtest roulant
  et projection, score de qualité pondéré. Les chiffres affichés sont lus dans
  `quality_report.json` et `projections.json` au moment du build.
- Accordéon accessible (`aria-expanded`, `aria-controls`, une étape ouverte à
  la fois, repli sans JavaScript) ; les schémas SVG sont des `<figure>` avec
  titre, légende et défilement horizontal sur mobile.
- Scène 3D *Pipeline ETL* : 5 nœuds reliés par un flux cyan → ambre et une
  boucle de retour « contrôle qualité », rotation rapide de l'ensemble
  (~1,8 rad/s), tori et flux de paquets accélérés.

### Typographie et lisibilité

- **Échelle unique** (tokens dans `global.css`) : `text-2xs` 12 px pour les
  légendes, métadonnées et en-têtes de tableau, `text-xs` 14 px pour le petit
  texte, `text-sm` 15 px pour le corps, `text-base` 16 px. Aucun texte ne
  descend sous 12 px (y compris les libellés de graphiques Chart.js/SVG).
- **Graisses maîtrisées** : 400 (texte courant), 600 (boutons, contrôles,
  libellés secondaires), 700 (titres et libellés majuscules). Les variantes
  `font-extrabold`/`font-black` ont été retirées des composants.
- **Interlettrage normalisé** : `0.12em` pour les majuscules/labels,
  `0.08em` pour les badges et tableaux mobiles.
- **Débordements** : `min-width: 0` sur les cartes, retour à la ligne autorisé
  sur les libellés de statistiques et les titres, tableaux à défilement
  horizontal ou cartes empilées sur mobile ; vérifié sans débordement
  horizontal de 390 px à 1440 px.
- **Polices cohérentes partout** : Plus Jakarta Sans (interface), Instrument
  Serif (chiffres et titres éditoriaux), JetBrains Mono (provenance et
  labels) — y compris dans les graphiques du studio d'analyse.

---

## Architecture

```
dashboard/
  src/
    pages/          index, marketplace (données), statistiques, resources,
                    [pole] (redirections), country/[iso3], sitemap
    components/     Header, Footer, PageHero, ScenePoster, KpiTile,
                    map/AfricaMap (React + d3-geo), ui/...
    layouts/        Layout.astro (SEO, JSON-LD, polices, transitions)
    lib/            data.ts, data-page.ts (catalogue/exports), country-app.ts,
                    statistics-app.ts (studio), globe3d.ts, pipeline3d.ts,
                    countryFlag3d.ts, countrySearch.ts, render-mode.ts...
    styles/         global.css (tokens, thème, 3D, motion)
  public/
    data/           JSON publiés par l'agent + africa.geojson
    fonts/          polices auto-hébergées
    _headers        CSP, HSTS, cache
  scripts/          generate-countries-index.mjs, generate-map-data.mjs
docs/screenshots/   captures utilisées dans ce README
```

Le site est **entièrement statique** : chaque valeur affichée provient d'un
fichier JSON de `public/data/`. Il n'y a ni base de données, ni route serveur,
ni copilote, ni page API.

---

## Démarrage rapide

### Étape 1 — Prérequis

- **Node.js 22.12+** (et npm).
- Git.

### Étape 2 — Installer les dépendances

```bash
git clone https://github.com/grimael/opendataviz-pipeline.git
cd opendataviz-pipeline/dashboard
npm ci
```

### Étape 3 — Vérifier les données

Les JSON sont déjà versionnés dans `dashboard/public/data/`. Si le dossier est
vide, récupère les fichiers depuis le dépôt agent (voir
[Mise à jour des données](#mise-à-jour-des-données)) :

```bash
# dans le dépôt agent, pour exporter vers le dashboard
DASHBOARD_DATA_DIR=/chemin/vers/opendataviz-pipeline/dashboard/public/data \
  python -m pipeline.main export
```

### Étape 4 — Lancer en développement

```bash
npm run dev        # http://localhost:4321
```

`predev` régénère automatiquement l'index des pays et les données de la carte
avant de démarrer Astro.

### Étape 5 — Vérifier et construire

```bash
npx astro check    # vérification TypeScript / Astro
npm run build      # build de production dans dist/ (70 pages)
npm run preview    # sert le build sur http://localhost:4321
```

Avant de pousser, contrôle rapide :

- `/` : globe 3D et carte s'affichent, un clic sur un pays ouvre sa fiche ;
- `/marketplace/` : catalogue, recherche, aperçu, export CSV/JSON ;
- `/country/KEN/` : fiche pays complète, carte 3D au drapeau ;
- `/statistiques/` : studio (pages, panneaux, tiroirs Filtres / Visualisation) ;
- `/resources/` : pipeline 3D et chaîne de traitement ;
- `/sitemap.xml` : pages statiques + 54 fiches pays.

---

## Scripts npm

| Commande | Rôle |
|---|---|
| `npm run dev` | Serveur de développement Astro (régénère index pays + carte) |
| `npm run build` | Build de production dans `dist/` |
| `npm run preview` | Sert le build de production |
| `npm run check` | `astro check` (types et templates) |
| `npm run generate:countries` | Régénère `public/data/countries.json` |
| `npm run generate:map` | Régénère `public/data/map-data.json` |

---

## Pages et routes

| Route | Contenu |
|---|---|
| `/` | Vue d'ensemble : globe 3D Afrique, KPI continentaux, cartographie interactive, pôles, classements, sources |
| `/marketplace/` | **Données & indicateurs** : recherche, filtres par pôle, aperçu des séries, Data Vault 3D, exports |
| `/country/{iso3}/` | Fiche pays : sélecteur de pôle, KPI, carte 3D au drapeau, séries, projections, comparaison |
| `/statistiques/` | **Studio d'analyse** : pages, panneaux, 17 types de graphiques, filtres pays, exports |
| `/resources/` | Méthodologie : pipeline ETL 3D, sources, qualité, imputation |
| `/data/` | Redirection vers `/marketplace/` |
| `/explorer/` | Redirection vers `/#map` (carte d'Afrique) |
| `/economy/`, `/health/`, `/education/`, … | Redirections vers `/#map` |
| `/sitemap.xml` | Sitemap (pages statiques + 54 fiches pays) |

---

## Contrat de données

Le dépôt agent écrit ces fichiers dans `public/data/` :

| Fichier | Usage |
|---|---|
| `indicators.json` | Catalogue groupé par pôle (10 pôles, 124 indicateurs) |
| `country_profiles.json` | Fiches pays : dernières valeurs, tendances, provenance |
| `rankings.json` | Classements continentaux |
| `summary_stats.json` | Statistiques agrégées |
| `projections.json` | Projections ML (chargées uniquement par les pages qui les affichent) |
| `quality_report.json` | Rapport qualité et date d'audit |
| `map-data.json` | Séries utilisées par la carte choroplèthe, les bulles et les flux |
| `countries.json` | Index des pays pour la recherche et le sitemap |
| `africa.geojson` | Contours des pays d'Afrique pour la carte vectorielle et le globe 3D |

Les données sont collectées quotidiennement, avec les mêmes sources et les mêmes
méthodes d'imputation que celles exposées par l'agent. Le workflow quotidien du
dépôt agent pousse ces fichiers ici ; un commit `chore: update dashboard data`
suffit à déclencher un redéploiement.

---

## Studio d'analyse en détail

Le studio se trouve dans `src/pages/statistiques.astro` (structure et modèles)
et `src/lib/statistics-app.ts` (état, rendu Chart.js, interactions). L'état
(pages, panneaux, filtres) vit dans la mémoire de la page : un rechargement
repart d'un studio vierge.

### Pages

- Onglets de pages dans la barre « Pages », avec compteur de panneaux.
- **Ajouter** une page, **renommer** (double-clic sur l'onglet ou crayon),
  **dupliquer**, **supprimer**.
- Une page contient ses propres panneaux, son panneau actif et les périmètres
  de ses panneaux. La dernière page restante ne peut pas être supprimée.

### Panneaux

- « **Nouveau graphique** » ou un **modèle** ouvre le tiroir *Visualisation*
  pour créer un panneau ; la roue crantée d'un panneau rouvre sa configuration.
- Un panneau combine un titre, un type de graphique, une ou plusieurs variables
  Y (et X selon le type), et un **périmètre indépendant** (année, région,
  revenu, imputation ML, pays).
- Actions d'un panneau : configurer, dupliquer, monter, descendre, supprimer.

### 17 types de graphiques

Nuage · Bulles · Ligne · Aire · Combo · Classement (barres) · Groupées ·
Empilées · Histo · Donut · Camembert · Radar · Radar pays · Polaire · Treemap ·
Heatmap · Boîtes.

### Filtres et tiroirs

- Les boutons **Filtres** et **Visualisation** (ainsi que la roue crantée d'un
  panneau) ouvrent un tiroir superposé, à toutes les largeurs ; la mise en page
  reste figée.
- Fermeture : bouton ✕, clic sur le fond assombri, ou touche **Échap**.
- Filtre pays : cocher un ou plusieurs pays (recherche intégrée) ou « Tous » ;
  cible « Tous les panneaux » ou « Panneau actif ».

### Exports

- **PNG** du panneau actif ou de tous les panneaux, **SVG**, **CSV** des
  données du graphique.
- Les libellés et la langue des graphiques suivent le français.

---

## Exports

Depuis `/marketplace/`, sélectionnez un ou plusieurs indicateurs puis exportez :

- **CSV** — structure longue, une ligne par pays / indicateur / année, avec
  `status` (`observed` / `imputed`) et en-tête UTF-8 BOM pour Excel.
- **JSON** — même contenu, plus les métadonnées de génération.

Le fichier est généré **dans le navigateur** à partir des JSON publiés : aucun
appel réseau, aucun quota, aucune clé. Le périmètre « Observé pur » exclut les
valeurs imputées.

---

## Scènes 3D et accessibilité

| Page | Scène | Animation |
|---|---|---|
| `/` | Globe 3D Afrique | Rotation rapide (~3 s/tour, 2,2 rad/s), glisser avec inertie |
| `/marketplace/` | Data Vault 3D | Rotation rapide des strates (~2 s/tour), scan vertical, orbites accélérées |
| `/resources/` | Pipeline ETL 3D | Rotation rapide (~1,8 rad/s), flux de paquets avant / retour accélérés |
| `/country/{iso3}/` | Carte au drapeau | Flottement type drapeau (pas de rotation 360°), anneaux contre-rotatifs rapides |
| `/statistiques/` | — | Studio figé, sans scène 3D |

- Chaque scène est un `<canvas>` Three.js `aria-hidden="true"`, monté
  uniquement quand `canRender3D()` renvoie vrai (WebGL disponible, mémoire et
  cœurs suffisants, `prefers-reduced-motion` inactif, pas de data-saver).
- Sinon, un **poster SVG ou image** sert de repli statique.
- Le rendu respecte `devicePixelRatio` plafonné (`webglPixelRatio()`).
- Toutes les vitesses de rotation sont accélérées ; `prefers-reduced-motion`
  fige chaque scène sur une image fixe (aucune boucle d'animation).
- Les scènes sont montées au repos (`whenIdle`) et disposent d'écouteurs de
  redimensionnement et d'un nettoyage complet.

---

## Tests et intégration continue

Le workflow GitHub Actions (`.github/workflows/ci.yml`) exécute sur chaque
push et pull request :

1. `npm ci`
2. `npx astro check`
3. `npm run build`
4. `npm audit --omit=dev --audit-level=high` (job sécurité, Dependabot activé)

---

## Déploiement

Site statique sur Render (ou Netlify / Cloudflare Pages) :

| Champ | Valeur |
|---|---|
| Root Directory | `dashboard` |
| Build Command | `npm ci && npm run build` |
| Publish Directory | `dashboard/dist` |
| Node | 22 |

Variable optionnelle : `PUBLIC_SITE_URL` (URL canonique du site).

Détails et dépannage : [DEPLOY.md](DEPLOY.md).

---

## Mise à jour des données

Le workflow quotidien du dépôt agent pousse les JSON dans
`dashboard/public/data/` et crée un commit `chore: update dashboard data`.
Render redéploie automatiquement sur ce push : aucune action manuelle.

Si le secret `DASHBOARD_REPO_TOKEN` ou `RENDER_DEPLOY_HOOK_URL` n'est pas
configuré côté agent, la synchronisation est ignorée et le site conserve les
dernières données publiées : copie alors les JSON à la main dans
`public/data/` puis pousse.

---

## Sécurité

- CSP stricte, `connect-src 'self'` : le site ne contacte aucun domaine externe.
- `X-Frame-Options: DENY`, HSTS, `Referrer-Policy` stricte, COOP/CORP.
- Aucune clé, aucun secret dans le bundle.
- `npm audit` en CI, Dependabot sur npm et GitHub Actions.

Voir [SECURITY.md](SECURITY.md).

---

## Licence

MIT — voir [LICENSE](LICENSE).
