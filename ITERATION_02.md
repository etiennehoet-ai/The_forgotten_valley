# ITERATION 02 — PERSONNAGE ET PREMIER ENVIRONNEMENT EXPLORABLE

**Projet :** Ancient China – The Forgotten Valley  
**Version cible :** 0.2  
**Statut :** À développer  
**Prérequis :** Itération 01 validée

---

## 1. Objectif général

L'objectif de cette itération est de transformer la scène 3D technique actuelle en une première véritable expérience d'exploration.

Le joueur doit pouvoir contrôler un personnage à la troisième personne et parcourir un premier environnement inspiré de la Chine ancienne.

Cette itération doit introduire simultanément les premières mécaniques de déplacement et les premières bases de l'environnement artistique.

Il ne s'agit pas encore de construire un environnement définitif ou un jeu complet.

La priorité est d'obtenir une première scène cohérente, fonctionnelle et suffisamment intéressante visuellement pour servir de fondation aux futures évolutions.

## 2. Consignes préalables

Avant toute modification :

1. Examiner l'intégralité de la structure actuelle du projet.
2. Examiner les fichiers principaux et les dépendances installées.
3. Comprendre comment la scène 3D actuelle est initialisée et affichée.
4. Identifier les éléments qui peuvent être conservés.
5. Identifier les éventuelles modifications nécessaires à l'architecture.

Ne pas repartir de zéro.

Ne pas supprimer ou remplacer des éléments existants sans justification.

Ne pas réécrire inutilement les systèmes déjà fonctionnels.

Avant de commencer l'implémentation, présenter brièvement le plan technique envisagé.

## 3. Personnage et contrôles

### 3.1 Personnage provisoire

Introduire un personnage visible à la troisième personne.

Pour cette version, un modèle provisoire est accepté.

Ordre de préférence :
- Modèle humanoïde existant et réutilisable avec animations.
- Modèle 3D simple avec proportions humanoïdes.
- Capsule ou représentation provisoire si les deux précédentes solutions sont trop contraignantes.

Ne pas consacrer de temps à la création du personnage définitif.

Le système doit être conçu pour permettre de remplacer ultérieurement le modèle sans réécrire le contrôleur.

### 3.2 Caméra

Mettre en place une véritable caméra à la troisième personne.

Comportement attendu :
- Positionnée derrière le personnage.
- Suit les déplacements du personnage.
- Rotation horizontale et verticale avec la souris.
- Mouvement fluide.
- Distance ajustable.
- Limitation des angles verticaux.
- Éviter autant que possible que la caméra traverse les obstacles.

La caméra doit être indépendante du modèle visuel du personnage.

### 3.3 Déplacements

Commandes souhaitées :

| Action | Commande |
|---|---|
| Avancer | Z / W |
| Reculer | S |
| Gauche | Q / A |
| Droite | D |
| Courir | Shift |
| Sauter | Espace |
| Regarder autour | Souris |
| Libérer la souris / menu | Échap |

Le déplacement doit être relatif à l'orientation de la caméra.

Fonctionnalités :
- Déplacement fluide.
- Accélération et décélération raisonnables.
- Rotation progressive du personnage vers sa direction de déplacement.
- Gestion de la gravité.
- Saut simple.
- Détection du sol.
- Gestion des collisions.
- Empêcher les déplacements à travers les obstacles.

Le personnage doit pouvoir se déplacer sur les reliefs du terrain sans traverser le sol ni rester bloqué inutilement.

Prévoir une architecture permettant d'ajouter ultérieurement les animations de marche, course et saut.

### 3.4 Physique

Évaluer la solution de physique la plus adaptée à l'architecture actuelle.

Rapier 3D est privilégié pour les collisions et la gestion du personnage si aucune solution satisfaisante n'est déjà présente.

Éviter de développer un système de collisions entièrement personnalisé.

Le personnage doit disposer d'un collider adapté à sa morphologie.

Les objets solides de l'environnement devront pouvoir disposer de collisions.

## 4. Premier environnement : The Forgotten Valley

### 4.1 Direction artistique

Direction artistique hybride semi-réaliste.

Inspirations :
- Black Myth: Wukong.
- Architecture traditionnelle chinoise.
- Paysages montagneux chinois.
- Peinture paysagère Shan Shui.
- Univers fantastiques inspirés de la Chine ancienne.

Le résultat doit évoquer une vallée ancienne, mystérieuse et relativement sauvage.

Ne pas produire une scène composée uniquement de formes géométriques primitives sans identité artistique.

Les primitives peuvent être utilisées pour le prototypage, mais doivent être accompagnées progressivement de véritables éléments de décor.

### 4.2 Composition générale

Créer une première vallée explorable de dimensions raisonnables.

La scène doit comporter :

**A. Terrain et reliefs**
- Sol irrégulier.
- Quelques variations d'altitude.
- Petites collines.
- Rochers.
- Reliefs montagneux en arrière-plan.
- Chemin principal traversant l'environnement.

**B. Végétation**
- Bambous.
- Quelques arbres.
- Buissons.
- Herbes.
- Végétation répartie de manière naturelle.

**C. Architecture**
- Une première construction traditionnelle chinoise.
- Toiture caractéristique.
- Poteaux et éléments en bois.
- Quelques éléments de décoration.
- Un chemin ou des marches permettant d'y accéder.

**D. Éléments complémentaires**
- Quelques rochers.
- Petits éléments de pierre.
- Éventuellement un point d'eau.
- Éléments décoratifs cohérents avec l'univers.

Il n'est pas nécessaire de construire immédiatement les quatre grandes zones prévues dans le cahier des charges.

Commencer par une zone compacte et cohérente.

### 4.3 Composition visuelle

L'environnement doit être conçu comme une véritable scène de jeu.

Prévoir :
- Un premier plan relativement détaillé.
- Une zone intermédiaire explorable.
- Des éléments de décor en arrière-plan.
- Des montagnes ou reliefs permettant de fermer visuellement l'horizon.
- Des points de vue intéressants.

Éviter que le joueur ait constamment l'impression de se trouver sur une plateforme plate entourée d'objets.

L'environnement doit donner une impression de profondeur.

### 4.4 Environnement et collisions

Les éléments suivants doivent disposer de collisions adaptées lorsqu'ils sont solides :
- Terrain.
- Rochers importants.
- Bâtiments.
- Murs.
- Obstacles principaux.

Les éléments décoratifs légers peuvent rester sans collisions pour limiter les coûts de calcul.

Le joueur ne doit pas pouvoir sortir accidentellement de la zone construite.

## 5. Ambiance visuelle initiale

Introduire progressivement les premiers éléments de direction artistique :

- Éclairage naturel.
- Ciel cohérent avec l'environnement.
- Couleurs naturelles.
- Matériaux différenciés.
- Brume atmosphérique légère.
- Ombres si les performances le permettent.

Ne pas chercher à implémenter immédiatement des effets graphiques complexes.

Privilégier la composition, les proportions, les couleurs et la cohérence générale.

## 6. Organisation du code

Conserver une séparation claire entre :
- Contrôleur du personnage.
- Modèle visuel du personnage.
- Caméra.
- Physique.
- Environnement.
- Gestion des assets.
- Éclairage.

Éviter de regrouper l'ensemble de la logique dans un unique fichier principal.

Prévoir la possibilité de modifier ou remplacer indépendamment les éléments suivants :
- Modèle du personnage.
- Caméra.
- Contrôles.
- Terrain.
- Éléments architecturaux.
- Végétation.

Ne pas ajouter de dépendances supplémentaires sans nécessité technique.

## 7. Performances

Le jeu doit rester fluide dans un navigateur desktop.

Prévoir :
- Une quantité raisonnable de végétation.
- Des modèles optimisés.
- La réutilisation des mêmes ressources.
- L'instanciation pour les éléments répétitifs lorsque pertinent.
- Une gestion correcte des ressources graphiques.

Ne pas sacrifier inutilement les performances pour multiplier les détails.

## 8. Méthode de développement

Développer cette itération en trois sous-étapes.

### Sous-étape 02.1 — Personnage et caméra

Implémenter et tester :
- Personnage.
- Caméra troisième personne.
- Déplacements.
- Course.
- Saut.
- Physique.
- Collisions.

Valider cette sous-étape avant de poursuivre.

### Sous-étape 02.2 — Construction de la vallée

Ajouter progressivement :
- Terrain.
- Reliefs.
- Chemin.
- Rochers.
- Bambous.
- Arbres.
- Première construction chinoise.
- Montagnes en arrière-plan.

Valider que le personnage peut parcourir correctement la zone.

### Sous-étape 02.3 — Première identité visuelle

Améliorer :
- Matériaux.
- Éclairage.
- Couleurs.
- Brume.
- Composition.
- Détails environnementaux.

Valider le rendu dans le navigateur.

Ne pas commencer une sous-étape suivante tant que les fonctionnalités principales de la précédente ne sont pas correctement testées.

## 9. Critères de validation

L'itération sera considérée comme terminée lorsque :

1. Le personnage est visible et contrôlable.
2. La caméra fonctionne à la troisième personne.
3. Les commandes clavier fonctionnent correctement.
4. La souris permet de regarder autour du personnage.
5. Le personnage peut marcher, courir et sauter.
6. Les collisions principales fonctionnent.
7. Le personnage peut parcourir les reliefs du terrain.
8. Une première vallée chinoise est présente.
9. L'environnement contient de véritables éléments architecturaux et naturels.
10. L'environnement possède une première identité visuelle cohérente.
11. Le jeu reste stable pendant une session de test.

## 10. Hors périmètre

Ne pas développer dans cette itération :
- Combats.
- Ennemis.
- Inventaire.
- Quêtes.
- Dialogues.
- Système de sauvegarde.
- Multijoueur.
- Monde ouvert étendu.
- Personnage définitif.
- Animations complexes.

## 11. Compte rendu attendu

À la fin de chaque sous-étape, fournir :

- Liste des fichiers créés et modifiés.
- Description des fonctionnalités implémentées.
- Dépendances ajoutées et justification.
- Problèmes rencontrés et solutions.
- Tests effectués.
- Éléments restant à améliorer.

Mettre à jour la documentation du projet lorsque des décisions techniques importantes sont prises.

Ne pas déclarer une fonctionnalité terminée sans l'avoir vérifiée dans le navigateur.

---

**Priorité absolue :** obtenir une première expérience d'exploration 3D cohérente, dans laquelle le personnage et l'environnement fonctionnent ensemble. La qualité artistique doit progresser dès cette itération, mais sans compromettre les fondations techniques.