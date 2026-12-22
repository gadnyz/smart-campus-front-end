---
name: page-liste
description: Crée, complète ou audite une page Angular qui affiche une liste sous forme de tableau (p-table PrimeNG) dans Smart Campus, selon le contrat commun des pages liste — colonnes obligatoires et optionnelles, choix des colonnes, recherche et filtres avancés, clic sur la ligne vers la fiche, sélection multiple et actions groupées (suppression…), impression numérotée, export Excel, import Excel, actualisation, création/modification/duplication/suppression avec permissions. Utiliser dès qu'on crée une page liste, qu'on ajoute un tableau, qu'on ajoute import/export/impression/filtre/sélection/actions groupées/dupliquer à une liste existante, ou qu'on demande si une liste respecte le standard.
---

# Page liste — contrat commun Smart Campus

Toute page qui affiche une liste d'entités suit le même contrat. Les briques existent déjà dans `src/app/shared/` : ne jamais les réécrire, toujours les brancher.

| Brique | Rôle |
|---|---|
| `shared/data-table/column.model.ts` (`ColumnDef`, `cellText`, `defaultVisibleKeys`, `shownColumns`) | Description unique des colonnes, lue par l'affichage, la recherche, les filtres, l'export, l'impression et l'import |
| `shared/data-table/table-toolbar` (`app-table-toolbar`) | Choix des colonnes, impression, export Excel, actualisation, import |
| `shared/data-table/data-filter` (`app-data-filter`) | Recherche simple et filtres avancés |
| `shared/data-table/table-query.ts` (`TableQuery`, `EMPTY_QUERY`, `applyQuery`) | Application de la recherche, des filtres et du tri |
| `shared/data-table/list-state.ts` (`listState`) | Raccourci qui regroupe query, colonnes visibles et lignes filtrées |
| `shared/data-table/reset-page.ts` (`resetPageOnChange`) | Retour en page 1 quand les filtres changent |
| `shared/import` (`ImportConfig`, `import-dialog`) | Import Excel piloté par `ColumnDef.import` |
| `shared/ui/content-subtopbar` (`app-content-subtopbar`, `SubtopbarAction`) | Titre de page et action principale (« Nouveau … ») |
| `core/permissions/permission.service.ts` | Affichage conditionnel des actions |
| `shared/ui/styles/_row-actions.scss` (`@include rows.clickable-rows('.stack-table')`) | Curseur des lignes cliquables, colonne d'actions de ligne |
| `shared/navigation/detail-navigation.service.ts` (`DetailNavigationService`) | Ordre des lignes transmis à la fiche (Précédent/Suivant) |
| `shared/data-table/table-export.ts` (`toTableDocument`) | Document imprimé et exporté à partir des lignes filtrées, avec la colonne « N° » en tête (PDF et Excel) |
| `shared/data-table/bulk-actions/bulk-actions.ts` (`app-bulk-actions`, `BulkAction`, `allowedBulkActions`, `runBulk`, `bulkFailureReason`, `bulkNames`) | Barre des actions groupées, exécution par élément sans arrêt au premier échec, raison d'échec, noms cités dans la confirmation |

Exemple complet (clic sur la ligne, suppression groupée, import) : `features/identity/users/components/user-list`.

Lire ces fichiers avant d'écrire du code : leurs commentaires font foi, et ils prévalent sur ce skill s'ils ont évolué.
Respecter aussi `conventions_architecturales.md` (standalone, `inject()`, signals, OnPush).

## Étape 0 — Cadrage : demander avant de coder

Relever dans la demande ce qui est fourni, puis **demander ce qui manque ou reste douteux** avec l'outil AskUserQuestion. Poser au plus 4 questions en un seul appel, en mettant l'option par défaut en premier, avec la mention « (Recommandé) ». Ne pas demander ce que le code ou l'API permettent de déduire : lire d'abord le modèle, le service et le contrat d'API.

Points à vérifier :

1. **Colonnes.** Lesquelles sont obligatoires (toujours affichées), lesquelles sont visibles par défaut, lesquelles sont optionnelles (masquées, ajoutables) ? Quelle est la colonne principale (non masquable) ?
2. **Actions de la barre d'outils.** Chacune peut-elle être ignorée ?
   - Impression et export Excel : par défaut **oui**, toujours inclus.
   - Actualisation : par défaut **oui**.
   - Import Excel : **à demander** s'il n'est pas mentionné. Il faut une API de création et la liste des champs obligatoires à l'import.
3. **Filtrage.** Dans le navigateur, ou côté serveur pour certaines colonnes (`apiKey`) ? Vérifier les paramètres de requête de l'endpoint. En cas de doute (gros volumes, pagination serveur), demander.
4. **CRUD.** Création, modification, **duplication**, suppression : lesquelles sont permises ? (Dupliquer : par défaut **oui** dès que la création est permise ; voir étape 8 pour les questions propres aux champs uniques.) Se font-elles dans un dialogue sur la page, ou dans une page de détail ? Quelles permissions pour chacune ? Si les codes de permission n'existent pas dans le `permission.model.ts` du module, demander plutôt qu'inventer.
5. **Colonnes à rendu spécial** (lien, badge de statut, avatar…) : à confirmer si ambigu.
6. **Clic sur la ligne.** Une page de détail existe-t-elle (ou est-elle prévue) pour cette entité ? Si oui, par défaut **oui** : la ligne entière ouvre la fiche. Sinon, pas de clic sur la ligne, et la modification se fait par le bouton de ligne.
7. **Sélection multiple et actions groupées.** Quelles actions de groupe (suppression, duplication, changement de statut, export de la sélection, affectation…) ? Par défaut : **suppression groupée** si la suppression unitaire est permise, rien d'autre sans demande explicite. Chaque action groupée doit avoir une API utilisable (appel par élément ou endpoint groupé) : vérifier, et demander si rien n'existe.

Règles :
- Ce qui est explicite dans la demande ne se redemande pas.
- Une action que l'utilisateur dit d'ignorer est **notée dans le récapitulatif final** comme volontairement omise. Ne pas la laisser silencieusement de côté.
- Si l'utilisateur ne répond pas ou dit « fais au mieux », appliquer les choix par défaut ci-dessus et les lister.

## Étape 1 — Modèle et service

- Modèle typé dans `features/<module>/models/`. Pour chaque énumération : un tableau `*_OPTIONS` (libellés en français) et une fonction `*Label()`.
- Service `providedIn: 'root'` avec `getAll`, et `create`, `update`, `delete` selon le CRUD retenu. Pas de logique d'affichage dans le service.

## Étape 2 — Colonnes (`ColumnDef<T>[]`)

Déclarer **une seule constante exportée** `<ENTITE>_COLUMNS`, au-dessus du composant. Pour chaque colonne :

| Besoin | Propriété |
|---|---|
| Colonne principale, toujours affichée | `hideable: false` |
| Optionnelle, masquée par défaut | `visible: false` |
| Couverte par la recherche simple | `searchable: true` |
| Exclue des filtres avancés | `filterable: false` |
| Filtre ou tri côté serveur | `apiKey: '<param_api>'` |
| Énumération | `type: 'enum'` + `options` |
| Exclue de l'export ou du tri | `exportable: false`, `sortable: false` |
| Colonne large à l'export | `exportWidth: 2` |
| Importable | `import: { required?, example, parse? }` (`example` obligatoire : il remplit le modèle téléchargé) |

Choisir le bon `type` (`text`, `number`, `date`, `enum`, `boolean`) : il détermine les opérateurs de filtre et le format d'affichage.

## Étape 3 — État de la liste (composant)

- Signals : `items`, `loading`, `saving`, `dialogVisible`, `editingId`.
- `columns`, `visibleKeys = signal(defaultVisibleKeys(COLUMNS))`, `shownList = computed(shownColumns(...))`, `query = signal(EMPTY_QUERY)`, `filtered = computed(applyQuery(...))`. On peut aussi utiliser `listState()`.
- `table = viewChild(Table)`, et dans le constructeur `resetPageOnChange(this.query, this.table)`.
- `filtered()` est la source **unique** du tableau, de l'impression et de l'export.
- `load()` : trier les données (ordre stable), vider la liste et afficher un toast en cas d'erreur (`apiErrorMessage`).
- Si une fiche existe : `navigationScope = '<module>.<entites>'` et, à chaque chargement, `detailNavigation.setContext({ scope, listRoute, items: filtered().map(...) , … })` dans **l'ordre affiché**, pour que la fiche propose Précédent/Suivant.
- Sélection : `selected = signal<T[]>([])`, vidé quand la recherche ou les filtres changent et après chaque rechargement (une ligne sélectionnée ne doit jamais être cachée par un filtre).
- Lignes imprimées et exportées : `printedRows = computed(() => { const ids = new Set(selected().map((r) => r.id)); return ids.size ? filtered().filter((r) => ids.has(r.id)) : filtered(); })`. On filtre `filtered()` plutôt que de prendre `selected()` tel quel, pour garder **l'ordre affiché** (la sélection est dans l'ordre des clics).

## Étape 4 — Gabarit

1. `<p-toast />`, puis `<p-confirmdialog />` si la suppression est permise.
2. `<app-content-subtopbar kicker="…" title="…" [actions]="actions()" />`, avec l'action « Nouveau … » protégée par permission.
3. `<p-table styleClass="stack-table">` avec : `[value]="filtered()"`, `[loading]`, pagination (10 / 20 / 50), `dataKey="id"`, `[rowHover]`, `currentPageReportTemplate` en français, `[tableStyle]="{ 'min-width': … }"`.
4. **Pas de titre au-dessus du tableau** : aucun « Liste des UE », « Liste des étudiants »… Le nom de l'écran est déjà dans la sous-barre (`app-content-subtopbar`) ; le tableau vient directement. Le **caption** contient seulement les outils, alignés à droite :
   - `<app-table-toolbar title="Liste des <entités>" storageKey=` — l'entrée `title` reste renseignée : elle n'est pas affichée à l'écran, elle sert au titre du document imprimé, au nom du fichier exporté et à l'`aria-label` de la barre d'outils ;"<module>.<entite>" [columns] [rows]="printedRows()" [query]="query()" [refreshing]="loading()" [importConfig]="importConfig()" [(visibleKeys)] (refresh)="load()" />`
   - `<app-data-filter [columns] [rows]="items()" [(query)] searchPlaceholder="…" />`
5. En-tête et corps générés par `@for (column of shownList())`. Cellule : `cellText(column, row) || '—'`, avec `[attr.data-label]="column.label"` pour l'affichage mobile. Rendus spéciaux en `@if (column.key === '…')`.
6. Dernière colonne d'actions de ligne (`row-actions-cell`, en-tête `sr-only`) : boutons icônes avec `aria-label` explicite (« Modifier <nom> »), chacun conditionné par sa permission.
7. **Clic sur la ligne** (si une fiche existe) :
   - `<tr class="clickable-row" (click)="openDetail(row)">` et, dans le `.scss` de la page, `@include rows.clickable-rows('.stack-table');` ;
   - `openDetail(row)` navigue vers `['/<module>/<entites>', row.id]` ;
   - un bouton de ligne `pi pi-arrow-right` avec `aria-label="Ouvrir <nom>"` reste présent : c'est l'accès au clavier et aux lecteurs d'écran, la ligne cliquable seule ne suffit pas ;
   - **tout** autre élément interactif de la ligne (boutons, liens, case à cocher) arrête la propagation : `(click)="…; $event.stopPropagation()"`, sinon il ouvre aussi la fiche.
8. **Case à cocher** (sélection pour l'impression et les actions groupées) : `[(selection)]="selected"` (via `selected()` / `selected.set`), `dataKey="id"`, `[selectionPageOnly]="true"` (la case d'en-tête ne coche que la page affichée : jamais de lignes invisibles), première colonne `<th style="width: 3rem"><p-tableHeaderCheckbox /></th>` et `<td (click)="$event.stopPropagation()"><p-tableCheckbox [value]="row" /></td>`. La colonne est présente **sur toute liste imprimable** (donc par défaut partout), puisque la sélection sert aussi à choisir les lignes à imprimer ; seules les actions groupées dépendent des permissions.
9. `emptymessage` avec `colspan = shownList().length + 1`, **+ 1** si la colonne de cases à cocher est affichée.

## Étape 5 — Sélection multiple et actions groupées

**Brique commune.** Vérifier si `shared/data-table/bulk-actions` (ou équivalent) existe. S'il n'existe pas, **le signaler et demander** s'il faut le créer d'abord dans `shared/` (recommandé), plutôt que d'écrire la barre dans la page. Contrat attendu de la brique :
- entrées `count` (nombre sélectionné) et `actions: BulkAction[]` (`label`, `icon`, `severity`, `permissions`, `command`) ; sortie `clear` ;
- affichée dans le caption, au-dessus de la recherche (à gauche de la barre d'outils), **seulement** quand `count > 0` : « 3 éléments sélectionnés », les boutons d'actions autorisées, puis « Désélectionner ». Si l'utilisateur n'a droit à aucune action groupée, la barre affiche seulement le nombre et « Désélectionner », sans autre mention ;
- zone `aria-live="polite"` pour annoncer le nombre sélectionné.

**Suppression groupée** (modèle pour toute action groupée) :
1. Confirmation qui donne le **nombre** et, jusqu'à 5 éléments, leurs noms : « Supprimer 3 salles : A101, A102, B201 ? ». Bouton danger.
2. Exécution : endpoint groupé s'il existe ; sinon un appel par élément avec `Promise.allSettled(selected.map((row) => firstValueFrom(service.delete(row.id))))`. Ne jamais s'arrêter au premier échec.
3. Bilan en un toast : « 3 supprimés » si tout réussit ; sinon « 2 supprimés, 1 échec » avec la raison du premier échec (`readableApiText` ou message du 409).
4. Rechargement, puis sélection vidée.
5. `saving` actif pendant l'opération : boutons désactivés, pas de double envoi.

Une action groupée irréversible demande toujours une confirmation ; une action réversible (changement de statut) peut s'en passer si l'utilisateur le confirme au cadrage.

## Étape 6 — Impression numérotée

Le document imprimé (et le PDF) commence par une colonne **« N° »** qui numérote les lignes imprimées de 1 à n, dans l'ordre affiché, pour faciliter la lecture et les renvois (« voir ligne 12 »).

- Cette numérotation appartient à `shared/data-table/table-export.ts` (`toTableDocument`) et au rendu PDF : elle vaut pour **toutes** les listes. Ne jamais ajouter une fausse colonne « N° » dans les `ColumnDef` d'une page.
- Vérifier si `toTableDocument` produit déjà cette colonne. Si ce n'est pas le cas, **le signaler et demander** s'il faut faire évoluer la brique partagée (une fois, avec ses tests) avant de continuer.
- Export Excel : la colonne « N° » reste la première colonne (numérique), comme à l'impression ; voir « Export Excel » ci-dessous pour le format du fichier.
- La numérotation suit les lignes filtrées et triées, pas les identifiants.

**Lignes sélectionnées.** Quand des lignes sont sélectionnées, l'impression ne porte **que sur elles** ; sans sélection, elle porte sur toutes les lignes filtrées.
- La page passe `printedRows()` (étape 3) à `app-table-toolbar` : la brique n'a pas à connaître la sélection.
- Numérotation de 1 à n **des lignes imprimées** (la 3ᵉ ligne sélectionnée porte le n° 3, pas son rang dans la liste complète).
- L'en-tête du document **imprimé (PDF)** l'indique : « Sélection : 3 éléments sur 42 », en plus des filtres actifs (pas dans le fichier Excel, qui n'a pas de ligne de titre). Si `toTableDocument` n'a pas de quoi l'afficher, l'ajouter dans la brique partagée (même règle que pour « N° »), avec l'accord de l'utilisateur.
- L'export Excel suit la même règle (mêmes lignes que l'impression), sauf demande contraire.
- Le bouton Imprimer de la barre d'outils le dit : infobulle « Imprimer la sélection (3) » quand une sélection existe.

**Export Excel.** Le fichier sert à retravailler les données (tri, filtres, formules, réimport) : c'est un tableau brut, pas un document mis en page.
- **Ligne 1 = les en-têtes des colonnes**, exactement les libellés affichés (`ColumnDef.label`, avec « N° » en premier). Les données commencent en ligne 2.
- **Aucune ligne de titre** : ni titre, ni sous-titre, ni filtres actifs, ni mention de la sélection, ni ligne vide avant l'en-tête. Ces informations restent réservées à l'impression (PDF) ; le contexte se lit dans le **nom du fichier**.
- **Sans style** : pas de gras, de couleur de police, de remplissage, de bordure, de police ou de taille particulière, ni de cellules fusionnées — y compris sur la ligne d'en-tête. Par défaut pas non plus de volet figé ni de filtre automatique ; les ajouter seulement si l'utilisateur le demande.
- Les valeurs gardent leur type : « N° » et les colonnes `number` en nombres, le reste en texte tel que `cellText` l'affiche.
- Mêmes colonnes (affichées et exportables) et mêmes lignes (`printedRows()`) que l'impression.
- Ce format appartient à la brique partagée `shared/export/library/exceljs/table-excel.ts` (`fillTableWorkbook`), jamais à une page. Vérifier qu'elle le respecte ; si elle écrit encore des lignes de titre ou des styles, **le signaler et demander** s'il faut la corriger (une fois, avec son test) avant de continuer.

## Étape 7 — Import (si retenu)

`importConfig = computed<ImportConfig<T> | null>`. Il vaut `null` sans permission de création. Sinon : `title`, `templateName`, `columns`, et `save` qui convertit l'enregistrement et appelle `create` via `firstValueFrom`. Les champs absents reçoivent la même valeur par défaut que le formulaire.

## Étape 8 — Création, modification, duplication, suppression

- Formulaire réactif `fb.nonNullable.group`, validateurs alignés sur les `import.required`.
- Une seule fonction `to<Entite>Payload(source)` construit le corps envoyé à `create` : elle sert au formulaire, à l'import et à la duplication, pour qu'ils restent alignés.
- Un seul dialogue création/modification (`dialogTitle` calculé selon `editingId`). `form.reset(...)` à l'ouverture.
- Soumission : `markAllAsTouched` si invalide, `trim()` des textes, chaînes vides converties en `null`, `saving` pendant l'appel, puis rechargement et toast de succès.
- Suppression : `ConfirmationService` (header, message nommant l'élément, bouton danger), puis rechargement et toast.
- Erreurs : `readableApiText(error.error?.detail)` en priorité, sinon un message dédié au 409 (doublon ou élément utilisé), sinon un message générique.
- Messages d'erreur de champ sous chaque input, labels liés (`for`/`id`).

### Dupliquer

Dupliquer crée un **nouvel enregistrement avec les mêmes informations** : seuls les identifiants diffèrent.

**Ce qui est copié et ce qui ne l'est pas.**
- Copié : tous les champs métier, y compris les références vers d'autres entités (`faculty_id`, niveaux, type…) : ce sont des informations, pas l'identité de l'enregistrement.
- Jamais copié : `id` / UID, et tout identifiant attribué par le serveur (matricule, numéro de dossier généré…), les dates et auteurs de création ou de modification, les champs calculés. La copie part de `to<Entite>Payload(entity)`, qui ne contient déjà que les champs acceptés par `create`.
- Données rattachées (sous-listes, pièces jointes, photos) : **non copiées par défaut** ; demander si elles doivent l'être.

**Champs uniques.** Avant de coder, repérer dans le modèle, l'API ou les messages 409 les champs qui doivent être uniques (code, nom, e-mail…).
- Aucun champ unique : duplication **directe** après confirmation.
- Au moins un champ unique : **demander** au cadrage comment le traiter :
  1. ouvrir le dialogue de création prérempli avec la copie, titre « Dupliquer <nom> », pour que l'utilisateur ajuste les champs uniques avant d'enregistrer (Recommandé) ;
  2. ajouter automatiquement un suffixe « (copie) » aux champs uniques textuels ;
  3. duplication directe malgré tout (le serveur refusera avec un 409).

**Déroulement.**
- Bouton de ligne `pi pi-copy`, `aria-label="Dupliquer <nom>"`, protégé par la permission de **création**, avec `$event.stopPropagation()` si la ligne est cliquable.
- Mode direct : confirmation neutre (pas de bouton danger) « Dupliquer <nom> ? Un nouvel enregistrement sera créé avec les mêmes informations. », puis `create`, rechargement et toast « <nom> dupliqué. ».
- Mode dialogue : `editingId` à `null` (c'est une création), `form.reset(copie)`, titre « Dupliquer <nom> ». L'enregistrement suit le chemin normal de création.
- Si une fiche existe, proposer après succès d'ouvrir la copie (lien dans le toast, ou navigation directe si l'utilisateur l'a demandé), pour qu'il modifie la copie et non l'original.
- 409 : « Un enregistrement porte déjà ce <champ>. » et, en mode direct, proposer d'ouvrir le dialogue prérempli.
- Duplication groupée (si retenue au cadrage) : même règle que la suppression groupée (`Promise.allSettled`, bilan « 3 dupliqués, 1 échec »), mais seulement s'il n'y a pas de champ unique ou si le suffixe automatique a été retenu.

## Étape 9 — Tests (`*.spec.ts`)

Couvrir au minimum :
- Liste chargée et triée ; liste vidée si le chargement échoue.
- Le filtre ne déclenche pas de nouvel appel HTTP (filtrage local), ou envoie le bon paramètre (`apiKey`).
- Retour en page 1 quand les filtres changent.
- L'impression ne contient que les colonnes affichées.
- Actions absentes sans permission, présentes avec.
- Création puis rechargement ; une modification met à jour au lieu de créer ; un formulaire invalide n'est pas envoyé.
- Suppression seulement après confirmation ; message de conflit du serveur affiché ; message par défaut sur un 409 sans détail.
- Si l'import est retenu : `importConfig()` vaut `null` sans permission, et `save` appelle `create` avec les bonnes valeurs.
- Si une fiche existe : le clic sur la ligne et le bouton « Ouvrir » naviguent vers la fiche ; un clic sur un autre bouton de la ligne (ou sur la case à cocher) **n'ouvre pas** la fiche ; le contexte de navigation suit l'ordre affiché.
- Sélection : colonne de cases présente même sans permission d'action groupée ; boutons d'actions groupées absents sans permission ; barre visible seulement avec une sélection ; sélection vidée au changement de filtre ; suppression groupée seulement après confirmation ; bilan correct quand une partie des suppressions échoue.
- L'impression commence par la colonne « N° », numérotée de 1 à n dans l'ordre affiché (test de la brique partagée, pas de chaque page).
- Export Excel (test de la brique partagée) : la ligne 1 contient exactement les libellés des colonnes, les données commencent en ligne 2, aucune ligne de titre, de filtres ou de sélection, aucune cellule de l'en-tête n'a de police, de remplissage ou de bordure.
- Dupliquer : bouton absent sans permission de création ; le corps envoyé à `create` contient les mêmes champs que l'original **sans** `id` ni champs générés par le serveur ; données rattachées non copiées (sauf choix contraire) ; en mode dialogue, formulaire prérempli et appel de `create` (jamais d'`update`) ; message clair sur un 409.
- Avec une sélection, l'impression et l'export ne contiennent que les lignes sélectionnées, dans l'ordre affiché (pas l'ordre des clics) ; sans sélection, toutes les lignes filtrées.

Lancer `npm test` et `npm run lint` avant de conclure.

## Mode audit (page existante)

Si on demande de vérifier ou de mettre à niveau une liste existante, **ne rien modifier d'abord**. Produire un tableau avec une ligne par point de la checklist ci-dessous (✅ présent / ❌ absent / ➖ volontairement omis), puis demander quels manques corriger.

## Checklist finale

- [ ] Colonnes déclarées une seule fois (`ColumnDef`), colonne principale `hideable: false`, optionnelles `visible: false`
- [ ] Pas de titre « Liste des … » au-dessus du tableau (le nom est dans la sous-barre) ; `title` de la barre d'outils renseigné pour l'impression et l'export
- [ ] Choix des colonnes avec `storageKey` unique
- [ ] Recherche et filtres avancés (`app-data-filter`)
- [ ] Impression et export Excel sur les lignes filtrées (sans sélection)
- [ ] Impression numérotée (colonne « N° » fournie par la brique partagée)
- [ ] Export Excel brut : ligne 1 = en-têtes des colonnes, pas de ligne de titre, aucun style
- [ ] Impression et export limités aux lignes sélectionnées quand il y en a (`printedRows()`), mention « Sélection : n sur N » dans le document imprimé
- [ ] Clic sur la ligne vers la fiche (si elle existe), bouton « Ouvrir » accessible, propagation arrêtée sur les autres éléments, contexte de navigation transmis
- [ ] Sélection multiple et actions groupées (au minimum suppression si permise), confirmation, bilan des échecs, sélection vidée au filtrage
- [ ] Actualisation
- [ ] Import Excel (ou omission confirmée par l'utilisateur)
- [ ] Retour en page 1 au changement de filtre
- [ ] CRUD et actions protégés par permissions
- [ ] Dupliquer : protégé par la permission de création, sans UID ni champs générés, champs uniques traités selon le choix du cadrage
- [ ] Toasts de succès et d'erreur, gestion du 409
- [ ] Accessibilité : `aria-label` des boutons icônes, `data-label`, labels de formulaire
- [ ] Tests ci-dessus, `npm test` et `npm run lint` au vert

Terminer par un récapitulatif : ce qui a été fait, ce qui a été omis et pourquoi, ce qui reste à vérifier.