# Candidatures et étudiants

Cette page explique comment examiner les candidatures, les valider ou les rejeter, puis retrouver les étudiants.

**Profils concernés :** Administrateur, Secrétaire académique.

Le parcours vu du côté du candidat est décrit dans [Parcours candidat et étudiant](parcours-candidat-etudiant.md). Les statuts d'une candidature y sont détaillés.

## La liste des candidatures

Menu **Admission › Candidatures**.

![Liste des candidatures avec les filtres par faculté et par statut](../assets/captures/candidatures/candidatures-liste.png)

La liste de l'écran **Candidatures** affiche par défaut **Candidat**, **E-mail**, **Téléphone**, **Soumise le** et **Statut**. Le bouton **Colonnes** ajoute **Genre** et **Créée le** (date de création du dossier, même en brouillon). Toutes ces colonnes se filtrent avec **Filtres** : par exemple **Téléphone** « est vide », **Soumise le** « entre » deux dates, ou **Genre** « est l'une des valeurs ». Le champ de recherche accepte un nom, un e-mail ou un téléphone. Cochez des candidatures pour n'imprimer ou n'exporter qu'elles (voir [Travailler avec les listes](prise-en-main.md#travailler-avec-les-listes)).

Pour restreindre la liste :

- **Toutes les facultés** : choisissez une faculté ;
- **Filtres**, colonne **Statut** : cochez un ou plusieurs statuts parmi **Brouillon**, **En attente**, **Validée**, **Rejetée** et **Annulée** ;
- **Rechercher…** et **Filtres** : voir [Travailler avec les listes](prise-en-main.md#travailler-avec-les-listes).

Pour saisir une candidature pour le compte d'une personne, ouvrez le formulaire public de pré-inscription (adresse `/apply` de la plateforme).

## Examiner une candidature

1. Dans la liste, cliquez sur la ligne de la candidature.
2. La fiche affiche le dossier complet et les **Documents** déposés, avec le compteur de pièces.
3. Cliquez sur un document pour le prévisualiser. **Ouvrir dans un nouvel onglet** l'affiche en grand.

**Précédent** et **Suivant**, en haut de la fiche, passent à la candidature voisine dans la liste. La position est affichée entre les deux, par exemple « 3/42 ».

![Fiche d'une candidature avec les boutons Valider, Rejeter et Modifier](../assets/captures/candidatures/candidature-fiche.png)

## Valider une candidature

1. Ouvrez la fiche de la candidature.
2. Cliquez sur **Valider**.
3. Confirmez. Si le dossier est encore au statut **Brouillon**, la confirmation vous prévient que les documents sont peut-être incomplets.

**Résultat attendu :** le message « Candidature validée avec succès. » s'affiche, et le statut passe à **Validée**. Ensuite, automatiquement :

- une fiche étudiant est créée, avec un matricule ;
- le compte de la personne reçoit le profil **Étudiant** ;
- la personne est prévenue par e-mail.

La fiche étudiant apparaît dans **Académique › Étudiants**.

### Valider plusieurs candidatures

1. Dans la liste, cochez les candidatures à valider.
2. Dans la barre qui apparaît, cliquez sur **Valider**.
3. Vérifiez les noms cités, puis confirmez.

Seules les candidatures **Brouillon** ou **En attente** sont validées ; les autres cochées sont ignorées, et la confirmation l'indique. La validation ne peut pas être annulée.

**Résultat attendu :** le message « N validée(s) » s'affiche, et la liste se recharge. Chaque candidature validée suit les mêmes étapes automatiques qu'une validation depuis la fiche. Si le serveur en refuse, le message indique le nombre d'échecs et la raison du premier.

Le bouton **Valider** n'apparaît que pour les personnes autorisées à modifier les candidatures. Il n'y a pas de rejet groupé : un rejet demande un motif, saisi depuis la fiche.

## Rejeter une candidature

1. Ouvrez la fiche de la candidature.
2. Cliquez sur le bouton **Autres actions** (⋮), en haut à droite, puis sur **Rejeter**.
3. Dans **Motif du rejet**, indiquez la raison. Le motif est obligatoire, 500 caractères au plus.
4. Cliquez sur **Rejeter**.

**Résultat attendu :** le message « Candidature rejetée avec succès. » s'affiche, et le statut passe à **Rejetée**. La personne reçoit un e-mail avec le motif.

![Fenêtre Rejeter la candidature avec le champ Motif du rejet](../assets/captures/candidatures/candidature-rejet.png)

## Corriger un dossier

1. Ouvrez la fiche de la candidature.
2. Cliquez sur **Modifier**.
3. Corrigez les champs.
4. Cliquez sur **Enregistrer**, ou sur **Annuler** pour abandonner.

**Résultat attendu :** le message « Dossier du candidat mis à jour. » s'affiche.

**Valider**, **Rejeter** et **Modifier** ne sont disponibles qu'aux statuts **Brouillon** et **En attente**. Une candidature validée ou rejetée ne peut plus être modifiée.

## Les étudiants

Menu **Académique › Étudiants**.

![Liste des étudiants avec les filtres par faculté, programme et promotion](../assets/captures/candidatures/etudiants-liste.png)

La liste de l'écran **Étudiants** affiche par défaut **Étudiant**, **Matricule**, **Promotion**, **Faculté** et **E-mail**. Le bouton **Colonnes** ajoute par exemple **Genre**, **Nationalité** ou **Téléphone**. La recherche accepte un nom, un matricule ou une promotion. Restreignez la liste avec **Toutes les facultés**, **Programme** et **Promotion**. Les étudiants sont classés par nom (nom de famille, puis prénom). Les boutons **Imprimer** et **Exporter en Excel** reprennent la liste affichée ; une première colonne **N°** numérote les lignes. Pour n'imprimer ou n'exporter que certains étudiants, cochez-les : le bouton devient « Imprimer la sélection (3) » et l'impression indique « Sélection : 3 éléments sur 42 ». Changer la recherche, les filtres, la faculté, le programme ou la promotion décoche tout. Le fichier Excel est un tableau brut : la première ligne porte les noms des colonnes, sans titre ni mise en forme.

Si la base compte beaucoup d'étudiants, seuls les premiers sont chargés. Un message l'indique : choisissez alors une faculté, un programme ou une promotion.

### Modifier une fiche étudiant

1. Dans la liste, cliquez sur l'étudiant.
2. La fiche présente les **Informations personnelles**, le **Parcours académique** et la partie **Famille et urgence**.
3. Cliquez sur **Modifier**, corrigez, puis cliquez sur **Enregistrer**.

**Résultat attendu :** le message « Étudiant modifié. » s'affiche.

## Erreurs fréquentes

| Message | Cause | Que faire |
|---|---|---|
| « Le motif de rejet est obligatoire. » | Le motif est vide. | Saisissez un motif. |
| « Le motif ne peut pas dépasser 500 caractères. » | Le motif est trop long. | Raccourcissez-le. |
| « Impossible de valider la candidature. » | Le serveur a refusé la validation, par exemple parce qu'elle a déjà été validée. | Cliquez sur **Liste**, actualisez, puis rouvrez la fiche. |
| **Candidature introuvable** | Elle a peut-être été supprimée, ou n'est pas dans votre périmètre : chaque profil ne voit que les candidatures auxquelles ses droits donnent accès. | Revenez à la liste et actualisez-la. Si la candidature doit vous être accessible, contactez un administrateur. |
| « Formulaire incomplet » | Un champ obligatoire du dossier est vide. | Complétez les champs signalés. |
