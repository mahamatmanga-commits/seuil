# Règles du jeu — SEUIL

Ce fichier explique les calculs du moteur (`lib/engine/`). Tous les nombres cités viennent des fichiers de `config/` : changez-les là, sans toucher au code. Les tests de `tests/engine/` vérifient chaque règle ci-dessous.

## 1. Le barème de jeu v1

**C'est une convention de jeu assumée, pas une mesure scientifique.** Il n'y a ni population de référence, ni percentile, ni niveau physiologique, ni équivalence entre machines. Le barème vit dans `config/bareme/v1.json`. Une fois publié, on ne le modifie plus : un rééquilibrage se fait dans un `v2.json`. L'application affiche « Barème de jeu v1 » partout où un score est détaillé. Aucun objectif du jeu n'exige de tester un maximum.

### Séries admissibles

Une série entre dans le calcul de rang si les quatre conditions suivantes sont réunies :

- c'est une série **de travail**, pas un échauffement ;
- elle porte sur un des quatre mouvements dotés d'un barème ;
- elle compte **de 1 à 10 répétitions** entières ;
- la **charge** et le **poids de corps** de la séance sont strictement positifs.

Toute autre série reste au journal, avec ses records et ses courbes, mais sort du calcul de rang. Si le poids de corps manque, l'application affiche « Poids à renseigner ».

### Calcul pour une série

1. **Indice de jeu** :
   - pour 1 répétition, c'est la charge réelle ;
   - de 2 à 10 répétitions, c'est `charge × (30 + reps) / 30`.

   On garde la meilleure valeur par mouvement et par séance. À égalité, la première série l'emporte.
2. **Ratio** : l'indice divisé par le poids de corps enregistré **au début de la séance**. Cet instantané est figé : modifier le profil ne réécrit jamais les anciennes séances.
3. **Score** : interpolation linéaire entre les deux bornes qui encadrent le ratio dans la table ci-dessous, plafonnée à 1 000.

Bornes en ratio indice / poids de corps (le palier E vaut 0 pour les quatre mouvements) :

| Palier · points | Couché barre | Squat arrière | Soulevé de terre | Militaire debout |
| --- | --: | --: | --: | --: |
| E · 0 | 0 | 0 | 0 | 0 |
| D · 150 | 0,40 | 0,60 | 0,75 | 0,25 |
| C · 300 | 0,65 | 0,90 | 1,10 | 0,40 |
| B · 450 | 0,90 | 1,20 | 1,45 | 0,55 |
| A · 600 | 1,15 | 1,50 | 1,80 | 0,70 |
| S · 750 | 1,40 | 1,80 | 2,15 | 0,85 |
| SS · 875 | 1,65 | 2,15 | 2,50 | 1,00 |
| SSS · 975 | 1,90 | 2,50 | 2,85 | 1,15 |
| Plafond · 1 000 | 2,10 | 2,80 | 3,10 | 1,25 |

### Précision

- Les charges et les poids sont stockés en **grammes entiers**. Les bornes sont écrites en **centièmes** (0,40 → `40`).
- Tout le calcul se fait en **fractions exactes** (BigInt), sans jamais passer par un nombre à virgule flottante.
- Le résultat est arrondi **une seule fois**, à la fin, à l'entier le plus proche ; une égalité (,5) s'arrondit vers le haut.
- Une série invalide ne produit ni division par zéro ni score artificiel : elle est simplement écartée, avec sa raison.

Sous la borne D, une performance valide vaut quelques points, avec la lettre E : jamais zéro par défaut. Une donnée absente vaut « Non évalué », jamais zéro.

### L'exemple de référence (testé tel quel)

Profil fictif de 80 kg.

| Séance | Indice | Ratio | Score |
| --- | --- | --- | --- |
| 70 kg × 6 | 70 × 36 / 30 = **84** | 84 / 80 = **1,05** | 450 + 150 × (1,05 − 0,90) / 0,25 = **540** |
| 70 kg × 7 | 70 × 37 / 30 = **86,33** | **1,0792** | 557,5 exactement, arrondi à **558** |

Le bilan de la deuxième séance affiche : « Une répétition de plus à 70 kg · +18 pts au couché ».

### Divisions

Les paliers de E à SS se divisent chacun en trois divisions, III puis II puis I dans le sens de la progression. Les largeurs sont aussi égales que possible, et le reste va aux premières divisions. SSS est terminal (975 à 1 000).

| Palier | III | II | I |
| --- | --- | --- | --- |
| E, D, C, B, A (150 points chacun) | 50 | 50 | 50 |
| S (750 à 874) | 750–791 | 792–833 | 834–874 |
| SS (875 à 974) | 875–908 | 909–941 | 942–974 |

L'écran affiche toujours le nombre de points jusqu'à la division suivante, sauf en SSS.

### Ajouter un barème plus tard

- **Variante qui se mesure pareil** (charge / poids de corps), par exemple un développé aux haltères : ajoutez une entrée dans `standards` d'un nouveau `bareme/v2.json`, reliez l'exercice par son `standardId` et, si elle doit compter dans le score global, ajoutez-la à un axe. Aucun code à écrire.
- **Nouvelle manière de mesurer** (par exemple des répétitions au poids du corps) : ajoutez un membre à l'union `ScoreMeasure` dans `lib/engine/types.ts` et sa fonction de calcul. Le reste du moteur ne change pas.

## 2. Score global et rangs

**La force détermine le rang, la régularité fait progresser le niveau.** Les deux ne se mélangent jamais.

### Score de chaque mouvement

Pour chaque mouvement, on retient le meilleur score des **trois dernières séances admissibles distinctes**, sans expiration calendaire : une pause seule ne fait perdre aucun point. Le record de carrière, sa date et la date de la dernière mesure sont affichés à part.

### Score global

Le score global est la moyenne arrondie de trois axes, à poids égaux :

| Axe | Mouvements |
| --- | --- |
| Poussée | Le meilleur des deux : couché ou militaire (à égalité, le couché) |
| Squat | Squat arrière |
| Charnière de hanche | Soulevé de terre |

Selon le nombre d'axes mesurés :

- **un ou deux axes** : moyenne affichée « provisoire · 2/3 », sans insigne possible ;
- **aucun axe** : « En attente de mesures ».

Un axe absent ne vaut jamais zéro.

### Lettres

| E | D | C | B | A | S | SS | SSS |
| --: | --: | --: | --: | --: | --: | --: | --: |
| 0 | 150 | 300 | 450 | 600 | 750 | 875 | 975 |

### Ce que le score ne mesure pas

Il ne mesure ni l'endurance, ni la mobilité, ni la santé, ni les exercices sans barème. Les machines, les haltères et le poids du corps gardent leurs records, leurs courbes et leurs quêtes, sans score de rang en v1.

## 3. L'Épreuve du Seuil (confirmation de rang)

L'écran distingue trois choses :

- le **score courant**, affiché immédiatement ;
- le **Sceau**, c'est-à-dire l'insigne confirmé ;
- l'**épreuve active**, s'il y en a une.

### Ouverture

L'épreuve s'ouvre quand le score global complet (3/3) atteint une lettre au-dessus du Sceau. Les **axes déclencheurs** sont ceux qui ont monté pendant cette séance.

### Confirmation

Pour confirmer, il faut une **autre séance admissible, un autre jour civil**, qui porte sur au moins un axe déclencheur. Le moteur recalcule alors la moyenne en remplaçant chaque axe déclencheur présent dans la séance par la performance du jour, les autres axes restant tels qu'ils étaient avant la séance. Si cette moyenne atteint le seuil, le Sceau est délivré.

- Un saut de plusieurs rangs se confirme en une seule fois : toutes les lettres franchies sont scellées ensemble.
- **Confirmation partielle** : si la moyenne recalculée n'atteint qu'une lettre intermédiaire, au-dessus du Sceau mais sous la cible, cette lettre est scellée et l'épreuve reste ouverte vers la cible.

### Évolution de l'épreuve

- **Relèvement** : si le score courant atteint une lettre plus haute que la cible, la cible monte. Il faut alors un autre jour que celui de ce nouveau franchissement.
- **Abaissement ou fermeture** : si le score courant (après rouille) repasse sous le seuil, la cible descend à la lettre courante si celle-ci reste au-dessus du Sceau ; sinon, l'épreuve se ferme.
- **Réouverture** : après une fermeture, une séance où rien ne monte rouvre l'épreuve avec tous les axes comme déclencheurs.

### Durée du Sceau

Le Sceau le plus haut est conservé à vie, sauf correction des données : le rang est recalculé en rejouant toutes les séances depuis les sources.

## 4. Pénalités : dures ou souples

Le réglage se trouve dans `config/balance.json → penalties`. Il vaut **dures** par défaut, selon ton choix, et il est daté : changer de mode ne réécrit pas le passé.

| | Mode souple | Mode dur |
| --- | --- | --- |
| Jour sans directive principale | La série repart de zéro | La série repart, et le lendemain une directive supplémentaire et un panneau rouge (zone rouge) |
| Inactivité | Rien | **Rouille** : 1 % du score global par jour au-delà de 7 jours sans séance |

### Limites absolues, dans les deux modes

- Jamais de rattrapage, de double séance, de punition physique ni de hausse automatique de charge.
- La directive de zone rouge rapporte 0 XP, dure 10 minutes au plus et se choisit uniquement parmi les habitudes et la préparation déclaratives. Il n'y en a qu'une, quel que soit le nombre de jours manqués.
- La rouille ne fait jamais perdre plus d'un rang : son plancher est le seuil de la lettre inférieure. Elle ne touche ni les records de carrière ni le Sceau.
- La rouille est recalculée depuis les sources : elle disparaît entièrement dès la séance suivante.
- La **Veille** (mode repos) gèle tout : ni quêtes, ni série cassée, ni zone rouge, ni rouille. Elle s'active à tout moment, sans justification.
- Aucune notification culpabilisante : la Vigie constate, elle ne fait pas la morale.

### Régularité

La régularité s'affiche en **semaines** (du lundi au dimanche, à l'heure locale) qui respectent le planning, pas en jours consécutifs. Trois séances dans une semaine où trois étaient prévues, c'est une semaine respectée.

## 5. Niveau et XP

- **Niveau** : 1 au départ. Passer du niveau n au suivant coûte `100 + 25 × (n − 1)` XP, et le reliquat est conservé. Plusieurs niveaux peuvent se gagner d'un coup.
- **XP** : c'est la somme des récompenses acquises, recalculée depuis le registre des validations, jamais un compteur incrémenté.
- **Ce qui ne rapporte rien** : les séries, le tonnage et les records ne rapportent aucune XP directe.
- **Trois valeurs distinctes** : XP cumulée, XP dans le niveau et score de force ne se convertissent jamais l'une dans l'autre.

| Source | XP |
| --- | --: |
| Directive principale | 40 |
| Directive secondaire | 20 |
| Directive optionnelle | 10 |
| **Plafond quotidien des directives** | **70** |
| Objectif hebdomadaire (× 2) | 50 chacun, hors plafond |
| Directive de zone rouge | 0 |
| Défi de brèche | 40 (secondaire × 2), hors plafond |
| Faille ou Gardien franchi | 30, une fois par faille et par semaine, hors plafond |

Seules les directives quotidiennes comptent dans le plafond de 70. Le niveau 6 débloque une option d'affichage, la pulsation de l'emblème de rang (Réglages → Affichage), désactivable à tout moment et coupée par « réduire les animations ».

## 6. Statistiques du panneau de statut

Elles vont de 0 à 100 et sont calculées depuis le journal, jamais attribuées à la main. Elles n'entrent dans **aucun** calcul de rang ni d'XP : c'est un portrait, pas une note. Sans aucune donnée, une statistique vaut « Non mesurée » (null), jamais zéro.

| Stat. | Calcul (paramètres dans `balance.json → stats`) |
| --- | --- |
| FOR | Moyenne des scores courants des mouvements classés ÷ 10. Ce n'est pas un percentile : ton prompt interdit toute population de référence. |
| END | Répétitions de travail par semaine sur les 28 derniers jours, hors cardio et hors échauffements, rapportées à 300 par semaine. |
| VIT | Moyenne pondérée de deux composantes : la densité des séances (séries de travail par heure, cible 18), avec un poids de 2, et les minutes de cardio par semaine (cible 90), avec un poids de 1. Le cardio ne compte que là, jamais dans le rang ni dans l'XP. |
| CON | Moyenne pondérée de deux composantes sur 12 semaines : les semaines respectant le planning, avec un poids de 3, et les séances sans groupe musculaire retravaillé moins de 48 h après, avec un poids de 1. |
| VOL | Série de jours avec directive principale accomplie, rapportée à 30 jours. |

## 7. Directives quotidiennes et objectifs hebdomadaires

Elles sont générées localement au premier lancement de la journée, par des règles déterministes : même profil, même jour, mêmes données, mêmes directives et mêmes identifiants. Aucun modèle de langage n'intervient.

### Ce que porte chaque directive

- un identifiant stable, `profil:date:emplacement:remplacement` ;
- une clé de récompense unique, `profil|période|emplacement` ;
- une condition lisible ;
- une source de vérification : le **journal** (lui-même déclaratif) ou une **déclaration** manuelle ;
- une progression et une cible ;
- une récompense ;
- une échéance : minuit local, changements d'heure compris ;
- une phrase qui explique pourquoi elle a été choisie.

### Journées types

| Journée | Quand |
| --- | --- |
| Découverte | Aucune séance terminée au journal |
| Repos | Six jours d'entraînement sur les six derniers (garde-fou des 6/7), ou jour non prévu au planning sans séance choisie |
| Reprise | 10 jours ou plus depuis la dernière séance |
| Séance prévue | Jour du planning, ou séance choisie, avec moins de 3 séances au journal |
| Historique suffisant | Comme la séance prévue, avec au moins 3 séances au journal |

### Algorithme

1. **Exercices disponibles** : ceux de la séance choisie si elle existe, sinon ceux du programme (les mouvements suivis), dont tout le matériel est disponible.
2. **Exercices travaillables** : ceux dont tous les groupes musculaires sont récupérés depuis au moins 48 h, comptées à l'instant de la génération.
3. **Candidats** : chaque modèle compatible avec la journée type et le niveau est paramétré. Il choisit le groupe ou l'exercice travaillé il y a le plus longtemps, ce qui fait tourner les groupes musculaires. Un modèle qui réclame un exercice absent, du matériel indisponible, un groupe non récupéré ou un historique inexistant est écarté.
4. **Priorité** : un modèle marqué `firstOn` pour la journée type passe avant tout (la première séance, un jour de découverte). Ensuite, les statistiques sont triées de la plus faible à la plus forte ; une statistique non mesurée passe en tête et `tieOrder` départage les égalités. Les candidats qui visent la plus faible passent devant.
5. **Choix de chaque emplacement** (principale, secondaire, optionnelle) :
   - **jamais relâché** : le temps cumulé reste sous 60 minutes ; les quêtes liées à la séance partagent le temps de la séance au lieu de s'additionner ;
   - **préférences relâchées dans l'ordre** si aucun candidat ne les satisfait toutes : pas de modèle utilisé les 2 jours précédents, puis des types différents (entraînement, habitude, comparaison, préparation), puis un modèle déjà écarté par un remplacement aujourd'hui ;
   - les égalités sont départagées par un hachage déterministe.
6. **Zone rouge** (mode dur, veille manquée) : une directive supplémentaire, choisie en premier pour réserver son temps.

### Dans l'application

- **Génération** : les directives du jour sont générées au premier lancement de la journée, et celles de la semaine au premier lancement de la semaine. Elles sont stockées (table `quest`), donc rouvrir l'application ne les change pas.
- **Fin de séance** : la séance remplit les directives vérifiables par le journal dans la même transaction. Le bilan liste les directives accomplies, l'XP gagnée et les niveaux atteints.
- **Validation manuelle** : toute directive peut être validée à la main avant minuit. Elle est alors marquée « validée manuellement ».
- **Minuit** : passé minuit, les directives de la veille sont closes et de nouvelles sont générées.
- **Changement de planning, de matériel ou de programme** : seules les directives non accomplies du jour sont régénérées.
- **Veille** : elle s'active et se coupe depuis l'écran des directives. L'activer gèle la journée en cours ; la couper ferme la période la veille, ou l'annule si elle avait été ouverte le jour même.
- **Série** : une directive principale accomplie un jour de Veille compte quand même dans la série ; un jour de Veille sans directive accomplie est neutre.
- **Zone rouge** : elle n'est jamais déclenchée par le jour de création du profil.

### Remplacement, conservation et validation

- **Remplacement** : une directive non accomplie se remplace gratuitement par une autre du même emplacement. La clé de récompense ne change pas, donc il n'y a jamais de second gain.
- **Conservation** : une directive accomplie reste acquise même si le planning change.
- **Validation** : elle est déclarative et horodatée, et les validations manuelles sont identifiées comme telles. Il n'y a pas de vérification possible, et le moteur ne fait pas semblant d'en avoir une.
- **Idempotence** : un double clic, une reconnexion ou deux onglets ne créent pas de doublon, puisque la clé est unique.

### Modèles livrés (`config/quests.json`)

| Modèle | Type | Emplacements | Journées | Stat. | Niv. | Min | Vérification |
| --- | --- | --- | --- | --- | --: | --: | --- |
| `seance.terminer` — Séance du jour | training | principale | prévue, historique | CON | 1 | 45 (séance) | journal |
| `seance.premiere` — Première trace | training | principale, secondaire | découverte | CON, FOR | 1 | 40 (séance) | journal |
| `seance.reprise` — Reprise | training | principale | reprise | CON | 1 | 30 (séance) | journal |
| `groupe.series` — (groupe) | training | principale, secondaire | prévue, historique | END | 1 | 25 (séance) | journal |
| `exercice.repetitions` — Volume ciblé | training | secondaire, optionnelle | prévue, historique | END | 2 | 20 (séance) | journal |
| `comparaison.egaler` — Égaler la dernière fois | comparison | secondaire | historique | FOR | 2 | 5 (séance) | journal |
| `comparaison.une-rep` — Une de plus | comparison | secondaire, optionnelle | historique | FOR | 3 | 5 (séance) | journal |
| `mesure.classee` — Mesure | training | principale, secondaire | découverte, prévue, historique | FOR | 1 | 10 (séance) | journal |
| `seance.cadence` — Cadence | training | secondaire, optionnelle | historique | VIT | 4 | 50 (séance) | journal |
| `cardio.minutes` — Souffle | training | secondaire, optionnelle | prévue, historique | VIT | 1 | 20 | journal |
| `echauffement` — Mise en route | habit | optionnelle | prévue, historique, reprise | CON | 1 | 5 (séance) | journal |
| `seance.ressenti` — Ressenti | habit | optionnelle | découverte, prévue, historique, reprise | CON | 1 | 2 (séance) | journal |
| `seance.minuteur` — Tempo de repos | habit | optionnelle | prévue, historique | VIT | 2 | 2 (séance) | déclaration |
| `mobilite` — Mobilité | habit | secondaire, optionnelle | découverte, prévue, historique, repos, reprise | CON | 1 | 10 | déclaration, zone rouge |
| `marche` — Marche | habit | principale, secondaire, optionnelle | découverte, repos, reprise | VIT | 1 | 20 | déclaration |
| `prochaine-seance` — Prochaine séance | preparation | principale, secondaire, optionnelle | découverte, prévue, historique, repos, reprise | CON | 1 | 3 | déclaration, zone rouge |
| `sac-pret` — Sac prêt | preparation | optionnelle | prévue, historique, repos | CON | 1 | 5 | déclaration, zone rouge |
| `programme` — Programme | preparation | principale, secondaire, optionnelle | découverte, repos, reprise | CON | 1 | 5 | déclaration, zone rouge |
| `relecture` — Relecture | comparison | secondaire, optionnelle | historique, repos, reprise | FOR | 1 | 5 | déclaration, zone rouge |
| `memoire` — Mémoire | preparation | principale, secondaire | découverte | FOR | 1 | 10 | journal |
| `mouvements-suivis` — Mouvements suivis | preparation | secondaire, optionnelle | découverte | FOR | 1 | 3 | déclaration, zone rouge |

| Objectif hebdomadaire | Stat. | Niv. | Condition |
| --- | --- | --: | --- |
| `semaine.seances` — Semaine tenue | CON | 1 | Termine {count} séances cette semaine. |
| `semaine.groupes` — Tour complet | END | 1 | Travaille {count} groupes musculaires différents cette semaine. |
| `semaine.principales` — Constance | VOL | 1 | Accomplis la directive principale {count} jours cette semaine. |
| `semaine.ressentis` — Carnet | CON | 2 | Note ton ressenti sur {count} séances cette semaine. |
| `semaine.mesures` — Relevé | FOR | 2 | Mesure-toi sur {count} mouvements classés cette semaine. |

Les objectifs hebdomadaires s'adaptent aux jours prévus restants à partir du jour de génération, hors Veille. Les séances et les ressentis comptent les jours prévus restants. Les groupes et les mouvements classés sont plafonnés par ce que le programme permet. Le jeu en tire deux par semaine, en évitant ceux de la semaine précédente.

## 8. Failles, Gardiens, examen d'ascension, brèches, titres

### Failles (`config/dungeons.json`)

Une faille est une séance de référence standardisée : un test court, toujours le même, qu'on peut retenter.

| Faille | Catégorie | Rang | Niv. | Test |
| --- | --- | --- | --: | --- |
| Faille des pompes | END | E | 1 | Une série de pompes, franchie à 15 répétitions |
| Faille du gainage | CON | E | 2 | Planche tenue 60 s |
| Faille de la cadence | VIT | D | 3 | 12 séries de travail en moins de 35 min |
| Faille des tractions | END | D | 4 | Une série, franchie à 8 répétitions |
| Faille des barres parallèles | END | C | 5 | Une série de dips, franchie à 15 répétitions |
| Faille du poids porté | FOR | C | 5 | Squat à 1 × le poids de corps, 5 répétitions |
| Faille du miroir | FOR | B | 8 | Couché à 1 × le poids de corps, 3 répétitions |
| Faille de la charge et demie | FOR | A | 12 | Squat à 1,5 × le poids de corps, 3 répétitions |
| Faille du double | FOR | S | 16 | Soulevé de terre à 2 × le poids de corps, 3 répétitions |

- **Ouverture** : il faut le niveau, le rang courant (au moins égal au palier demandé) et le matériel de l'exercice. Chaque verrou est affiché en clair.
- **Charge plafonnée** : une faille à charge part du poids de corps, arrondi vers le bas au pas de 0,5 kg. Le poids de corps ne sert qu'à ce calcul. Si cette charge dépasse le dernier record de l'exercice de plus de 5 %, la faille reste verrouillée (« Marque insuffisante »). Sans aucune marque sur l'exercice, elle l'est aussi (« Aucune marque sur ce mouvement »). La faille ne propose donc jamais une charge jamais approchée.
- **Passage** : « Entrer » ouvre une séance liée à la faille, avec son exercice présélectionné. Une seule séance peut être en cours. Le résultat est lu dans le journal à la fin de la séance : la meilleure série pour les répétitions et le maintien, le nombre de séries et la durée pour la cadence.
- **Récompense** : 30 XP à la première réussite de chaque faille dans la semaine. Une faille non franchie reste ouverte, sans pénalité.

### Gardiens

Un Gardien par mouvement principal : couché, squat, soulevé de terre, développé militaire. Ils s'ouvrent au niveau 4, dès qu'un record existe sur le mouvement.

- **Victoire** : battre son propre meilleur indice de jeu, sur une série de 1 à 10 répétitions. Ce n'est jamais un maximum imposé.
- **Suggestion** : même charge, une répétition de plus. À 10 répétitions, plafond des séries classées, la suggestion ajoute un pas de charge, sans dépasser le record + 5 %.
- **Affichage** : une victoire déclenche l'animation plein écran du Gardien, qui remplace le message de record de la même séance. Elle rapporte aussi les 30 XP d'une faille.

### Examen d'ascension

C'est l'Épreuve du Seuil (section 3) vue depuis l'écran des failles. Quand un rang est atteint sans être scellé, l'écran l'annonce : « Rang B atteint. Pour le sceller : une autre séance, un autre jour, sur … ». Il n'y a pas de règle à part : la confirmation suit l'épreuve.

### Brèches

- **Tirage** : à l'ouverture de l'application, une brèche s'ouvre avec une chance sur 20. Le tirage est déterministe : un hachage du profil et de la date, une seule fois par jour, sans hasard caché.
- **Exceptions** : jamais pendant la Veille, jamais le jour de création du profil.
- **Défi** : un défi bonus déclaratif, hors séance et différent des directives du jour, valable 24 h, même au-delà de minuit. Il rapporte 40 XP (secondaire × 2), hors plafond.
- **Sans conséquence** : une brèche ignorée se referme sans pénalité.

### Titres (`config/titles.json`)

Les titres se débloquent par condition, calculée depuis le journal, les validations et les failles. Une fois obtenu, un titre reste acquis. Un seul est équipé à la fois ; il s'affiche sous le rang, sur l'écran de statut, et se change depuis l'écran des titres.

| Titre | Condition |
| --- | --- |
| Première trace | Terminer une première séance |
| Veilleur | 30 jours de série de directives principales |
| Trois marques | 3 records dans le même mois |
| Arpenteur des failles | Une faille franchie dans chaque catégorie |
| Du premier coup | Une Épreuve du Seuil réussie à la première tentative |
| Constant | 8 semaines conformes au planning |
| Dixième palier | Niveau 10 |
| Porteur de sceau | Sceau B |
| Passe-brèche | 3 défis de brèche relevés |
| Briseur de garde | Un Gardien vaincu |

## 9. Garde-fous non négociables

- Aucun objectif de poids corporel, aucune calorie, aucun commentaire sur le physique. Le poids de corps sert uniquement à normaliser la force.
- Aucune quête sur un groupe musculaire non récupéré (48 h). Jamais plus de six jours d'entraînement sur sept : le planning est refusé au-delà, et le septième jour devient un jour de repos.
- La Veille coupe toute pénalité, sans justification à fournir.
- Une pénalité ne fait jamais perdre plus d'un rang.
- Aucune charge suggérée ne dépasse de plus de 5 % le dernier record constaté (`guards/load-cap.ts`, arrondi au pas de 0,5 kg). Les directives ne suggèrent que des charges déjà réalisées. Les failles et les Gardiens restent sous le plafond, ou verrouillés.
- Aucun outil publicitaire, aucun transfert externe de données personnelles, aucun faux classement communautaire.
- La carte de rang partageable masque par défaut le poids de corps, les dates précises et les notes privées. Elle masque aussi les charges des records : avec les scores, elles permettraient d'estimer le poids de corps. Elle montre un aperçu avant export et ne part jamais toute seule (section 11).

## 10. Messages de la Vigie

La Vigie n'envoie pas de notifications éphémères (« toasts »). Ses messages sont des panneaux qui se matérialisent au centre, avec un balayage lumineux, et bloquent l'interface une seconde avant de pouvoir être fermés.

| Événement | Affichage |
| --- | --- |
| Sceau confirmé (passage de rang) | Plein écran, emblème du rang |
| Marque battue (record) | Plein écran |
| Gardien vaincu | Plein écran, anneaux |
| Zone rouge | Plein écran, ton d'alerte |
| Épreuve ouverte, tentative, cible ajustée, épreuve close | Panneau central |
| Faille franchie, titre obtenu, brèche ouverte, niveau atteint | Panneau central |

Règles d'affichage :
- Les événements sont recalculés depuis les sources. Un événement vu est consigné et n'est jamais rejoué, même après un export puis un réimport.
- Rien ne s'affiche pendant une séance en cours : les marques apparaissent à la fin, avec le bilan. Il n'y a jamais de plein écran entre deux séries.
- Au-delà de trois événements en attente (après un import, par exemple), seuls trois sont montrés : d'abord les pleins écrans, puis les plus récents. Les autres sont consignés sans animation.
- Avec la préférence « réduire les animations », le panneau apparaît sans mouvement ; le blocage d'une seconde est conservé.

Les textes sont dans `config/lore.fr.json` (section `system`). La Vigie constate, elle ne fait pas la morale.

## 11. Carte de rang

Une image PNG de 1080 × 1350 px, créée sur l'appareil (canvas), sans service externe ni compte. On l'ouvre depuis l'écran de statut.

| Élément | Par défaut | Remarque |
| --- | --- | --- |
| Pseudo | affiché | |
| Titre équipé | affiché | |
| Rang, score, sceau, niveau, scores des mouvements, statistiques | toujours | le score provisoire est signalé comme tel |
| Charges des records | **masquées** | avec les scores, elles permettraient d'estimer le poids de corps |
| Poids de corps | **masqué** | |
| Dates précises | **masquées** | seul le mois apparaît ; le sceau n'est pas daté |
| Dernière note (série ou séance) | **masquée** | raccourcie à 120 caractères |

- **Aperçu** : il est redessiné à chaque réglage. L'export n'est possible que lorsque l'image affichée correspond aux réglages en cours.
- **Texte de remplacement** : il décrit exactement ce que montre l'image.
- **Envoi** : l'image ne part que sur un geste, « Enregistrer l'image » ou « Partager… » (feuille de partage du système, quand l'appareil la propose). Rien n'est envoyé automatiquement.
- **Nom du fichier** : `seuil-carte-de-rang-<rang>.png`, sans date ni pseudo.
- **Démo** : en mode démo, la carte porte la mention « Démo · saison fictive ».
- **Bouton prudent** : « Revenir aux réglages prudents » remet tous les choix par défaut.

## 12. Où changer quoi

| Fichier | Contenu |
| --- | --- |
| `config/bareme/v1.json` | Bornes, seuils de rang, plafond, fenêtre de 3 séances, axes |
| `config/balance.json` | Niveau, récompenses, plafonds, pénalités, rouille, garde-fous, statistiques, brèches, failles, déblocages d'affichage |
| `config/quests.json` | Modèles de directives et d'objectifs, textes du générateur |
| `config/dungeons.json` | Failles et Gardiens : catégorie, rang, niveau, test, textes |
| `config/titles.json` | Titres et conditions de déblocage |
| `config/exercises.json` | Exercices, groupes musculaires, matériel, mode de saisie de la charge |
| `config/lore.fr.json` | Nom de l'application et de l'entité, terminologie, textes de jeu, messages de la Vigie, textes de la carte de rang |
| `config/theme.json` | Couleurs de l'interface, des rangs et des données (la couleur des courbes est validée pour le fond sombre) |

Une configuration invalide est refusée au chargement, avec la liste complète des problèmes (`lib/config`).
