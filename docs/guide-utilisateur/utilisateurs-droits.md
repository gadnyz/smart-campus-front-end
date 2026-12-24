# Utilisateurs, profils et droits

Cette page explique comment créer les comptes et régler ce que chacun peut faire dans l'application.

**Profils concernés :** Administrateur. Le profil Secrétaire académique a aussi accès à ces écrans dans la configuration actuelle.

Menu **Configuration › Paramètres**, onglet **Identité**. Il contient quatre écrans : **Utilisateurs**, **Profils métier**, **Rôles** et **Privilèges**.

## Comment les droits sont organisés

Les droits s'emboîtent sur quatre niveaux :

```mermaid
flowchart LR
    U[Utilisateur] --> PM[Profil métier]
    PM --> R[Rôle]
    R --> P[Privilège]
    U -. privilège accordé directement .-> P
```

| Élément | Définition | Exemple |
|---|---|---|
| **Utilisateur** | Un compte de connexion. | Le compte d'un professeur. |
| **Profil métier** | La fonction de la personne. Un compte peut en avoir plusieurs. | **Administrateur**, **Secrétaire académique**, **Professeur**, **Étudiant**, **Candidat**. |
| **Rôle** | Un ensemble de privilèges, attaché à un ou plusieurs profils. Son nom suit le format `ROLE_XXX`. | `ROLE_ADMIN` |
| **Privilège** | Un droit précis : une action sur un type d'élément, avec une **portée**. | « Cours — Consulter (Faculté) » |

La **portée** d'un privilège indique sur quoi il s'applique :

| Portée | S'applique à |
|---|---|
| **Personnel** | Ce qui concerne la personne elle-même : son dossier, son horaire. |
| **Promotion** | Sa promotion. |
| **Programme** | Son programme. |
| **Faculté** | Sa faculté. Le compte doit être rattaché à une faculté. |
| **Tous** | Toute l'université. |

Dans la plupart des cas, il suffit d'attribuer le bon **profil métier** à un compte. Les rôles et les privilèges se modifient rarement.

Certains comptes sont créés automatiquement : celui d'un candidat à l'envoi de sa pré-inscription, et celui d'un professeur à son enregistrement (voir [Professeurs](professeurs.md#enregistrer-un-professeur)).

## Les utilisateurs

Écran **Utilisateurs**.

![Liste des utilisateurs ; noms d'utilisateur et e-mails masqués](../assets/captures/utilisateurs-droits/utilisateurs-liste.png)

La liste de l'écran **Utilisateurs** affiche : **Nom d'utilisateur**, **Email**, **Profils** et **Dernière connexion** (« Jamais » pour un compte qui ne s'est jamais connecté). La colonne **Actif** est masquée par défaut : ajoutez-la depuis le choix des colonnes.

La barre d'outils de la liste permet de rechercher (nom d'utilisateur, e-mail ou profil), de filtrer, de choisir les colonnes, d'imprimer, d'exporter vers Excel et d'actualiser. L'impression et l'export reprennent les lignes filtrées et les colonnes affichées ; une première colonne **N°** numérote les lignes dans l'ordre de l'écran.

Pour n'imprimer ou n'exporter que certains comptes, cochez-les : le bouton devient « Imprimer la sélection (3) », le document ne contient que ces comptes, numérotés de 1 à 3, et l'impression indique « Sélection : 3 éléments sur 42 ». Sans case cochée, toute la liste filtrée est imprimée.

Le fichier Excel est un tableau brut, prêt à retravailler : la première ligne porte les noms des colonnes (« N° » en premier), les comptes suivent, sans titre ni mise en forme. Le titre, les filtres et la mention de la sélection ne figurent que sur l'impression.

Cliquez sur une ligne (ou sur sa flèche) pour ouvrir la fiche de l'utilisateur. Dans la fiche, **Précédent** et **Suivant** parcourent les utilisateurs dans l'ordre de la liste, recherche et filtres compris.

### Supprimer plusieurs utilisateurs

Réservé aux personnes qui peuvent supprimer des utilisateurs.

1. Cochez les comptes à supprimer. La case de l'en-tête coche tous les comptes de la page affichée. Votre propre compte peut être coché (pour l'imprimer) mais n'est jamais supprimé depuis la liste : la confirmation le rappelle.
2. Dans la barre qui remplace le titre (« 3 utilisateurs sélectionnés »), cliquez sur **Supprimer**.
3. Vérifiez la liste des comptes dans la confirmation, puis cliquez sur **Supprimer**.

**Résultat attendu :** le message « 3 supprimés » s'affiche et la liste se recharge. Si certains comptes n'ont pas pu être supprimés, le message donne le nombre d'échecs et la raison du premier. Changer la recherche ou les filtres décoche tous les comptes.

### Importer des utilisateurs

Réservé aux personnes qui peuvent créer des utilisateurs.

1. Dans la barre d'outils de la liste, cliquez sur **Importer**, puis téléchargez le modèle Excel.
2. Remplissez une ligne par compte : **Nom d'utilisateur** (3 à 30 caractères, commençant par une lettre, sans espace), **Email** et **Profils**. Pour donner plusieurs profils, séparez-les par une virgule, par exemple « Professeur, Secrétaire académique ». Vous pouvez écrire le nom du profil en français ou son code (PROFESSOR).
3. Chargez le fichier, vérifiez les erreurs signalées ligne par ligne, puis lancez l'import.

**Résultat attendu :** un compte est créé pour chaque ligne valide, et chaque personne reçoit ses identifiants par e-mail. L'import n'attribue pas de faculté : si un profil en a besoin, renseignez-la ensuite dans la fiche de l'utilisateur.

### Créer un utilisateur

1. Cliquez sur **Nouveau**. L'écran **Créer un nouvel utilisateur** s'ouvre.
2. Saisissez le **Nom d'utilisateur** : 3 à 30 caractères, sans espace.
3. Saisissez l'**Email**.
4. Dans **Profils métier**, choisissez au moins un profil.
5. Choisissez la **Faculté (facultatif)**. Elle est nécessaire pour les profils dont les droits portent sur une faculté, comme le Secrétaire académique.
6. Cliquez sur **Créer**.

**Résultat attendu :** le message « Utilisateur … créé avec succès. » s'affiche. La personne reçoit ses identifiants de connexion par e-mail.

### La fiche d'un utilisateur

Cliquez sur un utilisateur pour ouvrir sa fiche. Son nom d'utilisateur sert de titre. Les actions **Liste**, **Modifier**, **Activer** ou **Désactiver** et **Supprimer** sont dans la barre du haut ; selon la largeur de l'écran, les dernières passent dans le menu **⋮**.

![Fiche d'un utilisateur : profils métier et autorisations ; identité masquée](../assets/captures/utilisateurs-droits/utilisateur-fiche.png)

| Action | Procédure | Résultat attendu |
|---|---|---|
| **Modifier** le compte | Cliquez sur **Modifier**, changez le **Nom d'utilisateur**, l'**Email** ou la **Faculté**, puis cliquez sur **Enregistrer**. | « Utilisateur mis à jour avec succès. » |
| **Désactiver** | Cliquez sur **Désactiver**. La personne ne peut plus se connecter. | « Utilisateur désactivé. » |
| **Activer** | Cliquez sur **Activer** pour un compte désactivé. | « Utilisateur activé. » |
| **Assigner un profil** | Choisissez le profil dans **Assigner un profil**, puis cliquez sur **Assigner**. | « Profil assigné avec succès. » |
| Retirer un profil | Cliquez sur la croix du profil, dans **Profils métier**. | « Profil retiré avec succès. » |
| **Accorder un privilège** | Choisissez un ou plusieurs privilèges, puis cliquez sur **Accorder**. Ces privilèges s'ajoutent à ceux des profils. | « Privilège(s) accordé(s). » |
| Révoquer un privilège | Cliquez sur la croix du privilège, dans **Autorisations**, puis sur **Révoquer**. | « Privilège révoqué. » |
| **Supprimer** | Cliquez sur **Supprimer**, puis confirmez. | « Utilisateur supprimé avec succès. » |

La partie **Autorisations** liste tous les droits du compte. La partie **Informations** indique les dates de création, de modification et de dernière connexion.

**Précédent** et **Suivant** passent à l'utilisateur voisin dans la liste, y compris quand la fiche est ouverte depuis un lien direct (ordre alphabétique des noms d'utilisateur).

Sur votre propre fiche, **Désactiver** et **Supprimer** ne sont pas proposés : vous ne pouvez pas vous couper l'accès par erreur.

## Les profils métier

Écran **Profils métier**.

![Liste des profils métier avec leurs rôles](../assets/captures/utilisateurs-droits/profils-metier.png)

La **Liste des profils métier** affiche chaque profil et ses **Rôles**.

- **Créer un profil :** cliquez sur **Nouveau**, saisissez le **Nom du profil** (2 caractères au moins), puis cliquez sur **Créer**.
- **Ajouter des rôles à un profil :** ouvrez le profil, choisissez les rôles dans **Ajouter des rôles**, puis cliquez sur **Ajouter**. Message attendu : « Rôles ajoutés au profil. »
- **Supprimer un profil :** ouvrez-le, cliquez sur **Supprimer**, puis confirmez.

## Les rôles

Écran **Rôles**.

- **Créer un rôle :** cliquez sur **Nouveau**, saisissez le **Nom du rôle** au format `ROLE_XXX` (majuscules et tirets bas uniquement), puis cliquez sur **Créer**.
- **Ajouter des privilèges à un rôle :** ouvrez le rôle, choisissez les privilèges dans **Ajouter des privilèges**, puis cliquez sur **Ajouter**. Message attendu : « Privilèges ajoutés au rôle. »

Les privilèges sont regroupés par type d'élément (Cours, Facultés, Horaires…), avec leur action et leur portée.

## Les privilèges

Écran **Privilèges**.

![Catalogue des privilèges : autorité, ressource, action et portée](../assets/captures/utilisateurs-droits/privileges.png)

Le **Catalogue des privilèges** liste tous les droits connus : **Autorité**, **Ressource**, **Action** et **Portée**. Les privilèges s'attribuent par les rôles, dans l'écran **Rôles**.

!!! warning "Réservé aux administrateurs techniques"
    Un privilège n'a d'effet que si l'application le reconnaît. Créer ou supprimer un privilège sert surtout lors de l'ajout d'une fonctionnalité. Supprimer un privilège le retire de tous les rôles et de tous les utilisateurs qui le portent.

- **Créer un privilège :** cliquez sur **Nouveau**, saisissez l'autorité au format `module:ressource:action:portée` (par exemple `academic:course:read:faculty`), puis cliquez sur **Créer**.
- **Supprimer un privilège :** cliquez sur le bouton **Supprimer** de sa ligne, puis confirmez.

## Erreurs fréquentes

| Message | Cause | Que faire |
|---|---|---|
| « Ce nom d'utilisateur est déjà utilisé. Choisissez-en un autre. » | Le nom d'utilisateur existe déjà. | Choisissez-en un autre. |
| « Un utilisateur avec ces informations existe déjà. » | L'e-mail est déjà utilisé par un compte. | Recherchez le compte existant dans la liste. |
| « Sélectionnez au moins un profil. » | Aucun profil n'est choisi. | Choisissez au moins un profil métier. |
| « Le nom doit respecter le format ROLE_XXX (majuscules et underscores uniquement). » | Le nom du rôle ne suit pas le format. | Par exemple `ROLE_GESTIONNAIRE`. |
| « Ce privilège existe déjà. » | L'autorité est déjà dans le catalogue. | Aucune action. |
| « Catalogue de privilèges indisponible (permission identity:privilege:read:all requise). » | Votre profil ne peut pas lire les privilèges. | Demandez à un administrateur. |
| Une personne voit **Accès refusé** | Son compte n'a pas le profil ou le privilège nécessaire. | Vérifiez ses **Profils métier** et ses **Autorisations** dans sa fiche. |
