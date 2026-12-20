# SEUIL

Application de suivi de musculation gamifiée. Chaque performance devient un score, le score détermine un rang de E à SSS, et une entité, **la Vigie**, assigne des directives quotidiennes. La force détermine le rang ; la régularité fait progresser le niveau.

> *Une nuit, la Vigie s'est allumée. Elle ne promet rien. Elle mesure.*

L'univers est original : les noms, les textes et la terminologie sont centralisés dans `config/lore.fr.json` et se changent sans toucher au code.

## État d'avancement

| Phase | Contenu | État |
| --- | --- | --- |
| 1 | Moteur de jeu (`lib/engine/`), configuration, tests | **Terminée** |
| 2 | Tracker : schéma Drizzle, saisie de séance, bibliothèque d'exercices | À faire |
| 3 | Panneau de statut, direction artistique, animations de la Vigie | À faire |
| 4 | Quêtes branchées sur l'interface : validation, série, zone rouge, Veille | À faire |
| 5 | Failles, épreuves, brèches, titres | À faire |
| 6 | PWA : installation, hors ligne, carte de rang PNG | À faire |

## Prérequis

- Node.js 22.12 ou plus récent
- npm 10

## Commandes

Installer les dépendances :

```bash
npm install
```

Lancer tous les tests :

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

Lancer seulement les tests du moteur :

```bash
npm run test:engine
```

Le rapport de couverture HTML est écrit dans `coverage/index.html`.

## Organisation

```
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
lib/config/     Lecture et validation (zod) des fichiers de config/
config/         Barème versionné, équilibrage, exercices, quêtes, univers : modifiables sans code
tests/          Tests Vitest (moteur, configuration, parcours de profils)
docs/REGLES.md  Les règles du jeu : barème, rang, épreuve, pénalités, XP, statistiques, quêtes
```

`docs/proposition/` contient la proposition d'architecture validée avant l'implémentation. Les types effectivement implémentés sont dans `lib/engine/types.ts`.

## Principes

- **Le moteur est pur.** Ses fonctions prennent un état et une configuration et renvoient un état. La date, l'instant et le fuseau lui sont toujours fournis : l'horloge est injectable. Un test vérifie qu'aucun fichier du moteur n'importe autre chose que lui-même, ni ne lit l'heure ou le hasard.
- **Le calcul est exact.** Les grammes et les centièmes sont des entiers, les fractions passent en BigInt, et l'arrondi se fait une seule fois, demi vers le haut.
- **Tout est recalculé depuis les sources.** Rang, records, épreuves et XP sont rejoués à partir des séances et des validations, jamais tirés d'un compteur. Corriger une série consiste simplement à rejouer.
- **Le barème est une convention de jeu**, affichée « Barème de jeu v1 » : il n'y a ni percentile, ni population de référence.

## Données

Les phases suivantes stockeront les données dans une base SQLite (WebAssembly) dans le navigateur, **locale à cet appareil** : effacer les données du navigateur les supprimera. Un export et un import JSON sont prévus en phase 2.
