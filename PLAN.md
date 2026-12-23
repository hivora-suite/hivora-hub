# PLAN — hivora-hub

> **Hub SI quotidien** : Dashboard veille (RSS cyber) + Inventaire manuel (CMDB légère) + Éditeur schémas réseau (Excalidraw) — Complémentaire à Hivora Panel (infra/ops), focus archi/SI/veille.

---

## 1. État actuel

**307 nœuds, 531 arêtes, 16 communautés**

| Communautés clés | Contenu | Cohésion |
|------------------|---------|----------|
| 0 | Config/build (package.json, next.config, tsconfig, deps) | 0.05 |
| 1 | App shell + UI primitives + DA (layout, page, brand, card, button, input, globals.css) | 0.10 |
| 2 | Providers + i18n + prefs + api client error | 0.10 |
| 3 | API client types (board, budget, project, user, etc.) | 0.08 |
| 4 | Ask + CodeView + Copy + Button variants + useI18n | 0.16 |
| 5 | API hooks (board, budget, project, user, plan, events) | 0.09 |
| 6 | Docker Compose (frontend + backend mock) | 0.09 |
| 7 | Hooks spécialisés (useBoard, useBudget, useProject, etc.) | 0.10 |

**God nodes (hubs transverses)** : `cn()` (41), `api()` (26), `react` (19), `compilerOptions` (16), `AskProvider` (10), `useI18n` (9), `Button` (8), `SheetContent` (8), `frontend` docker (8), `Providers` (7)

**Insight** : L'existant est une **base DA + auth + API client complète** (copiée de hivora-project). Prêt pour construire les features métier.

---

## 2. Vision & Exigences (user)

### Objectif principal
Interface de gestion **quotidienne** du SI : on s'y connecte chaque matin.

### 3 piliers
1. **Dashboard accueil** : date/heure + flux RSS cyber (catégorisables, import OPML) + widgets état SI
2. **Inventaire assets (CMDB légère)** : CRUD manuel équipements (réseau, serveurs, VM, VLAN, IP, rôles, sites)
3. **Éditeur schémas réseau** : Excalidraw embed, shapes réseau (routeur, switch, FW, serveur, cloud), liaisons (VLAN, IP), métadonnées `assetId` ↔ CMDB

### Auth
- **Hybride** : Local (nom d'utilisateur/mot de passe + TOTP) **+** OIDC (Hivora Panel, comptes existants seulement)
- **Politique de Hivora Panel** (2026-12-18, règles internes du projet, « Sécurité ») : pas d'inscription, comptes créés par un admin avec mot de passe temporaire, compte initial `admin` (`hivora-hub bootstrap`), sessions opaques + CSRF, 5 échecs puis délai exponentiel, TOTP obligatoire en mode public

### Relation Hivora Panel
- **Complémentaire** : Panel = infra/ops (déploiement, conteneurs, backups) ; Hub = SI/archi/veille/cartographie

---

## 3. Architecture technique verrouillée

| Couche | Choix | Justification |
|--------|-------|---------------|
| Front + API | Next.js 16 **mode serveur** (`output: standalone`) + React 19 + Tailwind 4 | Routes API auth + proxy RSS ; image `node:24-alpine` (décision 2026-12-18, remplace l'export statique nginx) |
| Conteneur | Une image (amd64/arm64), `node:24-alpine` figé par digest, `deploy/compose.yaml` calqué sur le planner (`HIVORA_HUB_BIND`, `HIVORA_HUB_ACCESS=lan|public`, read_only, cap_drop ALL) | Secrets JWT générés dans le volume ; cookies `Secure` en mode public |
| DA | Thème du **panel** (pierre + miel/doré), pas celui du planner (violet) ; **mise en page propre au Hub** : barre de navigation en haut (Accueil, Veille, Inventaire, Schémas, Utilisateurs), pas de barre latérale ; **style éditorial** : pierre neutre et grain de papier, police du panel (Outfit) partout, panneaux plats séparés par des filets, doré réservé aux accents | Décision 2026-12-18 ; pas de page publique pour l'instant (vitrine plus tard) |
| State | TanStack Query + Zustand | Déjà en place, pattern connu |
| Auth local | `bcryptjs` + `otplib` (TOTP) | Zéro déps lourdes, standard |
| Auth OIDC | `openid-client` (PKCE, discovery Panel) | Standard, sécurisé |
| RSS | `/api/rss/proxy` (rss-parser côté serveur, authentifié) → stockage/règles dans Dexie côté navigateur | CORS des flux |
| Diagrammes | `excalidraw` + `@excalidraw/excalidraw` (npm, pas iframe) | Bindings assets, contrôle total |
| Persistance | **Base SQLite chiffrée** (SQLCipher, `lib/server/vault.mjs`, `HIVORA_HUB_DB`, défaut `data/hub.db`) : comptes, sessions, journal, puis données d'infrastructure ; **Dexie.js** : veille RSS et préférences | Décision 2026-12-18 : une gestion multi-sites façon NetBox exige une source de vérité partagée et protégée (rôles vérifiés par le serveur) |
| Chiffrement | Clé racine (secret Docker hors volume, ou phrase de passe en mode scellé) → DMK enveloppée → sous-clés HKDF ; base AES-256 + HMAC-SHA512 ; champs sensibles AES-256-GCM ; mots de passe Argon2id + sel + pepper | Guide crypto ANSSI (RGS B1), règles internes du projet |
| Traçabilité | Table `audit` append-only, chaînée HMAC, tout est tracé (connexions, refus, changements, CLI) | Exigence 2026-12-18 |
| RAM | Sobriété : coûts fixés (Argon2id 19 MiB, cache SQLite 2 MiB, pas de mmap), lectures paginées/en flux | Exigence 2026-12-18 ; repos mesuré ≈ 50 MiB |
| Shapes réseau | Bibliothèque custom (SVG) + connecteurs "câbles" | Métier: VLAN, IP, type lien |

---

## 4. Roadmap par lots (1 lot = 1 session)

### Gestion par organisation (façon NetBox) — décidée 2026-12-18
- **Lot 0 — Base chiffrée + traçabilité** ✅ (2026-12-18) : SQLCipher, hiérarchie de clés, mode scellé, Argon2id, audit chaîné, page Journal, CLI (`audit-verify`, `backup`, `rotate-key`, `init-sealed`), `check-vault`.
- **Lot A — Organisations et sites** ✅ (2026-12-18) : tables `organization`, `site`, `site_diagram` (`lib/server/orgs.mjs`), routes `/api/orgs/…` (lecture : viewer ; sites et schémas : operator ; organisations et suppression de site : admin ; tout tracé), pages `/organisations` → organisation (chiffres, tableau des sites) → site (onglet **Schéma** en premier : Excalidraw enregistré sur le serveur, versionné, conflit 409 ; onglets Équipements, Baies, IPAM, Câbles affichés avec leur lot). Démo « Hivora » (Siège, Datacenter) une fois par base (`user_version`). Tests : `scripts/check-orgs.mjs`, étape rôles dans `scripts/check-auth.mjs`.
  - Écarts décidés le 2026-12-18 : **clé par organisation** reportée au lot B (aucun champ secret avant les équipements) ; **Inventaire et Schémas** retirés de la navigation le 2026-12-18 à la demande (pages `/assets` et `/network` encore accessibles par URL, données Dexie à migrer au lot B) ; **« derniers changements »** de l'organisation reporté (le journal est réservé aux admins : à exposer par une vue filtrée et sans secret).
- **Hivora Sketch** (2026-12-18, en cours) : éditeur de schémas dans un dépôt frère `../hivora-sketch`, paquet sur Excalidraw (pas de fork : points d'extension publics), livré au hub par archive `vendor/hivora-sketch-<version>.tgz` (`npm run release` dans hivora-sketch, puis `npm install ./vendor/…`). Fait (0.2.1) : menu et accueil Hivora, palette de 12 équipements réseau en formes natives (suivent trait esquissé/droit, couleurs, police, redimensionnables), placement sans chevauchement ; onglet Schéma des sites = aperçu en lecture seule (`SketchPreview`, zone de présentation tracée à la souris, rangée dans `hivora.view`), bouton Éditer = éditeur plein écran. À faire : panneau Propriétés (hostname, IP, VLAN, rôle, notes dans `customData`), liaisons typées (cuivre, fibre, Wi-Fi, VPN).
- **Lot B1 — Équipements** ✅ (2026-12-18) : table `device` sous le site (`lib/server/devices.mjs` : nom unique par site, rôle, éditeur, modèle, version, n° de série, IP de gestion validée, statut, notes), liste paginée (200) avec recherche serveur ; **clé par organisation** (`vault.mjs`, sous-clé `org`) ; accès (identifiant, mots de passe, SNMP, notes sensibles) scellés avec elle, liés à l'équipement, révélés par opérateur/admin et tracés (`device.reveal`) ; un site avec équipements n'est plus supprimable (`site_not_empty`). Onglet **Équipements** du site, nombre d'équipements sur l'organisation. **Croisement avec les failles** : `GET /api/devices/vendors` (agrégats par éditeur), colonne Failles par équipement (clic → Veille filtrée), filtre « Mon parc » et badge « N équip. » dans les failles (correspondance d'éditeur souple, `sameVendor`). Tests : `check-orgs`, `check-auth`, `check-vulns`.
- **Lot B3 — Import de l'ancien inventaire** ✅ (2026-12-20) : sur la page d'un site (opérateur, admin), un encart apparaît tant que le navigateur garde des assets ou des schémas Dexie : « Importer N équipements » (rôle converti, première IP valide en IP de gestion, OS en version, le reste — nom d'hôte, autres IP, VLAN, environnement, ancien site, baie, étiquettes, notes — dans les notes), et un bouton par schéma, qui devient le schéma du site (confirmation s'il en remplace un non vide : pas d'historique côté serveur). Chaque élément importé est retiré du navigateur ; un échec (nom déjà pris…) est listé et l'élément reste. Pages `/assets` et `/network`, `useAssets`, `useDiagrams`, `lib/db/assets.ts` supprimés ; tables Dexie gardées pour l'import. Mapping pur `lib/legacy/import.ts`, test `scripts/check-legacy.mjs`. Limite : liens schéma ↔ asset (`assetBindings`) non repris (lot D).
- **Lot B2 — Baies** ✅ (2026-12-20) : table `rack` sous le site (`lib/server/racks.mjs` : nom unique par site, hauteur 1 à 60 U, 42 par défaut, notes, 100 baies par site au plus) ; l'équipement porte sa place (`rack_id`, `rack_u` = unité la plus basse, `u_height`), posée par `PATCH …/devices/<id>` et vérifiée (baie du même site, dans la hauteur, aucune unité partagée : 409 `rack_overlap`) ; hauteur d'une baie non réductible sous un équipement (409 `rack_too_small`) ; supprimer une baie laisse ses équipements sur le site, hors baie ; supprimer le site emporte ses baies. Routes `/api/orgs/…/racks` (lecture : viewer ; le reste : operator ; `rack.create`/`update`/`delete` tracés). Onglet **Baies** : liste avec occupation, vue de face (U du haut en haut), clic sur une unité libre → placer un équipement hors baie (recherche), clic sur un équipement → déplacer, changer sa hauteur, le retirer. Tests : `check-orgs`.
  - Corrigé au passage : la confirmation (`ask`) renvoyait `""`, lu comme une annulation : les suppressions (équipement, site, organisation) et « fermer sans enregistrer » ne faisaient rien.
  - Pas fait : face arrière, demi-profondeur, la baie dans le tableau des équipements.
- **Exports des visuels** (2026-12-20) : bouton « Exporter » (`components/ExportMenu.tsx`), tout dans le navigateur, sans dépendance ni appel serveur, jamais d'accès chiffré. **Schéma** : PNG (×2, fond blanc) et SVG via `exportToSvg` d'Excalidraw, de la zone de présentation et du schéma entier quand une zone existe, et la source `.excalidraw`. **Baies** : vue de face dessinée en SVG autonome (`lib/export/racks-svg.ts`, couleurs et police fixes), une baie ou toutes côte à côte, en PNG (`svgToPng`, canvas, 8000 px au plus) ou SVG. Test : `scripts/check-export.mjs`.
- **Fenêtre équipement** (2026-12-20) : création et modification en sections (tuiles de rôle avec icône, statut en boutons, matériel, réseau avec contrôle de l'IP, notes, accès chiffrés repliés, mots de passe affichables), boutons fixés en bas.
- **Lot B (texte initial)** : équipements et baies sous les sites ; migration des assets et schémas Dexie vers le serveur, puis suppression des pages `/assets` et `/network` ; clé de chiffrement par organisation (enveloppée par la DMK) ; secrets d'équipement scellés, révélation tracée.
- **Lot C** : IPAM (préfixes, VLAN, IP, occupation, doublons).
- **Lot D** : lien schéma ↔ équipements, câbles.


### Lot 1 — MVP Dashboard + Auth hybride ⭐ **EN COURS**

> 2026-12-18 : code lots 1-3 écrit, `tsc` + `next build` OK, auth locale/TOTP/proxy RSS testés en local (curl). Premier compte créé = admin (pas de mot de passe par défaut). Reste : test navigateur, OIDC contre un vrai Panel, rate-limit login, changement de mot de passe (stub), `lib/excalidraw/` (shapes métier).
- [ ] `lib/auth/` : local (register/login/pwd/TOTP/JWT) + OIDC config + session store
- [ ] `app/(auth)/` : `/login`, `/register`, `/oidc-callback`, `/setup-totp`
- [ ] `app/(dashboard)/layout.tsx` : sidebar nav, header (date/heure, user, theme), responsive
- [ ] `app/(dashboard)/page.tsx` : Dashboard avec 3 widgets
- [ ] `components/dashboard/DateTimeWidget.tsx` : date/heure timezone user
- [ ] `components/dashboard/RssFeedWidget.tsx` : import OPML/URL, catégories, filtres, lecture différée, IndexedDB cache
- [ ] `components/dashboard/QuickLinksWidget.tsx` : raccourcis Panel, projets, diagrammes, imports
- [ ] `components/dashboard/SiStatusWidget.tsx` : compteurs assets, diagrammes, alertes non lues
- [ ] `lib/rss/` : fetch, parse, categorize (règles user), OPML import/export
- [ ] `lib/db/` : Dexie schema (users, feeds, articles, assets, diagrams, prefs)
- [ ] `hooks/useAuth`, `useRss`, `useDashboard`

**Critères done** : Connexion locale + OIDC fonctionnelle, dashboard affiché avec 3 widgets, RSS importable, persistance IndexedDB.

---

### Lot 2 — Inventaire Assets (CMDB légère)
- [ ] `app/assets/page.tsx` : Liste/table (TanStack Table) + filtres + recherche
- [ ] `app/assets/new/`, `/[id]/edit` : Formulaire équipement
- [ ] `components/assets/AssetForm.tsx` : Types (router, switch, fw, server, vm, ap, lb, storage, other), champs : hostname, IP(s), VLANs, OS, rôle, env, site, rack, tags, notes
- [ ] `components/assets/CsvImport.tsx` : Drag-drop CSV, mapping colonnes, preview, import
- [ ] `components/assets/AssetTable.tsx` : Colonnes configurables, tri, pagination, actions (edit, delete, view diagram)
- [ ] `lib/db/assets.ts` : CRUD Dexie + index (site, env, type, tag)
- [ ] `hooks/useAssets`

**Critères done** : CRUD complet, import CSV, liaison vers diagramme (bouton "Voir dans le schéma").

---

### Lot 3 — Éditeur Excalidraw Réseau
- [ ] `app/network/page.tsx` : Full-screen Excalidraw embed
- [ ] `components/network/ExcalidrawEditor.tsx` : Wrapper, toolbar custom, save/load IndexedDB
- [ ] `components/network/ShapeLibrary.tsx` : Shapes réseau (router, switch, firewall, server, vm, cloud, ap, lb, storage, database, user, internet) + connecteurs "câble" (props: VLAN, IP, type, bande passante)
- [ ] `components/network/AssetBinding.tsx` : Clic shape → picker asset (depuis CMDB) → metadata `assetId` + sync props (IP, hostname)
- [ ] `lib/excalidraw/serialization.ts` : Save JSON Excalidraw natif + export PNG/SVG/PDF
- [ ] `lib/excalidraw/versioning.ts` : Historique local (IndexedDB) + restaurer
- [ ] `hooks/useDiagrams`, `useExcalidraw`

**Critères done** : Schéma réseau créé, shapes métier, liaison assets bidirectionnelle, export multi-format, versioning.

---

### Lot 4 — Intégrations & Polish
- [ ] Sync Panel (OIDC) : découverte projets, liens profonds `/project/:id`
- [ ] Notifications : nouvelles alertes RSS (badge + toast + son optionnel)
- [ ] Raccourcis clavier : `g d` dashboard, `g a` assets, `g n` network, `/` search global
- [ ] PWA : manifest, service worker (Workbox), offline-read RSS/articles
- [ ] Tests Playwright : auth flow, dashboard widgets, diagramme save/load, assets CRUD
- [ ] Settings : thème, timezone, langue, flux RSS, notifications, backup/restore IndexedDB

---

## 5. Structure dossiers cible

```
hivora-hub/
├── app/
│   ├── (auth)/
│   │   ├── login/page.tsx
│   │   ├── register/page.tsx
│   │   ├── oidc-callback/page.tsx
│   │   └── setup-totp/page.tsx
│   ├── (dashboard)/
│   │   ├── layout.tsx
│   │   ├── page.tsx
│   │   └── loading.tsx
│   ├── assets/
│   │   ├── page.tsx
│   │   ├── new/page.tsx
│   │   └── [id]/edit/page.tsx
│   ├── network/
│   │   └── page.tsx
│   └── settings/page.tsx
├── components/
│   ├── auth/
│   │   ├── LoginForm.tsx
│   │   ├── RegisterForm.tsx
│   │   ├── TotpSetup.tsx
│   │   └── OidcButton.tsx
│   ├── dashboard/
│   │   ├── DateTimeWidget.tsx
│   │   ├── RssFeedWidget.tsx
│   │   ├── QuickLinksWidget.tsx
│   │   └── SiStatusWidget.tsx
│   ├── assets/
│   │   ├── AssetTable.tsx
│   │   ├── AssetForm.tsx
│   │   └── CsvImport.tsx
│   ├── network/
│   │   ├── ExcalidrawEditor.tsx
│   │   ├── ShapeLibrary.tsx
│   │   ├── AssetBinding.tsx
│   │   └── Toolbar.tsx
│   └── ui/ (existantes)
├── lib/
│   ├── auth/
│   │   ├── local.ts      # bcrypt, jwt, totp
│   │   ├── oidc.ts       # openid-client, PKCE
│   │   ├── session.ts    # cookies, refresh
│   │   └── types.ts
│   ├── rss/
│   │   ├── fetch.ts      # worker, parse, categorize
│   │   ├── opml.ts       # import/export
│   │   └── types.ts
│   ├── db/
│   │   ├── index.ts      # Dexie instance
│   │   ├── schema.ts     # tables, indexes
│   │   ├── assets.ts
│   │   ├── diagrams.ts
│   │   ├── feeds.ts
│   │   └── auth.ts
│   ├── excalidraw/
│   │   ├── shapes.ts     # shape definitions
│   │   ├── serialization.ts
│   │   ├── versioning.ts
│   │   └── asset-binding.ts
│   └── utils.ts (existant)
├── hooks/
│   ├── useAuth.ts
│   ├── useRss.ts
│   ├── useAssets.ts
│   ├── useDiagrams.ts
│   └── useExcalidraw.ts
└── types/
    ├── asset.ts
    ├── diagram.ts
    ├── feed.ts
    └── auth.ts
```

---

## 6. Décisions détaillées (pour éviter les re-discussions)

### Auth local
- JWT access (15min) + refresh (7j) en **httpOnly secure cookies**
- `bcryptjs` cost 12 pour pwd
- TOTP : `otplib` (RFC 6238), QR code via `qrcode-generator` (déjà en dep)
- Rate limit login : 5 essais/15min par IP (stocké IndexedDB + backend plus tard)

### OIDC (Hivora Panel)
- Discovery endpoint : `HIVORA_PANEL_OIDC_ISSUER` (env)
- PKCE obligatoire, `state` + `nonce`
- Scopes : `openid profile email groups`
- Mapping groups → rôles hub (admin, editor, viewer)
- Fallback local si OIDC indisponible

### RSS
- Web Worker : fetch toutes les 30min (configurable)
- `rss-parser` tolérant (RSS 2.0, Atom, JSON Feed)
- Catégorisation : règles user (mots-clés, regex, source) → tags
- Stockage : articles (titre, lien, résumé, date, source, tags, lu, favori) dans IndexedDB
- Lu / non lu (décision 2026-12-19) : un article ouvert est grisé, rien de plus ; pas de compteur, de filtre ni de « tout marquer comme lu ». Le compteur de l'accueil et de la cloche donne les **nouveaux articles du jour** (publiés depuis minuit, parmi les 500 chargés).
- OPML import/export pour portabilité

### Failles (fait le 2026-12-18)
- Onglet **Failles** de la Veille (`/veille#failles`) et bloc **Failles** de l'accueil : une ligne par CVE.
- **Toutes les CVE** (2026-12-23) : le NVD (NIST, `services.nvd.nist.gov`) donne chaque CVE publiée, tous éditeurs, sans mot-clé (rien de l'inventaire ne sort). 30 jours au premier chargement (environ 22 000 CVE, plus récentes d'abord), puis au plus toutes les heures ce qui a changé ; 90 jours gardés dans le navigateur (Dexie v4, table `nvd`). Éditeurs, produits, plages de versions (`lib/vulns/nvd.ts` ; illisible = « à vérifier »), CVSS, description anglaise. Le serveur respecte la limite du NVD sans clé (5 requêtes par 30 s, partagée entre les utilisateurs). EPSS de toutes une fois par jour.
- **Essentiel** (2026-12-23, affichage par défaut, 7 jours) : critiques (CVSS 9 et plus, ou pas encore notées, sauf noyau Linux) de « Mes technos », graves (7 et plus) du parc, et de tout éditeur les exploitées (KEV), en alerte CERT-FR ou dans l'actu. « Mes technos » est prérempli (`KNOWN_TECHS`, sans Google : trop de volume) et se règle à l'étoile. « Tout » montre l'ensemble ; une recherche porte toujours sur tout.
- Autres sources : avis et alertes CERT-FR (version JSON de chaque article des flux, nouveau domaine `cert.cyber.gouv.fr`), CISA KEV (exploitées, rançongiciels ; entrées des 90 derniers jours même sans avis), FIRST EPSS (probabilité d'exploitation).
- Filtres partagés entre l'accueil et la Veille : éditeur (menu **Technologies** : recherche, cases à cocher, étoile ; « Tout » = aucun filtre d'éditeur), « Mes technos » (étoile, mémorisé), « Mon parc » (éditeurs des équipements, jamais actif d'office depuis le 2026-12-23), exploitées, alertes CERT-FR, « Dans l'actu », période, recherche (CVE, éditeur, produit, référence, titre d'article). Une phrase sous les filtres dit ce qui est listé.
- **Actu** : les 500 derniers articles des flux (hors avis CERT-FR eux-mêmes) sont parcourus pour les identifiants CVE ; chaque CVE affiche les liens vers les articles qui la citent, et une CVE citée seulement dans l'actu est listée (datée par l'article, titre à la place des technologies, score EPSS récupéré).
- Dates : **sortie** = première date connue (premier avis CERT-FR, ajout KEV, premier article, publication au NVD) ; **dernière activité** = la plus récente des mêmes, sur laquelle porte la période.
- Tris (menu aussi sur l'accueil) : **plus récentes** par défaut (date de sortie, puis priorité) ; **priorité** = touche mon parc > exploitée (KEV) > alerte CERT-FR > rançongiciel > dans l'actu > CVSS et EPSS, divisée par deux tous les 7 jours de dernière activité ; dans l'actu (nombre d'articles puis le plus récent) ; CVSS ; EPSS.
- Limite : le CERT-FR attribue les produits à l'avis entier, pas à chaque CVE ; une CVE hérite donc de tous les produits de son avis.
- **Croisement par produit et version** (2026-12-20, `lib/vulns/versions.ts`) : pour chaque équipement (éditeur, modèle, version du logiciel) et chaque CVE de son éditeur, verdict **concernée** (la version est dans une plage lue dans la description CERT-FR du produit : « 7.4.x antérieures à 7.4.5 », « 17.9.1 à 17.9.4 », « antérieures ou égales à », « postérieures ou égales à … et antérieures à … », « 6.4 toutes versions », versions `-h1`, `21.4R3-S5`), **non concernée** (produit connu et version hors de toutes les plages : plus comptée) ou **à vérifier** (pas de version, plage illisible, produit incertain, CVE connue par KEV ou l'actu seulement). Règle : dans le doute, « à vérifier », jamais « non concernée ». Modèle → logiciel des avis par une petite table (FortiGate → FortiOS, Catalyst → IOS XE, PA → PAN-OS, EX/SRX → Junos…), sinon le modèle lui-même. `GET /api/devices/vendors` regroupe par éditeur, modèle et version (500 groupes au plus). Colonne Failles : « N concernées · M à vérifier », clic → veille filtrée sur l'équipement ; badge des failles : « N équip. » (concernés) ou « N à vérifier ». Test : `scripts/check-versions.mjs`. Limite : la plage d'un avis vaut pour toutes ses CVE.
- **Modification groupée** des équipements (2026-12-20) : cases à cocher dans l'onglet Équipements, « Modifier la sélection » (version, éditeur, modèle, statut, rôle : seuls les champs cochés), un `PATCH` par équipement (chacun tracé), échecs listés et laissés sélectionnés.

### Schémas : enregistrement automatique et historique (fait le 2026-12-23)
- L'éditeur enregistre seul : 3 s après la dernière modification, au plus une fois toutes les 15 s (chaque enregistrement envoie la scène entière et écrit une entrée au journal), et aussi sur Ctrl+S, au changement d'onglet et à la fermeture. Les enregistrements passent un par un ; un conflit de version arrête l'enregistrement automatique (bouton Recharger).
- Historique serveur `site_diagram_history` : la version remplacée y est copiée en SQL (sans passer en mémoire) si la dernière entrée a plus de 5 min, si l'auteur change, ou avant une restauration ; 50 versions par site au plus. Liste sans les scènes ; une seule scène chargée à la fois pour l'aperçu.
- Restaurer = nouvelle version (annulable), opérateur et admin, tracé `site.diagram_restore`. Bouton « Historique » sur l'onglet Schéma du site. Ctrl+Z d'Excalidraw reste l'annulation pendant l'édition.

### Excalidraw shapes réseau
| Shape | Props métier |
|-------|--------------|
| Router | hostname, model, IPs (loopback + interfaces), ASN |
| Switch | hostname, model, VLANs, ports (nombre, type) |
| Firewall | hostname, zones, règles (ref), throughput |
| Server/VM | hostname, OS, IP, rôle, env, specs (CPU/RAM) |
| Cloud/Internet | provider, région, peering |
| Link (connecteur) | type (fibre, cuivre, wifi), VLAN, IP subnet, bandwidth, latency |

**Binding asset** : Double-clic shape → modal picker asset (recherche CMDB) → écrit `assetId` dans `customData` Excalidraw + sync props bidirectionnel.

---

## 7. Prochaine action immédiate

**Lancer Lot 1** — créer la structure `lib/auth/`, `lib/db/`, `lib/rss/`, `app/(auth)/`, `app/(dashboard)/`, `components/dashboard/*`.

Les fondations (DA, UI, config, Docker) sont **prêtes**. Le graphe confirme que l'existant est sain et modulaire.

---

*Mis à jour à chaque lot.*
