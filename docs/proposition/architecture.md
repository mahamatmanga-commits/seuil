# Proposition d'architecture — à valider avant toute implémentation

Les types du moteur de score sont dans `docs/proposition/engine-types.ts`. Le fichier compile avec `tsc --strict --exactOptionalPropertyTypes --noUncheckedIndexedAccess`.

## 1. Tes réponses et ce qu'elles changent

| Question | Réponse | Conséquence |
| --- | --- | --- |
| Exercices principaux en plus des quatre | Haltères, machines guidées, poids du corps sans lest | La v1 garde les quatre barèmes. Le moteur est prêt pour des barèmes v2 haltères (mesure `loadRatio`, charge par haltère) et poids du corps (nouvelle mesure en répétitions). Les machines gardent records, courbes et quêtes, sans score de rang, faute d'équivalence honnête entre machines. |
| Séances par semaine | 3 | Planning par défaut de 3 jours, modifiable. La régularité se mesure en semaines qui respectent ce planning. |
| Unité | kg | Saisie et affichage en kg avec virgule décimale. Le stockage se fait toujours en grammes. |
| Pénalités | **Dures** | `balance.json → penalties.defaultMode = "hard"`. Le mode souple reste à un réglage de distance, et les limites absolues s'appliquent dans les deux modes. |
| Historique à importer | Aucun | Pas d'importeur Strong ou Hevy. L'ouverture propose de saisir quelques séries récentes à la main. Il y a l'export et l'import JSON versionnés. |

## 2. Décisions structurantes

### 2.1 SQLite tourne dans le navigateur, pas sur un serveur Next.js

Ton prompt demande trois choses : un fonctionnement hors ligne complet, des données « locales à cet appareil » que l'effacement du navigateur supprime, et un usage à la salle. Avec un SQLite côté serveur Next, le téléphone n'aurait rien à la salle sans réseau. Je propose donc :

- **Next.js en export statique** (`output: 'export'`), entièrement client. Pas de route serveur ni de Server Actions : on obtient une coquille PWA simple à mettre en cache.
- **SQLite officiel en WebAssembly** (`@sqlite.org/sqlite-wasm`) dans un **Web Worker**, persisté dans l'OPFS avec le VFS `opfs-sahpool`. Ce VFS n'exige pas d'en-têtes COOP/COEP et fonctionne sur Chrome Android et Safari iOS ≥ 17.
- **Drizzle** branché sur ce worker via le pilote `sqlite-proxy`. Les migrations sont générées par `drizzle-kit` et appliquées au démarrage.
- **Les services applicatifs vivent dans le worker** : terminer une séance, valider une quête, rejouer les calculs, importer ou exporter. Ils passent par une file unique, donc deux opérations ne s'entrelacent jamais, et chaque service s'exécute en une transaction. L'UI les appelle par un RPC typé.
- **Deux onglets** : un verrou Web Locks donne la base à un seul onglet. L'autre affiche « Ouvert dans un autre onglet » avec un bouton « Utiliser ici ». S'ajoutent les clés uniques de la base : un double clic ou une reconnexion ne peut rien dupliquer.
- **Portabilité Postgres** : `lib/db/columns.ts` est le seul fichier qui importe `drizzle-orm/sqlite-core`. Le schéma métier n'utilise que des helpers neutres (`id()`, `grams()`, `utcMs()`, `civilDate()`, `bool()`, `enumText()`, `jsonText()`). Migrer vers Postgres revient à réécrire ce fichier.
- **Multijoueur plus tard** : chaque table porte un `profile_id`, les identifiants sont des UUID v7 générés côté client, et aucun calcul ne suppose un profil unique. Un serveur de synchronisation pourra s'ajouter sans réécriture.

### 2.2 Le moteur (`lib/engine/`)

- Il est écrit en TypeScript pur, **sans aucun import externe**. Les seules API natives utilisées sont `Intl` pour les fuseaux et `BigInt` pour l'arithmétique exacte.
- Les fonctions sont pures : un état et une configuration en entrée, un état en sortie. La date du jour et le fuseau sont toujours passés en paramètre. L'horloge injectable vit dans `lib/platform/clock.ts`.
- **Le rang est recalculé par rejeu chronologique complet** de toutes les séances, et non par des incréments stockés. Corriger ou supprimer une série consiste simplement à rejouer. Le rejeu renvoie le journal des événements (épreuve ouverte, insigne accordé…). L'UI compare ce journal aux identifiants déjà vus (`seen_event`) pour ne jamais rejouer une animation.
- Couverture **100 % imposée par Vitest** sur `lib/engine/**` (lignes, branches, fonctions) : sous ce seuil, la commande échoue.

### 2.3 Calcul exact du score (vérifié sur l'exemple)

`ratio × 100 = 100 × charge_g × (30 + reps) / (30 × poids_g)`. Sur le segment [lo, hi] de points [p, q], le score exact vaut `p + (q − p) × (ratio×100 − lo) / (hi − lo)`. Le calcul se fait en fraction BigInt, avec un seul arrondi `floor((2·num + den) / (2·den))`.
Contrôle : 80 kg, 70 × 6 donne 540 exactement ; 70 × 7 donne 557,5, arrondi à **558**, soit **+18**.

Divisions de largeur aussi égale que possible, le reste allant aux premières : E à A font 50/50/50. S (125 points) fait 42/42/41, soit S III 750–791, S II 792–833, S I 834–874. SS (100 points) fait 34/33/33. SSS est terminal (975–1000).

### 2.4 PWA

- Le service worker est **écrit à la main**, et sa liste de précache est générée au build par `scripts/build-sw.mjs` : coquille, chunks, polices, emblèmes et WASM SQLite. Tout est disponible en mode avion après le premier chargement.
- **Mises à jour** : le nouveau service worker attend. L'UI ne propose « Mise à jour prête » qu'en dehors d'une séance en cours, et il n'y a jamais de `skipWaiting` automatique.
- **Polices auto-hébergées** via `@fontsource`. Les messages du Système utilisent Barlow Condensed en capitales ; le texte et les chiffres utilisent Barlow avec `tabular-nums`.
- **Notifications à heure fixe : hors v1.** Une PWA ne peut pas les garantir sans serveur push, et ton prompt garde la stack Next.js. Je l'indiquerai dans les limites.

### 2.5 shadcn/ui

Le réseau de cette session bloque `ui.shadcn.com`, donc la CLI `shadcn` ne fonctionnera pas. Je prendrai le code des primitives dans le dépôt GitHub officiel de shadcn (accessible) ou je les écrirai sur Radix, avec le même code. Elles seront ensuite restylées selon la DA : coins biseautés via `clip-path`, bordure cyan lumineuse.

### 2.6 Démo isolée

La démo utilise un **fichier de base séparé** dans l'OPFS (`demo.sqlite3` contre `seuil.sqlite3`), généré de façon déterministe par `lib/worker/services/demo.ts`. Il contient l'exemple du couché à 80 kg. Le repère « DÉMO » reste affiché en permanence. Sortir de la démo ferme ce fichier, et aucun code de la démo n'ouvre l'autre.

## 3. Univers proposé (tout dans `config/lore.fr.json`, renommable)

- **Application : SEUIL.** Chaque rang est un seuil, et il faut le franchir deux fois pour qu'il tienne.
- **L'entité : LA VIGIE.** Elle observe, mesure et constate, sans jamais faire la morale.
  Fiction d'ouverture : *« Une nuit, la Vigie s'est allumée. Elle ne promet rien. Elle mesure. »*
- Correspondances avec les termes de ton prompt (en code, je garde les noms du prompt : `quest`, `dungeon`, etc.) :

| Prompt | Dans le jeu |
| --- | --- |
| quêtes quotidiennes | Directives |
| insigne confirmé | Sceau |
| épreuve de confirmation | Épreuve du Seuil |
| donjon | Faille |
| boss | Gardien |
| portail | Brèche |
| zone de pénalité | Zone rouge |
| décroissance | Rouille |
| mode repos | Veille |
| record | Marque |

- **DA** : bleu nuit `#060A18`, panneaux translucides, bordure cyan `#38E1FF`, rouge `#FF3D5E` pour la zone rouge, or pâle `#E9C46A` pour les sceaux. Les emblèmes de rang sont des SVG géométriques (polygones imbriqués), sans emoji.

## 4. Arborescence

```
seuil/
├── app/                              Next.js App Router, export statique, 100 % client
│   ├── layout.tsx                    polices locales, thème, enregistrement du service worker
│   ├── page.tsx                      aiguillage : première ouverture → /bienvenue, sinon /statut
│   ├── manifest.ts
│   ├── bienvenue/                    « Créer mon profil » · « Essayer avec une saison déjà commencée »
│   ├── profil/                       pseudo, jours, matériel, mouvements suivis, poids (facultatif)
│   ├── statut/                       écran 1 : rang, jauge, radar, niveau, titre
│   ├── quetes/                       écran 2 : trois directives, série, compte à rebours
│   ├── seance/                       écran 3 : tracker + récapitulatif de fin
│   ├── donjons/                      écran 4 : failles, brèches
│   ├── historique/                   écran 5 : courbe, marques, journal
│   ├── carte/                        écran 6 : carte de rang PNG portrait
│   └── reglages/                     pénalités, veille, unité, export/import, « données locales »
├── components/
│   ├── ui/                           primitives shadcn (Radix) restylées
│   ├── system/                       panneau de la Vigie, balayage, blocage 1 s, plein écran
│   ├── icons/                        icônes géométriques SVG maison
│   └── status/ quests/ tracker/ dungeons/ history/ card/ onboarding/
├── lib/
│   ├── engine/                       ★ TypeScript pur, zéro import, couverture 100 %
│   │   ├── types.ts
│   │   ├── units/                    grams, fraction (BigInt), rounding (demi vers le haut)
│   │   ├── time/                     civil-date, week (lundi local), midnight (changement d'heure)
│   │   ├── score/                    eligibility, game-index, scale, divisions, movement, global, explain
│   │   ├── rank/                     thresholds, trial, rust, replay
│   │   ├── progression/              level, xp, streak, regularity
│   │   ├── stats/                    for, end, vit, con, vol
│   │   ├── quests/                   templates, day-type, generator, rng (seedé), validation, weekly
│   │   ├── dungeons/                 unlock, boss, portal
│   │   ├── titles/                   conditions (évaluateur du DSL de titles.json)
│   │   ├── guards/                   load-cap (+5 % max), recovery (48 h), planning (≤ 6/7)
│   │   └── index.ts
│   ├── config/                       chargement + validation zod de config/, types dérivés
│   ├── db/
│   │   ├── columns.ts                seul import de sqlite-core (bascule Postgres ici)
│   │   ├── schema/                   tables métier
│   │   └── migrations/               générées par drizzle-kit
│   ├── worker/
│   │   ├── db.worker.ts              SQLite WASM + OPFS + Drizzle sqlite-proxy
│   │   ├── rpc.ts                    contrat typé UI ↔ worker
│   │   └── services/                 session, scoring, quests, dungeons, titles, import-export, demo
│   ├── platform/                     clock injectable, verrou d'onglet, service worker, export PNG
│   └── store/                        Zustand : séance en cours, file des panneaux de la Vigie
├── config/                           ★ modifiable sans toucher au code
│   ├── bareme/v1.json                « Barème de jeu v1 » (versionné, jamais modifié en place)
│   ├── balance.json                  rangs, XP, récompenses, pénalités, rouille, brèches, stats, garde-fous
│   ├── lore.fr.json                  noms, terminologie, tous les textes de jeu
│   ├── theme.json                    couleurs → variables CSS → Tailwind
│   ├── exercises.json                ≥ 20 exercices : matériel, zone, pattern, mode de charge
│   ├── quests.json                   ≥ 15 modèles paramétrés
│   ├── dungeons.json
│   └── titles.json
├── public/                           icônes PWA, emblèmes SVG, sqlite3.wasm
├── scripts/                          build-sw.mjs (précache), check-config.ts
├── tests/
│   ├── engine/                       Vitest, seuil 100 % sur lib/engine
│   ├── services/                     Vitest + better-sqlite3 : transactions, idempotence, rejeu, import/export
│   └── e2e/                          Playwright 360 et 390 px : séance, hors ligne, reprise, démo
├── docs/REGLES.md                    barème, rang, épreuve, XP, quêtes, pénalités expliqués
├── README.md                         en français, commandes exactes
└── drizzle.config.ts · next.config.ts · vitest.config.ts · playwright.config.ts · tsconfig.json
```

Les tests de services tournent en Node sur `better-sqlite3`, avec le même schéma Drizzle et les mêmes services. Seul le pilote change.

## 5. Modèle de données

Tables du prompt : `user` (pseudo, sexe, date de naissance, taille et unité, tous facultatifs sauf le pseudo), `bodyweight_log`, `exercise`, `standard`, `session`, `set`, `personal_record`, `score_snapshot`, `quest`, `dungeon_run`, `title`, `unlocked_title`.

Précisions :
- `standard` est alimentée depuis `config/bareme/v1.json` avec une colonne `bareme_version`. Les colonnes sexe et tranche d'âge existent mais restent nulles en v1 (un seul barème pour tous), sans population de référence inventée.
- `session` : `started_at_utc`, `civil_date`, `time_zone`, `bodyweight_g` (instantané figé), `status`, `finished_at_utc`, `finish_key` unique (idempotence de « Terminer »).
- `set` : `load_g`, `reps`, `kind` (travail/échauffement), `rpe`, `note`, `feeling`, `logged_at_utc`, `verification` (`declared` en solo, prévu pour un futur `verified` et deux classements distincts).
- `quest` : clé unique `(profile_id, period_key, slot)`, `validation_kind` (`fromLog` / `manual`), `validated_at_utc`, `reward_xp`, `reason`.

Tables ajoutées :
- `profile_settings` : mode de pénalité, minuteur, options d'affichage, titre équipé.
- `planning_day` et `equipment`.
- `rest_period` : périodes de Veille.
- `xp_award` : journal des gains avec clé unique par source. Le total d'XP en est la somme, il n'y a pas de compteur.
- `rank_event` : sortie persistée du dernier rejeu.
- `seen_event` : animations déjà vues.
- `portal` : brèche du jour.
- `app_meta` : version du schéma et du format d'export.

## 6. Interprétations à valider

1. **FOR « percentiles »** : ton prompt interdit les percentiles et les populations de référence. Je propose `FOR = moyenne des scores de mouvement évalués ÷ 10`, qui n'entre dans aucun calcul.
2. **Épreuve du Seuil** :
   - Elle ne s'ouvre qu'avec les trois axes couverts.
   - Si la séance de confirmation n'atteint qu'une lettre intermédiaire, au-dessus du sceau mais sous la cible, cette lettre est scellée et l'épreuve reste ouverte vers la cible.
   - L'épreuve se ferme si le score courant (après rouille) repasse sous le seuil.
   - L'« examen d'ascension » de la phase 5 et du titre « du premier coup » est cette épreuve, mise en scène comme un événement.
3. **Rouille (mode dur)** :
   - Elle est linéaire : 1 % du score brut par jour au-delà de 7 jours, hors jours de Veille.
   - Elle a un plancher : le seuil du rang inférieur.
   - Elle est recalculée depuis les sources et disparaît dès la séance suivante.
   - Elle ne touche ni les marques de carrière ni le sceau.
4. **Série (VOL)** :
   - Un jour compte si la directive principale est accomplie.
   - Les jours de Veille sont neutres.
   - En mode dur, un jour manqué entraîne le lendemain la zone rouge et une directive supplémentaire. Elle rapporte 0 XP, se fait en moins de 10 minutes et se tire uniquement parmi les habitudes et la préparation : jamais de rattrapage ni d'effort physique.
5. **XP hors plafond quotidien de 70** :
   - Objectifs hebdomadaires : 2 × 50.
   - Brèche : double de sa récompense de base, au plus une par jour.
   - Faille réussie : 30 XP, une fois par faille et par semaine.
   - Tout est réglé dans `balance.json`.
6. **Brèche** : un seul tirage par jour civil, à la première ouverture, avec une graine déterministe. Rouvrir l'app ne relance pas le tirage.
7. **Failles et garde-fou des +5 %** : une faille dont la charge cible (ex. squat à 1,5 × PdC) dépasse de plus de 5 % ta dernière marque reste verrouillée avec la mention « marque insuffisante ». Le garde-fou prime. Le Gardien consiste à battre ton meilleur indice de jeu à n'importe quel nombre de répétitions de 1 à 10, jamais un maximum imposé.
8. **Cardio** : il alimente VIT (durée et densité) uniquement, jamais le rang ni l'XP.
9. **Barèmes haltères et poids du corps** : hors v1, comme le prévoit ton prompt. Si tu ne pratiques pas les quatre mouvements à la barre, tu n'auras pas de sceau global en v1. Dans ce cas, je peux préparer `bareme/v2.json` juste après la phase 1, avec des valeurs de départ que tu valideras. Les variantes haltères compteraient alors dans les axes Poussée, Squat et Charnière.
