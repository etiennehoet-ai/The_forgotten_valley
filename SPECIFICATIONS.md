# ANCIENT CHINA – THE FORGOTTEN VALLEY
## Cahier des charges – Version 0.1

**Date :** Décembre 2026  
**Statut :** Projet initial  
**Type :** Jeu vidéo 3D d'exploration  
**Plateforme cible :** Navigateur web desktop

---

## 1. Présentation du projet

### 1.1 Concept

Ancient China – The Forgotten Valley est un jeu vidéo 3D d'exploration à la troisième personne, situé dans un univers fantastique inspiré de la Chine ancienne.

Le joueur incarne un personnage qui découvre et explore progressivement des environnements montagneux, des temples anciens, des forêts, des villages et des lieux mystérieux.

Le projet privilégie initialement l'exploration, l'immersion et la qualité visuelle plutôt que les mécaniques de gameplay complexes.

L'ambition est de construire progressivement un univers cohérent et intéressant, pouvant évoluer à terme vers un jeu d'action-aventure.

### 1.2 Inspirations

Références artistiques et techniques :

- Black Myth: Wukong : environnements, architecture, végétation, éclairages et atmosphère.
- Sumiro : approche de développement 3D dans le navigateur et utilisation de l'IA.
- Peinture traditionnelle chinoise Shan Shui : composition des paysages, montagnes, brume et profondeur.
- Mythologie et folklore chinois : temples, statues, divinités, symboles et lieux mystiques.

Le projet doit posséder sa propre identité visuelle. Il ne s'agit pas de reproduire les assets ou les environnements des jeux de référence.

### 1.3 Direction artistique

Direction hybride semi-réaliste.

Caractéristiques recherchées :

- Environnements détaillés et crédibles.
- Architecture chinoise traditionnelle.
- Végétation relativement réaliste.
- Reliefs montagneux et paysages naturels.
- Éclairage atmosphérique et cinématique.
- Brume et profondeur de champ.
- Palette de couleurs naturelles.
- Quelques éléments fantastiques et mystiques.

L'objectif est d'obtenir un rendu visuellement riche sans imposer un niveau de photoréalisme incompatible avec les ressources disponibles.

---

## 2. Plateforme et technologies

### 2.1 Plateforme

- Jeu accessible depuis un navigateur web.
- Priorité aux ordinateurs desktop.
- Clavier et souris.
- Résolution adaptable.
- Aucun téléchargement ou installation obligatoire pour jouer.
- Hébergement web statique envisageable.

Le développement doit privilégier la compatibilité avec les navigateurs modernes, notamment Chrome et Firefox.

### 2.2 Stack technique

| Composant | Technologie |
|---|---|
| Langage | TypeScript |
| Rendu 3D | Three.js |
| Environnement web | Vite |
| Modélisation 3D | Blender |
| Physique et collisions | Rapier 3D |
| Format des modèles | GLB / glTF |
| Versionnement | Git / GitHub |
| Hébergement | GitHub Pages |

Les dépendances doivent rester limitées et être justifiées.

### 2.3 Principes techniques

- Utiliser TypeScript avec un typage strict.
- Séparer la logique du jeu, le rendu, les contrôles et les environnements.
- Éviter les fichiers contenant plusieurs centaines de lignes de logique sans séparation fonctionnelle.
- Centraliser les paramètres de configuration.
- Charger les modèles 3D de manière asynchrone.
- Prévoir une gestion propre des ressources et de leur libération.
- Éviter les dépendances inutiles.
- Maintenir une version fonctionnelle du jeu après chaque évolution importante.

---

## 3. Gameplay initial

### 3.1 Caméra

Caméra à la troisième personne.

Le personnage doit être visible à l'écran.

La caméra suit le personnage et permet de regarder librement autour de lui à l'aide de la souris.

Caractéristiques :
- Caméra dynamique derrière le personnage.
- Rotation horizontale et verticale.
- Distance ajustable.
- Suivi fluide du personnage.
- Évitement des obstacles lorsque cela est possible.
- Limitation des angles verticaux pour éviter les comportements incohérents.

### 3.2 Déplacements

Contrôles prévus :

| Action | Commande |
|---|---|
| Avancer | Z / W |
| Reculer | S |
| Gauche | Q / A |
| Droite | D |
| Courir | Shift |
| Sauter | Espace |
| Regarder autour | Souris |
| Afficher le menu | Échap |

Le personnage doit se déplacer en fonction de l'orientation de la caméra.

Fonctionnalités :
- Marche.
- Course.
- Rotation progressive du personnage.
- Saut simple.
- Détection du sol.
- Gestion des collisions.
- Empêcher le personnage de traverser les éléments du décor.

### 3.3 Personnage

Pour le premier prototype, un personnage provisoire peut être utilisé.

Il n'est pas nécessaire de disposer immédiatement d'un personnage finalisé.

À terme :
- Modèle 3D cohérent avec l'univers.
- Apparence inspirée des voyageurs ou guerriers de la Chine ancienne.
- Animations de marche, course et saut.
- Transitions fluides entre les animations.
- Gestion des orientations et des déplacements.

### 3.4 Interactions

Non incluses dans le premier prototype.

L'architecture devra toutefois permettre d'ajouter ultérieurement :
- Interactions avec les objets.
- Portes et mécanismes.
- Objets à ramasser.
- Éléments à examiner.
- Points d'intérêt.
- Éléments déclenchant des événements.

---

## 4. Premier environnement : The Forgotten Valley

### 4.1 Concept

Le premier environnement est une vallée montagneuse isolée, comprenant une forêt de bambous, une rivière, un ancien temple et un sanctuaire situé en hauteur.

Le joueur doit pouvoir parcourir librement cet environnement.

L'environnement doit donner une impression de profondeur et de grandeur sans nécessiter la construction d'un monde ouvert gigantesque.

### 4.2 Zones principales

**Zone 1 – Bamboo Forest**

- Forêt de bambous.
- Chemin de terre et de pierre.
- Rochers et végétation.
- Éclairage filtré par les arbres.
- Brume légère.

**Zone 2 – Ancient Bridge**

- Rivière.
- Cascade.
- Pont traditionnel en pierre ou en bois.
- Rochers et végétation.
- Point de vue sur la vallée.

**Zone 3 – Forgotten Temple**

- Cour intérieure.
- Architecture traditionnelle chinoise.
- Bâtiments avec toitures caractéristiques.
- Statues et éléments décoratifs.
- Escaliers et chemins de pierre.

**Zone 4 – Mountain Sanctuary**

- Escalier monumental.
- Sanctuaire situé en hauteur.
- Vue panoramique sur la vallée.
- Montagnes lointaines.
- Ambiance mystique.

Ces quatre zones constituent une proposition de composition. Elles ne doivent pas nécessairement être construites simultanément.

### 4.3 Éléments environnementaux

Éléments naturels :
- Montagnes.
- Rochers.
- Arbres.
- Bambous.
- Herbes.
- Buissons.
- Eau.
- Cascades.

Éléments architecturaux :
- Temples.
- Pavillons.
- Portes traditionnelles.
- Ponts.
- Escaliers.
- Murs de pierre.
- Statues.
- Lanternes.

### 4.4 Ambiance

L'environnement doit intégrer progressivement :

- Lumière naturelle.
- Ombres.
- Brume atmosphérique.
- Nuages ou éléments de ciel.
- Eau animée.
- Végétation animée par le vent.
- Particules légères.
- Ambiance sonore naturelle.

La cohérence artistique est prioritaire sur la quantité d'éléments.

---

## 5. Exigences visuelles et techniques

### 5.1 Qualité visuelle

Le rendu doit privilégier :
- Une bonne composition des scènes.
- Des matériaux cohérents.
- Une lumière travaillée.
- Des environnements suffisamment détaillés.
- Une bonne profondeur visuelle.
- Des transitions naturelles entre les différentes zones.

Les éléments éloignés peuvent utiliser des modèles simplifiés afin de réduire le coût de rendu.

### 5.2 Performances

Le jeu doit rester fluide sur un ordinateur desktop standard.

Objectifs indicatifs :
- Viser 60 FPS lorsque le matériel le permet.
- Éviter les chutes importantes de performances.
- Limiter le nombre d'objets complexes affichés simultanément.
- Utiliser le niveau de détail (LOD) si nécessaire.
- Mutualiser les ressources et utiliser l'instanciation pour la végétation répétitive.
- Optimiser les textures et les modèles 3D.
- Éviter les téléchargements initiaux excessifs.

Les performances doivent être mesurées sur une configuration de référence plutôt que considérées comme garanties.

### 5.3 Chargement

- Afficher un écran de chargement.
- Charger les ressources nécessaires à l'environnement.
- Éviter de bloquer inutilement l'interface.
- Afficher les erreurs de chargement de manière identifiable.

---

## 6. Interface utilisateur

Interface initiale volontairement minimaliste.

Éléments prévus :
- Écran de démarrage.
- Bouton permettant de commencer l'exploration.
- Éventuellement un indicateur de chargement.
- Menu pause accessible avec Échap.
- Possibilité de reprendre la partie.
- Possibilité de revenir à l'écran d'accueil.

Aucune interface complexe ou système d'inventaire n'est nécessaire.

---

## 7. Architecture du projet

Organisation indicative :

```text
ancient-china/
│
├── AGENTS.md
├── SPECIFICATIONS.md
├── README.md
├── package.json
├── tsconfig.json
├── vite.config.ts
│
├── public/
│   └── assets/
│       ├── models/
│       │   ├── characters/
│       │   ├── buildings/
│       │   ├── nature/
│       │   └── environment/
│       ├── textures/
│       ├── audio/
│       └── images/
│
└── src/
    ├── main.ts
    ├── core/
    │   ├── Game.ts
    │   ├── Renderer.ts
    │   └── AssetManager.ts
    │
    ├── player/
    │   ├── Player.ts
    │   ├── PlayerController.ts
    │   └── ThirdPersonCamera.ts
    │
    ├── world/
    │   ├── World.ts
    │   ├── Environment.ts
    │   └── Lighting.ts
    │
    ├── physics/
    │
    ├── interactions/
    │
    ├── ui/
    │
    └── utils/
```

Cette organisation est indicative et pourra être adaptée pendant le développement.

---

## 8. Fonctionnalités hors périmètre initial

Les fonctionnalités suivantes ne sont pas prévues dans la première version :

- Système de combat.
- Ennemis et intelligence artificielle.
- Boss.
- Inventaire.
- Équipement.
- Progression du personnage.
- Arbre de compétences.
- Quêtes.
- Dialogues.
- Histoire scénarisée.
- Sauvegarde de progression.
- Multijoueur.
- Monde ouvert étendu.
- Compatibilité mobile optimisée.

L'architecture ne doit cependant pas empêcher leur ajout ultérieur.

---

## 9. Critères de validation du premier prototype

Le prototype sera considéré comme fonctionnel lorsque :

1. Le jeu peut être lancé dans un navigateur desktop.
2. Le joueur apparaît dans un environnement 3D.
3. Le personnage est visible à la troisième personne.
4. Les déplacements au clavier fonctionnent.
5. Le personnage peut courir et sauter.
6. La caméra suit le personnage et peut être contrôlée à la souris.
7. Les collisions avec le sol et les obstacles fonctionnent.
8. Le personnage ne traverse pas les principaux éléments du décor.
9. L'environnement est suffisamment construit pour permettre une exploration libre.
10. Le jeu reste stable pendant une session de test.

La qualité artistique finale n'est pas un critère bloquant du premier prototype.

---

## 10. Principes de développement avec l'IA

Le développement sera réalisé progressivement avec un agent de programmation IA.

Principes obligatoires :

- Une fonctionnalité ou un ensemble cohérent de fonctionnalités par itération.
- Ne pas générer l'intégralité du jeu en une seule demande.
- Examiner les modifications avant validation.
- Tester chaque fonctionnalité dans le navigateur.
- Corriger les erreurs avant de poursuivre.
- Conserver les versions fonctionnelles dans Git.
- Ne pas remplacer les assets existants sans validation.
- Ne pas inventer de fonctionnalités non demandées.
- Documenter les décisions techniques importantes.

Le projet doit rester compréhensible et maintenable par son développeur.

---

## 11. Évolutions envisagées

### Version 0.1
Prototype 3D : environnement simple, personnage provisoire, caméra et déplacements.

### Version 0.2
Première vallée : reliefs, végétation, chemins et architecture.

### Version 0.3
Amélioration graphique : éclairages, matériaux, brume, eau et effets atmosphériques.

### Version 0.4
Personnage finalisé : modèle 3D, rigging et animations.

### Version 0.5
Environnement enrichi : détails architecturaux, sons et éléments animés.

### Version 0.6
Premières interactions avec le monde.

### Version 1.0
Première expérience d'exploration complète et cohérente, avec environnement finalisé et navigation stable.

Les versions sont des jalons fonctionnels et non des engagements calendaires.

---

## 12. Philosophie générale

Le projet doit être développé comme un jeu vidéo évolutif et non comme une démonstration 3D jetable.

La priorité est de construire des fondations techniques solides, puis de développer progressivement un univers visuellement cohérent.

La qualité de l'environnement, l'immersion et la fluidité de déplacement sont prioritaires sur la multiplication des fonctionnalités.

Chaque étape doit produire un résultat jouable, testable et conservable.