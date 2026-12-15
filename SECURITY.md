# Sécurité — dashboard

Le dashboard est un site statique. Sa surface d'attaque est donc réduite à trois
choses : le contenu HTML/JS servi, les dépendances npm, et l'intégrité des
données JSON publiées.

L'API, le copilote et les garde-fous SQL sont documentés dans
[SECURITY.md du dépôt agent](https://github.com/grimael/opendataviz-agent/blob/main/SECURITY.md).

## En-têtes (public/_headers)

| En-tête | Valeur |
|---|---|
| `Content-Security-Policy` | `default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `connect-src 'self'`, `script-src 'self' 'unsafe-inline'` |
| `Strict-Transport-Security` | 1 an, `includeSubDomains` |
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | caméra, micro, géolocalisation, paiement, USB désactivés |
| `Cross-Origin-Opener-Policy` | `same-origin` |
| `Cross-Origin-Resource-Policy` | `same-origin` |

`connect-src 'self'` est volontaire : le site ne contacte **aucun** domaine
externe. Les données arrivent avec le build, les exports sont générés dans le
navigateur.

> `script-src 'unsafe-inline'` est requis par les scripts inline d'Astro.
> Le retirer demanderait des hashes ou des nonces générés au build.

## Données

- Aucune clé, aucun secret, aucun identifiant dans le bundle.
- Les JSON publiés sont validés par le build : un fichier manquant fait échouer
  la compilation au lieu de produire une page vide.
- Les valeurs imputées restent signalées (`is_imputed`, `status`) : le site ne
  présente jamais une estimation comme une observation officielle.

## Chaîne d'approvisionnement

- `npm ci` (lockfile verrouillé) en CI et au build.
- `npm audit --omit=dev --audit-level=high` en CI.
- Dependabot surveille npm et GitHub Actions.
- Les polices et logos sont auto-hébergés : pas de requête vers un CDN tiers.

## Signaler un problème

Ouvre une issue privée ou contacte le mainteneur. Ne publie pas de détail
exploitable dans une issue publique.
