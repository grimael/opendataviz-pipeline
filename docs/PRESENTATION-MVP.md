# OpenDataViz Intelligence Platform — présentation du MVP

**Date** : 29 novembre 2026
**Branche livrée** : `feat/phase1-data-foundation` (dernier commit `0da12d9`)
**CI** : 4 jobs verts — backend (134 tests), frontend, dbt, orchestration

---

## 1. La vision

OpenDataViz est une **plateforme d'intelligence économique africaine** :

- 54 pays, 60 indicateurs, 2 sources officielles (World Bank WDI, IMF WEO) ;
- données observées, imputées par ML et projetées, avec provenance ;
- API versionnée et copilote ancré sur les données ;
- 5 pages produit : Overview, Explorer, Country Intelligence, API Marketplace, Copilote.

Le problème résolu : les données africaines sont dispersées, inégales et peu
actionnables. OpenDataViz les unifie, les documente et les rend interrogeables.

---

## 2. Ce qui a été livré

### Phase 1 — fondation data

| Brique | Détail |
|---|---|
| Ingestion World Bank | dlt, 60 indicateurs, 54 pays |
| Ingestion IMF WEO | SDMX 2.1, 7 indicateurs macro, projections |
| Archive brute | Parquet versionné `vintage=YYYY-MM-DD` + manifeste SHA-256 |
| Validation | Pandera avant publication de chaque vintage |
| Transformation | dbt : staging → union → `mart_country_indicator_year` |
| Orchestration | Dagster : 3 assets, job quotidien, schedule 06:00 UTC |
| CI | 4 jobs, 134 tests, ruff, build Astro |

### Phase 2 — produit

| Page | Route | Contenu |
|---|---|---|
| Overview | `/` | recherche pays, KPI, carte, classements, modal |
| Explorer | `/explorer/` | filtres pôle/indicateur/région/revenu/année, top 15, tableau, CSV |
| Country Intelligence | `/country/{ISO3}/` | 54 fiches : scores, couverture, trajectoire, projections, rangs |
| Copilote | `/assistant/` | questions en langage naturel, citations, outils |
| API Marketplace | `/marketplace/` | paliers, catalogue, curl, statut live |

---

## 3. L'architecture

```
World Bank API ─┐
                ├─ dlt → archive Parquet versionnée → DuckDB
IMF WEO API ────┘         (manifeste + SHA-256 + licence)
                                   │
                                   ▼
                         dbt staging → union → mart
                                   │
                    ┌──────────────┼──────────────┐
                    ▼              ▼              ▼
                 FastAPI v1     Dashboard      Dagster
                 /v1/...        statique       (orchestration)
                    │              │
                    └──────┬───────┘
                           ▼
                    Copilote LangGraph
```

**Choix structurants** :

- Python/dlt pour l'ingestion, SQL/dbt pour la transformation, Python pour
  l'API et les agents : chaque couche utilise le bon langage.
- Tout vintage est archivé **avant** d'être chargé ; une réponse API malformée
  ne peut pas devenir une donnée publiée.
- Les scores sont *coverage-aware* : la part observée est toujours exposée.
- Le copilote fonctionne **sans clé LLM** : réponses déterministes, sourcées.

---

## 4. Design — « Africa Intelligence Terminal »

La refonte visuelle abandonne le SaaS bleu clair générique pour une identité de
**terminal d'intelligence économique** :

- **Fond nuit profond** (`#050a12`) avec grille subtile, halos cyan/ambre ;
- **Typographie** Sora pour les titres, Manrope pour l'interface, JetBrains Mono
  pour les chiffres ;
- **Couleurs** cyan signal, ambre, corail, indigo — une couleur par pôle ;
- **Shell** : sidebar compacte 248 px avec qualité des données et CTA API,
  header sticky avec recherche pays globale et raccourci API v1 ;
- **Overview** éditorial : hero « L'Afrique en chiffres, en clair. », recherche
  pays, couverture live, KPI denses ;
- **Densité maîtrisée** : panneaux sombres, bordures fines, axes de graphiques
  compacts, tableaux lisibles ;
- **Mobile** vérifié à 390 px : aucun débordement horizontal, navigation
  coulissante, grilles qui se réorganisent.

Contrôle qualité : captures Playwright sur les 5 pages en 1440 px et 390 px,
mesure du `scrollWidth`, test réel du Copilote dans l'interface.

## 5. Les 5 pages en détail

### Overview

Recherche instantanée parmi 54 pays, KPI continentaux, carte choroplèthe,
top 10 PIB, répartition régionale, modal pays avec lien vers la fiche complète.

### Explorer

Filtres croisés (pôle, indicateur, région, revenu, année), inclusion des
valeurs estimées, KPI, graphique top 15, tableau complet, export CSV, liens
vers les fiches pays.

### Country Intelligence

Pour chaque pays : scores économie/santé/éducation/infrastructures (percentiles
continentaux), couverture observée, lecture rapide (forces/faiblesses),
trajectoire observé/imputé/projeté, projections fiables (MASE), rangs Afrique
et régionaux. Hydratation par `/v1/countries/{iso3}/intelligence` avec repli
statique.

### Copilote

Graphe LangGraph : `classify → collect → answer`. Détecte pays, indicateur et
intention ; interroge l'entrepôt ; répond avec citations World Bank / IMF /
projections. Exemples : « Quel est le PIB du Kenya ? », « Compare le Kenya et
le Nigeria ».

### API Marketplace

Paliers Explorer/Pro/Enterprise, catalogue d'endpoints, exemples curl, statut
live via `/v1/meta`. L'API est versionnée (`/v1`) et documentée par OpenAPI.

---

## 6. Chiffres clés

| Indicateur | Valeur |
|---|---|
| Pays couverts | 54 |
| Indicateurs | 60 |
| Sources officielles | 2 (World Bank, IMF) |
| Pages générées | 65 (54 fiches + 11 pages) |
| Tests | 134 |
| Nœuds dbt | 27 (PASS) |
| Jobs CI | 4 |
| Endpoints v1 | 3 (+ routes legacy) |

---

## 7. Qualité et preuves

- **Tests** : 134 passed, dont ingestion, dbt, API, copilote, orchestration.
- **CI** : backend Python 3.12, frontend Node 22, dbt DuckDB, Dagster.
- **Données** : archive versionnée, manifeste, SHA-256, validation Pandera,
  tests dbt (unicité, not_null, valeurs acceptées).
- **Traçabilité** : chaque réponse du copilote cite ses sources ; chaque
  vintage est reproductible.

---

## 8. Limites assumées

| Sujet | État |
|---|---|
| Déploiement Render | code poussé, déploiement à déclencher |
| Clés API / quotas | page marketplace, application en V2 |
| Cartographie avancée | Leaflet actuel ; MapLibre/Deck.gl en V2 |
| Clé LLM production | expirée ; le copilote déterministe contourne |
| `run_id` dans les Parquet | contrat brut v2 |

---

## 9. Prochaines étapes

1. Merger la branche dans `main` et déployer.
2. Vérifier en production `/v1/meta`, `/marketplace/`, les fiches pays.
3. V2 : clés API/quotas, MapLibre/Deck.gl, provenance ligne à ligne,
   enrichissement LLM du copilote, nouvelles sources.

---

## 10. Artefacts

- Rapports Phase 1 : `audit/PHASE1/10-slice2-validation.md`, `12-slice3-validation.md`, `13-slice4-validation.md`
- Rapports Phase 2 : `audit/PHASE2/01` à `07`
- ADR : `audit/PHASE1/11-adr-transformation-dbt.md`
- Code : `ingest/`, `transform/`, `orchestration/`, `api/`, `dashboard/`

## 11. Enrichissements produit (dernière passe)

- **Cartographie** : fond sombre Esri, choroplèthe + bulles proportionnelles, légende min/max, palmarès top 5 / à surveiller, clic pays.
- **Overview** : KPI resserrés, nouveaux graphiques croissance vs inflation et couverture par pôle.
- **Country Intelligence** : radar des quatre scores, trajectoire compacte, rangs visibles.
- **Bibliothèque de données** : 60 indicateurs, recherche, filtres, aperçu + graphique, téléchargements CSV/Excel/Stata/SPSS/Parquet (observé ou complet), export du catalogue.
- **Analysis Studio** : sélection manuelle X/Y par pôle, 5 types de graphiques, groupes région/revenu/pôle, presets, corrélation de Pearson, top/flop, matrice de corrélation, exports PNG/CSV.
- **Copilote** : deux colonnes, prompts classés, réponses avec outils, citations cliquables, suggestions de suivi, panneau de contexte.

Les sources restent **World Bank WDI** et **IMF WEO** à ce stade ; l'architecture d'ingestion est prête pour l'ajout de nouvelles sources.

### Dernière itération design (retours utilisateur)

- **Overview** : suppression des KPI génériques et des donuts ; carte + palmarès, top 10, croissance, espérance de vie, croissance vs inflation, couverture.
- **Explorer** : tableau supprimé ; modes **Classement / Distribution / Régions / Nuage**, filtres remontés, extrêmes cliquables.
- **Studio** : refonte en **studio éditable multi-panneaux** : ajouter, configurer, dupliquer, déplacer, redimensionner, supprimer ; drawer de configuration ; filtres globaux visibles ; exports PNG/CSV par panneau.
- **Données** : **multi-sélection** d'indicateurs, export groupé **CSV / Excel / Parquet** via `/export/bundle`, plus de tableau lourd, fiche détaillée seulement pour une sélection unique.
- **Copilote** : console plein écran (panneau latéral supprimé), prompts, citations et outils dans les messages.
- **Nettoyage** : graphiques extrêmes filtrés (2–98e percentile) pour éviter qu'un outlier écrase l'échelle.

**Sources** : toujours World Bank WDI + IMF WEO ; l'architecture d'ingestion est prête pour de nouvelles sources.

### Studio v3 — palette complète

- **13 types** : nuage, bulles, ligne, aire, barres classement, barres groupées, barres empilées, histogramme, donut, radar, aire polaire, heatmap de corrélation, boîtes à moustaches.
- **Sélecteur de variables** searchable : X unique, Y multiples (jusqu'à 6, groupés par pôle), taille, groupe ; chips des Y dans chaque panneau.
- Panneaux toujours éditables (ajouter, configurer, dupliquer, déplacer, redimensionner, supprimer), imports/exports PNG/SVG/CSV.
- Heatmap et boîtes à moustaches en SVG natif, corrélations calculées avec n par paire.
- Nuages robustes aux outliers (2–98e percentile).
- Console Copilote agrandie (max 1152 px, hauteur 74dvh).

### Refonte lumière & corrections UX

- **Identité claire éditoriale** : papier chaud, jade profond, terracotta et or ; **Fraunces** pour les titres, Manrope pour l'interface, JetBrains Mono pour les chiffres.
- **Studio** : filtres **strictement locaux à chaque panneau** (année, région, revenu, imputées) ; les défauts ne touchent que les nouveaux panneaux ; chips de périmètre cliquables.
- **Overview** : suppression du popup de carte qui restait derrière la modale ; modale plein écran renforcée ; graphiques sur 2 colonnes, hauteurs augmentées, axes non tronqués.
- **Explorer** : ajout d'une grille « Tous les pays » (54 cartes) pour ne plus perdre la vue complète après suppression du tableau.
- **Copilote** : console élargie à 1152 px.
- **Mobile** : scrollWidth = viewport vérifié sur Overview, Explorer, Studio, Données, Copilote.
