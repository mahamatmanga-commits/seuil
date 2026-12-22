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
| 6 | PWA : installation, hors ligne, carte de rang PNG | À faire |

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

Construire la version statique (dossier `out/`) :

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

Le rapport de couverture HTML est écrit dans `coverage/index.html`.

## Organisation

```
app/            Pages Next.js (export statique, 100 % client) : statut, directives, séance, failles, titres, historique, exercices, réglages, bienvenue
components/     Interface : statut, tracker, bilan, Vigie (system-overlay), emblèmes de rang, icônes géométriques
  ui/           Primitives shadcn/ui (Button, Progress) restylées : biseaux, cyan lumineux, capitales condensées
  charts/       Radar des statistiques et courbe du score (SVG)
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
lib/db/         Schéma Drizzle neutre (columns.ts seul lié à SQLite), migrations embarquées
lib/services/   Services applicatifs : profil, exercices, séances, bilan, directives, failles, titres, export/import, état
lib/worker/     Web Worker propriétaire de la base (SQLite WebAssembly dans l'OPFS)
lib/client/     Client RPC typé, verrou d'onglet, hooks React, état Zustand
lib/config/     Lecture et validation (zod) des fichiers de config/
config/         Barème versionné, équilibrage, exercices, quêtes, failles (dungeons.json), titres (titles.json), univers, couleurs (theme.json) : modifiables sans code
tests/          Vitest : moteur (100 %), configuration, services sur SQLite en mémoire
e2e/            Playwright : parcours mobiles sur le build statique
docs/REGLES.md  Les règles du jeu : barème, rang, épreuve, pénalités, XP, statistiques, quêtes, failles, brèches, titres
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

## Données

Les données vivent dans une base SQLite (WebAssembly), dans le stockage privé du navigateur (OPFS). Elles sont **locales à cet appareil** : effacer les données du navigateur les supprime. Exporte-les depuis Réglages.

- **Un seul onglet écrit à la fois** grâce à un verrou Web Locks. Un second onglet peut reprendre la main explicitement.
- **Une base, un fil d'exécution.** Les services s'exécutent un par un dans le Web Worker, chacun dans sa transaction. Terminer une séance est idempotent ; une série porte un identifiant fourni par l'interface, donc un double appui ne la duplique pas.
- **Export JSON complet et versionné.** L'import passe par une validation (forme, énumérations, dates, références, unicité), un aperçu et une confirmation, après une sauvegarde de secours automatique. Un fichier invalide laisse les données intactes.
- **Le schéma reste portable vers Postgres.** Seul `lib/db/columns.ts` dépend de SQLite. Chaque table porte un `profile_id` et les identifiants sont des UUID v7.
