---
name: page-detail
description: Crée, complète ou audite une page Angular de détail d'une entité dans Smart Campus (fiche d'un enregistrement ouverte depuis une liste) selon le contrat commun — sous-barre avec titre, actions et navigation Précédent/Suivant, chargement par l'identifiant de l'URL, états chargement/introuvable/erreur, sections d'informations, sous-listes liées, modification, duplication et suppression protégées par permissions, variante « mon/ma … ». Utiliser dès qu'on crée une page de détail ou une fiche, qu'on ajoute la navigation précédent/suivant, une section, une sous-liste ou l'action dupliquer à une fiche, ou qu'on demande si une fiche respecte le standard.
---

# Page de détail — contrat commun Smart Campus

Une page de détail affiche un enregistrement, ouvert depuis sa page liste ou par un lien direct. Les briques existent dans le projet : les brancher, ne jamais les réécrire.

| Brique | Rôle |
|---|---|
| `shared/ui/content-subtopbar` (`app-content-subtopbar`, `SubtopbarAction`, `SubtopbarNavigation`) | Titre, actions de la page, navigation Précédent/Suivant avec position |
| `shared/navigation/detail-navigation.service.ts` (`DetailNavigationService`) | Ordre des lignes de la liste, conservé en sessionStorage par `scope` |
| `shared/navigation/go-back.ts` (`goBack`, `hasInAppHistory`) | Retour à l'écran précédent, avec une route de repli pour les liens directs |
| `core/permissions/permission.service.ts` (`hasAnyPermission`, `canWrite`) | Affichage conditionnel des actions |
| `shared/http` (`apiErrorMessage`, `readableApiText`) | Messages d'erreur lisibles |
| Skill `page-liste` | Contrat de toute sous-liste en tableau affichée dans la fiche |

Lire ces fichiers avant d'écrire du code : leurs commentaires font foi, et ils prévalent sur ce skill s'ils ont évolué. Respecter aussi `conventions_architecturales.md` (standalone, `inject()`, signals, OnPush).

## Étape 0 — Cadrage : demander avant de coder

Relever ce que la demande fournit. Lire le modèle, le service, l'endpoint `GET /{id}` et la page liste correspondante. Puis **demander ce qui manque ou reste douteux** avec l'outil AskUserQuestion : au plus 4 questions en un seul appel, option par défaut en premier avec la mention « (Recommandé) ».

Points à vérifier :

1. **Contenu.** Quels champs dans l'en-tête (nom, code, statut, avatar) ? Quelles sections (informations générales, rattachements, historique…) ? Faut-il des onglets, ou des cartes empilées suffisent-elles ? Par défaut : des cartes empilées, et des onglets seulement au-delà de 3 sections lourdes.
2. **Sous-listes liées** (les programmes d'une faculté, les cours d'un professeur…). Lesquelles ? Chacune se gère-t-elle depuis la fiche (ajout, modification, suppression) ou est-elle en lecture seule ?
3. **Modification.** Dans un dialogue (par défaut), dans la fiche elle-même (mode édition), ou dans une page séparée ? Quels champs sont modifiables ?
4. **Suppression.** Est-elle permise depuis la fiche ? Par défaut, après suppression, on revient à la liste.
   - **Duplication.** Par défaut **oui** dès que la création est permise. Si l'entité a des champs uniques (code, nom, e-mail…), demander comment les traiter (dialogue prérempli à ajuster — recommandé —, suffixe « (copie) », ou copie directe). Demander aussi si les sous-listes et pièces jointes doivent être copiées (par défaut non).
5. **Navigation Précédent/Suivant.** Par défaut **oui** dès qu'une page liste existe. À demander seulement s'il n'y a pas de liste (fiche atteinte autrement).
6. **Variante « mon/ma … »** (l'utilisateur consulte sa propre fiche, par exemple sa faculté ou son profil, sans identifiant dans l'URL) : à demander si un profil non administrateur doit y accéder.
7. **Permissions** de lecture, modification, suppression, et de chaque sous-liste. Si les codes n'existent pas dans le `permission.model.ts` du module, demander plutôt qu'inventer.

Règles :
- Ce qui est explicite dans la demande ne se redemande pas.
- Tout élément du contrat que l'utilisateur dit d'ignorer est **noté dans le récapitulatif final** comme volontairement omis.
- Si l'utilisateur dit « fais au mieux », appliquer les choix par défaut ci-dessus et les lister.

## Étape 1 — Route et chargement

- Route `<entites>/:id` déclarée dans le `routes.ts` du module, avec un garde de permission de **lecture** seulement. Variante « mon/ma » : une route sans `:id` avec `data: { own<Entite>: true }`.
- `ngOnInit` : lire `route.paramMap`, sans se contenter de `snapshot`, car Précédent/Suivant réutilise le même composant. Sans `id`, rediriger vers `/notfound`.
- Signals : `entity`, `loading`, `saving`, `navigationState`, et un signal par dialogue (`…DialogVisible`, `editing…Id`).
- `load(id)` : `loading` à vrai, puis enregistrement de l'entité. En cas de 404, aller à `/notfound`. Pour toute autre erreur, afficher un toast `apiErrorMessage(...)` et garder la page affichée.
- Les données annexes (options de listes déroulantes, sous-listes) se chargent séparément et ne bloquent pas l'affichage de la fiche.

## Étape 2 — Sous-barre et navigation

- `<app-content-subtopbar kicker="<Module>" [title]="title()" [actions]="actions()" [navigation]="navigation()" [maxVisible]="2" />`
- `title = computed(...)` : libellé lisible de l'entité (« CODE — Nom »), avec un libellé générique tant que rien n'est chargé.
- `actions = computed<SubtopbarAction[]>` dans cet ordre :
  1. **Liste** (`pi pi-list`, secondaire), si l'utilisateur a la lecture de la liste ;
  2. **Modifier** (`primary: true`, `pi pi-pencil`, `permissions: …update`) ;
  3. **Dupliquer** (`pi pi-copy`, secondaire, `permissions: …create`) ;
  4. **Supprimer** (`pi pi-trash`, `severity: 'danger'`, `outlined: true`, `permissions: …delete`).
  En variante « mon/ma », pas d'action Liste.
- Navigation :
  - `navigationScope = '<module>.<entites>'`, **la même chaîne** que dans la page liste ;
  - `syncNavigation(id)` : `getState(scope, id)`. Si aucun contexte n'existe (lien direct, nouvel onglet), charger la liste, la trier **dans le même ordre que la page liste**, puis appeler `setContext(...)` ;
  - `navigation = computed<SubtopbarNavigation | null>` avec `position: state.label`, `hasPrevious` et `hasNext` désactivés pendant `loading()`, `previous` et `next` qui naviguent vers l'élément voisin ;
  - après une modification du libellé, mettre à jour l'élément dans le contexte (`refreshNavigationLabel`).
- Côté page liste : vérifier qu'elle appelle `setContext` au chargement avec ce même `scope`. Sinon, l'ajouter.

## Étape 3 — Gabarit

1. `<p-toast />`, et `<p-confirmdialog />` si une suppression est possible.
2. Sous-barre (étape 2).
3. **Chargement** : tant que l'entité est absente et que `loading()` est vrai, afficher un `p-card` de `p-skeleton` qui imite la mise en page (en-tête, grille de champs).
4. **Fiche** : `@else if (entity(); as entity)`.
   - Pendant un enregistrement : `p-progressbar mode="indeterminate"` avec `ariaLabel`.
   - En-tête : avatar (image ou initiales), titre `h2`/`h3`, sous-titre, `p-tag` de statut.
   - Sections en `p-card`, champs en grille libellé/valeur ; une valeur vide s'affiche `—`.
   - Sous-listes : `p-table` conforme au skill `page-liste` (colonnes `ColumnDef`, état vide, actions de ligne protégées par permission). Une sous-liste courte en lecture seule peut se limiter à un tableau simple avec état vide.
5. Dialogues de modification : formulaire réactif, labels liés (`for`/`id`), messages d'erreur sous les champs, boutons Annuler et Enregistrer (`[loading]="saving()"`).

## Étape 4 — Modification, duplication et suppression

- `openEdit…()` : `form.reset(valeurs actuelles)`, puis ouverture du dialogue.
- `submit…()` : `markAllAsTouched` si invalide, `trim()` des textes, vides convertis en `null`, `saving` pendant l'appel. En cas de succès : mettre à jour `entity` avec la réponse (ou recharger), fermer le dialogue, mettre à jour le libellé de navigation, afficher un toast.
- Suppression : `ConfirmationService` (message qui nomme l'élément, bouton danger). En cas de succès : toast, puis navigation vers la liste.
- **Dupliquer** : crée un nouvel enregistrement avec les mêmes informations ; seuls les identifiants diffèrent. Même règle que la section « Dupliquer » du skill `page-liste` :
  - copier tous les champs métier, y compris les références vers d'autres entités ; ne jamais copier `id` / UID, les identifiants attribués par le serveur (matricule, numéro généré…), les dates et auteurs de création ou de modification, les champs calculés ; construire la copie avec la même fonction `to<Entite>Payload(entity)` que la création ;
  - sous-listes et pièces jointes : non copiées, sauf choix contraire au cadrage ; si elles le sont, les créer après l'enregistrement principal, avec un bilan des échecs ;
  - mode direct (aucun champ unique) : confirmation neutre « Dupliquer <nom> ? Un nouvel enregistrement sera créé avec les mêmes informations. », puis `create` ;
  - mode dialogue (champs uniques) : dialogue de création prérempli, titre « Dupliquer <nom> » ; l'enregistrement appelle `create`, jamais `update` ;
  - après succès : toast « <nom> dupliqué. », invalidation des caches, puis **navigation vers la fiche de la copie** (pour que l'utilisateur modifie la copie, pas l'original) et mise à jour du contexte de navigation (la copie n'est pas encore dans la liste : `getState` renvoie `null`, la navigation se reconstruit par `syncNavigation`) ;
  - 409 : « Un enregistrement porte déjà ce <champ>. » et, en mode direct, proposer d'ouvrir le dialogue prérempli.
- Toujours invalider les caches concernés après une écriture (services de catalogue `invalidate…()`), sinon les listes déroulantes d'autres écrans restent périmées.
- Erreurs : `readableApiText(error.error?.detail)` en priorité, sinon un message dédié au 409 (doublon ou élément utilisé), sinon un message générique.

## Étape 5 — Tests (`*.spec.ts`)

Couvrir au minimum :
- Chargement de l'entité depuis l'`id` de l'URL ; redirection vers `/notfound` sans `id` ou en cas de 404.
- Changement d'`id` dans l'URL (Précédent/Suivant) : la nouvelle entité est rechargée.
- Navigation : position et boutons corrects ; contexte reconstruit quand il est absent (lien direct) ; boutons désactivés aux extrémités.
- Actions absentes sans permission, présentes avec ; pas d'action Liste en variante « mon/ma ».
- Modification : formulaire prérempli, appel d'`update`, mise à jour de la fiche ; formulaire invalide non envoyé.
- Suppression seulement après confirmation, puis retour à la liste ; message de conflit du serveur affiché.
- Sous-listes : état vide et actions protégées par permission.
- Dupliquer : action absente sans permission de création ; `create` reçoit les mêmes champs que l'original sans `id` ni champs générés ; sous-listes non copiées (sauf choix contraire) ; navigation vers la fiche de la copie après succès ; l'original n'est jamais modifié ; message clair sur un 409.

Lancer `npm test` et `npm run lint` avant de conclure. Viser la couverture fixée dans `AGENTS.md`.

## Mode audit (page existante)

Si on demande de vérifier ou de mettre à niveau une fiche existante, **ne rien modifier d'abord**. Produire un tableau avec une ligne par point de la checklist (✅ présent / ❌ absent / ➖ volontairement omis), puis demander quels manques corriger.

## Checklist finale

- [ ] Route `:id` protégée en lecture ; variante « mon/ma » si demandée
- [ ] Chargement par `paramMap`, redirection `/notfound`
- [ ] Squelette pendant le chargement, barre de progression pendant l'enregistrement
- [ ] Sous-barre : titre lisible, actions Liste / Modifier / Dupliquer / Supprimer protégées par permission
- [ ] Dupliquer : sans UID ni champs générés, champs uniques traités selon le cadrage, ouverture de la fiche de la copie
- [ ] Précédent/Suivant avec position, même `scope` que la liste, contexte reconstruit si absent
- [ ] Sections lisibles, valeurs vides en `—`, statut en `p-tag`
- [ ] Sous-listes conformes à `page-liste`, avec état vide
- [ ] Modification en dialogue (ou mode retenu), suppression confirmée puis retour à la liste
- [ ] Caches invalidés après écriture ; toasts ; gestion du 409
- [ ] Accessibilité : `aria-label` des boutons icônes, labels de formulaire, titres hiérarchisés
- [ ] Tests ci-dessus, `npm test` et `npm run lint` au vert

Terminer par un récapitulatif : ce qui a été fait, ce qui a été omis et pourquoi, ce qui reste à vérifier.