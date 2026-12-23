# SEUIL

Application de suivi de musculation gamifiée. Chaque performance devient un score, le score détermine un rang de E à SSS, et une entité, **la Vigie**, assigne des directives quotidiennes. La force détermine le rang ; la régularité fait progresser le niveau.

> *Une nuit, la Vigie s'est allumée. Elle ne promet rien. Elle mesure.*

L'univers est original : les noms, les textes et la terminologie sont centralisés dans `config/lore.fr.json` et se changent sans toucher au code.

## État d'avancement

| Phase | Contenu | État |
| --- | --- | --- |
| 1 | Moteur de jeu (`lib/engine/`), configuration, tests | **Terminée** |
| 2 | Tracker : base SQLite locale, saisie de séance, bibliothèque d'exercices, historique, export/import | **Terminée** |
| 3 | Panneau de statut, direction artistique, messages de la Vigie, courbe du score, démo | **Terminée** |
| 4 | Directives : génération quotidienne, validation, série, zone rouge, rouille, Veille | **Terminée** |
| 5 | Failles, Gardiens, examen d'ascension, brèches, titres | **Terminée** |
| 6 | PWA : installation, hors ligne, mises à jour, carte de rang PNG | **Terminée** |

## Prérequis

- Node.js 22.12 ou plus récent
- npm 10
- Pour les tests de bout en bout : Chromium pour Playwright (`npx playwright install chromium` si besoin)

## Commandes

Installer les dépendances :

```bash
npm install
```

Lancer l'application en développement (http://localhost:3000) :

```bash
npm run dev
```

Construire la version statique (dossier `out/`). Le build écrit aussi `out/sw.js`, le service worker hors ligne :

```bash
npm run build
```

Servir la version construite (http://localhost:4173) :

```bash
npm run serve
```

Lancer les tests unitaires et de services (moteur, configuration, base SQLite en mémoire) :

```bash
npm test
```

Lancer les tests avec la couverture. La commande échoue si le moteur n'est pas couvert à 100 % (lignes, branches, fonctions, instructions) :

```bash
npm run coverage
```

Vérifier les types (TypeScript strict) :

```bash
npm run typecheck
```

Tout vérifier d'un coup, types puis tests et couverture :

```bash
npm run check
```

Lancer les parcours de bout en bout sur mobile, 360 et 390 px de large. Construis d'abord l'application, Playwright la sert lui-même :

```bash
npm run build
```

```bash
npm run e2e
```

Après une modification de `lib/db/schema.ts`, générer la migration et l'embarquer dans l'application :

```bash
npm run db:generate
```

Après une modification de `public/icons/icon.svg`, régénérer les icônes PNG (Chromium de Playwright) :

```bash
npm run icons
```

Le rapport de couverture HTML est écrit dans `coverage/index.html`.

## Organisation

```
app/            Pages Next.js (export statique, 100 % client) : statut, directives, séance, failles, titres, carte de rang, historique, exercices, réglages, bienvenue ; manifest.ts
components/     Interface : statut, tracker, bilan, Vigie (system-overlay), emblèmes de rang, icônes géométriques
  ui/           Primitives shadcn/ui (Button, Progress) restylées : biseaux, cyan lumineux, capitales condensées
  charts/       Radar des statistiques et courbe du score (SVG)
  rank-card/    Dessin de la carte de rang sur canvas
  pwa-provider  Service worker : enregistrement, bannière de mise à jour
lib/engine/     Moteur de jeu : TypeScript pur, aucun import hors du dossier, aucune lecture de l'heure
  units/        grammes, fractions exactes (BigInt), saisie des charges
  time/         dates civiles, minuit local, changements d'heure
  score/        éligibilité, indice de jeu, barème, divisions, mouvements, axes, bilan de séance
  rank/         rejeu chronologique, Épreuve du Seuil, Sceau, rouille
  records/      records personnels de tous les exercices
  progression/  niveau, XP, série, zone rouge, régularité en semaines, réglages datés
  stats/        FOR, END, VIT, CON, VOL
  guards/       +5 % maximum, 48 h de récupération, 6 jours sur 7
  quests/       journées types, générateur quotidien et hebdomadaire, progression, validations
  dungeons/     failles et Gardiens (disponibilité, cible plafonnée, résultat), brèches (tirage, défi)
  titles/       conditions de déblocage des titres
lib/card/       Carte de rang : contenu selon les choix de confidentialité, géométrie des emblèmes (100 % couvert)
lib/db/         Schéma Drizzle neutre (columns.ts seul lié à SQLite), migrations embarquées
lib/services/   Services applicatifs : profil, exercices, séances, bilan, directives, failles, titres, export/import, état
lib/worker/     Web Worker propriétaire de la base (SQLite WebAssembly dans l'OPFS)
lib/client/     Client RPC typé, verrou d'onglet, hooks React, état Zustand, état de l'application installable
lib/config/     Lecture et validation (zod) des fichiers de config/
config/         Barème versionné, équilibrage, exercices, quêtes, failles (dungeons.json), titres (titles.json), univers, couleurs (theme.json) : modifiables sans code
public/icons/   Icône de l'application (SVG source et PNG générés)
scripts/        Préparation du build, service worker (sw-template.js, build-sw.mjs), icônes, serveur statique de test
tests/          Vitest : moteur et carte (100 %), configuration, services sur SQLite en mémoire, liste hors ligne
e2e/            Playwright : parcours mobiles sur le build statique
docs/REGLES.md  Les règles du jeu : barème, rang, épreuve, pénalités, XP, statistiques, quêtes, failles, brèches, titres, carte de rang
```

`docs/proposition/` contient la proposition d'architecture validée avant l'implémentation. Les types effectivement implémentés sont dans `lib/engine/types.ts`.

## Principes

- **Le moteur est pur.** Ses fonctions prennent un état et une configuration et renvoient un état. La date, l'instant et le fuseau lui sont toujours fournis : l'horloge est injectable. Un test vérifie qu'aucun fichier du moteur n'importe autre chose que lui-même, ni ne lit l'heure ou le hasard.
- **Le calcul est exact.** Les grammes et les centièmes sont des entiers, les fractions passent en BigInt, et l'arrondi se fait une seule fois, demi vers le haut.
- **Tout est recalculé depuis les sources.** Rang, records, épreuves et XP sont rejoués à partir des séances et des validations, jamais tirés d'un compteur. Corriger une série consiste simplement à rejouer.
- **Le barème est une convention de jeu**, affichée « Barème de jeu v1 » : il n'y a ni percentile, ni population de référence.

## Démo

À la première ouverture (ou depuis Réglages), « Essayer avec une saison déjà commencée » ouvre une saison fictive de neuf semaines, régénérée à chaque entrée.

- **Exemple de référence** : il est reproduit sur les deux dernières séances de couché.
- **Base séparée** : la démo vit dans son propre fichier (`demo.sqlite3`). Le repère « Démo » reste affiché sur tous les écrans, et en sortir ne touche pas aux vraies données.
- **Garde-fou** : la génération de la démo refuse de s'exécuter dans la vraie base.

## Installation et hors ligne

SEUIL s'installe comme une application : icône sur l'écran d'accueil, plein écran, sans barre d'adresse.

- **Android et ordinateur (Chrome, Edge)** : Réglages → Application → « Installer l'application », ou le menu du navigateur.
- **iPhone et iPad (Safari)** : bouton Partager, puis « Sur l'écran d'accueil ».

Au premier chargement de la version construite, le service worker met toute l'application en cache : pages, scripts, polices et moteur SQLite. Ensuite, elle s'ouvre et fonctionne entièrement sans réseau : saisie, directives, failles, historique, carte de rang. Les données ne passent jamais par ce cache ; elles restent dans la base locale.

- **Mises à jour** : une nouvelle version s'installe en arrière-plan puis attend. Une bannière propose « Mettre à jour », et rien ne se recharge sans ce geste.
- **Stockage protégé** : Réglages → Application → « Protéger » demande au navigateur de ne pas effacer les données quand l'appareil manque de place. L'export reste la seule vraie sauvegarde.
- **En développement** (`npm run dev`), le service worker n'est pas enregistré.

## Mettre en ligne (Netlify)

L'application doit être servie en HTTPS : sans cela, ni mode hors ligne ni stockage local. `netlify.toml` contient tout le réglage nécessaire.

1. Sur netlify.com : « Add new site » → « Import an existing project » → GitHub → ce dépôt.
2. Netlify lit `netlify.toml` : build `npm run build`, dossier publié `out`, Node 22. Rien à saisir.
3. Chaque push sur `main` redéploie le site ; les téléphones voient alors la bannière « Mettre à jour ».

Le fichier règle aussi les en-têtes : `sw.js` et le manifeste toujours revérifiés, fichiers de build à empreinte en cache longue durée, `nosniff`, aucun référent transmis, caméra, micro et position désactivés. L'adresse du site est publique, mais aucune donnée n'y transite : chaque appareil garde les siennes.

GitHub Pages ne convient pas tel quel : il sert le site sous `/seuil/`, alors que l'application attend la racine du domaine.

## Carte de rang

Depuis l'écran de statut, « Carte de rang » crée une image PNG de 1080 × 1350 px, sur l'appareil, avec un aperçu avant export.

- **Masqués par défaut** : poids de corps, dates précises, notes, et charges des records (qui, avec les scores, trahiraient le poids de corps).
- **Envoi** : l'image ne part que sur un geste, « Enregistrer l'image » ou « Partager… ». Le détail est dans `docs/REGLES.md`, section 11.

## Données

Les données vivent dans une base SQLite (WebAssembly), dans le stockage privé du navigateur (OPFS). Elles sont **locales à cet appareil** : effacer les données du navigateur les supprime. Exporte-les depuis Réglages.

- **Un seul onglet écrit à la fois** grâce à un verrou Web Locks. Un second onglet peut reprendre la main explicitement.
- **Une base, un fil d'exécution.** Les services s'exécutent un par un dans le Web Worker, chacun dans sa transaction. Terminer une séance est idempotent ; une série porte un identifiant fourni par l'interface, donc un double appui ne la duplique pas.
- **Export JSON complet et versionné.** L'import passe par une validation (forme, énumérations, dates, références, unicité), un aperçu et une confirmation, après une sauvegarde de secours automatique. Un fichier invalide laisse les données intactes.
- **Le schéma reste portable vers Postgres.** Seul `lib/db/columns.ts` dépend de SQLite. Chaque table porte un `profile_id` et les identifiants sont des UUID v7.
