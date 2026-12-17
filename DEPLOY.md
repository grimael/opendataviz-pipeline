# Déploiement du dashboard (Render, gratuit)

Le dashboard est un site statique Astro. Il ne dépend d'aucun service au runtime :
toutes les données sont dans `dashboard/public/data/*.json`.

L'API et le copilote vivent dans le dépôt séparé
[opendataviz-agent](https://github.com/grimael/opendataviz-agent).

## Prérequis

- Un compte [Render](https://render.com) connecté à ton GitHub.
- Le dépôt poussé sur GitHub.

## Étape 1 — Créer le site statique

Sur Render : **New +** → **Static Site** → connecte le dépôt du dashboard.

| Champ | Valeur |
|---|---|
| Branch | `main` |
| Root Directory | `dashboard` |
| Build Command | `npm ci && npm run build` |
| Publish Directory | `dashboard/dist` |
| Node Version | 22 |

Variable d'environnement optionnelle :

| Clé | Valeur |
|---|---|
| `PUBLIC_SITE_URL` | URL canonique publique, ex. `https://opendataviz-dashboard.onrender.com` |

Sans cette variable, le site utilise l'URL de production par défaut définie dans
`astro.config.mjs` pour les liens canoniques, Open Graph et le sitemap.

## Étape 2 — Vérifier

Après le build :

- `/` : globe 3D Afrique, carte interactive et KPI se chargent ; un clic sur un
  pays ouvre directement sa fiche complète (avec l'indicateur courant) ;
- `/marketplace/` : catalogue, recherche, aperçu, Data Vault 3D et export CSV/JSON ;
- `/country/KEN/` : fiche pays complète, carte 3D au drapeau (flottement) ;
- `/statistiques/` : studio d'analyse figé (pages, panneaux, tiroirs Filtres /
  Visualisation, filtre pays, exports PNG/SVG/CSV) ;
- `/resources/` : pipeline ETL 3D et chaîne de traitement ;
- `/sitemap.xml` : pages statiques + 54 fiches pays.

Contrôle local avant de pousser :

```bash
cd dashboard
npm run build
npm run preview
```

## Mise à jour des données

Le workflow quotidien du dépôt agent pousse les JSON dans
`dashboard/public/data/` et crée un commit `chore: update dashboard data`.
Render redéploie automatiquement sur ce push : aucune action manuelle.

Si le secret `DASHBOARD_REPO_TOKEN` n'est pas configuré côté agent, la
synchronisation est ignorée et le site conserve les dernières données publiées.
Il suffit alors de copier les JSON à la main dans `public/data/` puis de pousser.

## Cache et en-têtes

`public/_headers` définit la CSP, HSTS et les règles de cache :

- `/data/*` : 24 h, `stale-while-revalidate` 7 jours ;
- `/_astro/*` et `/*.woff2` : 1 an, immuable.

Le fichier est compris par Render, Netlify et Cloudflare Pages.

## Dépannage

| Symptôme | Cause probable |
|---|---|
| `Données publiées absentes` au build | `public/data/` vide : lancer l'export du dépôt agent |
| Carte vide | `map-data.json` manquant ou régénéré incomplet |
| Anciennes données affichées | le commit de synchronisation n'est pas arrivé : vérifier `DASHBOARD_REPO_TOKEN` |
| Build Node échoue sur `astro check` | version de Node < 22.12 |
