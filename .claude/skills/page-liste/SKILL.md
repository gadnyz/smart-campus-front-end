---
name: page-liste
description: Crée, complète ou audite une page Angular qui affiche une liste sous forme de tableau (p-table PrimeNG) dans Smart Campus, selon le contrat commun des pages liste — colonnes obligatoires et optionnelles, choix des colonnes, recherche et filtres avancés, impression, export Excel, import Excel, actualisation, création/modification/suppression avec permissions. Utiliser dès qu'on crée une page liste, qu'on ajoute un tableau, qu'on ajoute import/export/impression/filtre à une liste existante, ou qu'on demande si une liste respecte le standard.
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
4. **CRUD.** Création, modification, suppression : lesquelles sont permises ? Se font-elles dans un dialogue sur la page, ou dans une page de détail ? Quelles permissions pour chacune ? Si les codes de permission n'existent pas dans le `permission.model.ts` du module, demander plutôt qu'inventer.
5. **Colonnes à rendu spécial** (lien, badge de statut, avatar…) : à confirmer si ambigu.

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

## Étape 4 — Gabarit

1. `<p-toast />`, puis `<p-confirmdialog />` si la suppression est permise.
2. `<app-content-subtopbar kicker="…" title="…" [actions]="actions()" />`, avec l'action « Nouveau … » protégée par permission.
3. `<p-table styleClass="stack-table">` avec : `[value]="filtered()"`, `[loading]`, pagination (10 / 20 / 50), `dataKey="id"`, `[rowHover]`, `currentPageReportTemplate` en français, `[tableStyle]="{ 'min-width': … }"`.
4. Le **caption** contient le titre de la liste, puis :
   - `<app-table-toolbar title storageKey="<module>.<entite>" [columns] [rows]="filtered()" [query]="query()" [refreshing]="loading()" [importConfig]="importConfig()" [(visibleKeys)] (refresh)="load()" />`
   - `<app-data-filter [columns] [rows]="items()" [(query)] searchPlaceholder="…" />`
5. En-tête et corps générés par `@for (column of shownList())`. Cellule : `cellText(column, row) || '—'`, avec `[attr.data-label]="column.label"` pour l'affichage mobile. Rendus spéciaux en `@if (column.key === '…')`.
6. Dernière colonne d'actions de ligne (`row-actions-cell`, en-tête `sr-only`) : boutons icônes avec `aria-label` explicite (« Modifier <nom> »), chacun conditionné par sa permission.
7. `emptymessage` avec `colspan = shownList().length + 1`.

## Étape 5 — Import (si retenu)

`importConfig = computed<ImportConfig<T> | null>`. Il vaut `null` sans permission de création. Sinon : `title`, `templateName`, `columns`, et `save` qui convertit l'enregistrement et appelle `create` via `firstValueFrom`. Les champs absents reçoivent la même valeur par défaut que le formulaire.

## Étape 6 — Création, modification, suppression

- Formulaire réactif `fb.nonNullable.group`, validateurs alignés sur les `import.required`.
- Un seul dialogue création/modification (`dialogTitle` calculé selon `editingId`). `form.reset(...)` à l'ouverture.
- Soumission : `markAllAsTouched` si invalide, `trim()` des textes, chaînes vides converties en `null`, `saving` pendant l'appel, puis rechargement et toast de succès.
- Suppression : `ConfirmationService` (header, message nommant l'élément, bouton danger), puis rechargement et toast.
- Erreurs : `readableApiText(error.error?.detail)` en priorité, sinon un message dédié au 409 (doublon ou élément utilisé), sinon un message générique.
- Messages d'erreur de champ sous chaque input, labels liés (`for`/`id`).

## Étape 7 — Tests (`*.spec.ts`)

Couvrir au minimum :
- Liste chargée et triée ; liste vidée si le chargement échoue.
- Le filtre ne déclenche pas de nouvel appel HTTP (filtrage local), ou envoie le bon paramètre (`apiKey`).
- Retour en page 1 quand les filtres changent.
- L'impression ne contient que les colonnes affichées.
- Actions absentes sans permission, présentes avec.
- Création puis rechargement ; une modification met à jour au lieu de créer ; un formulaire invalide n'est pas envoyé.
- Suppression seulement après confirmation ; message de conflit du serveur affiché ; message par défaut sur un 409 sans détail.
- Si l'import est retenu : `importConfig()` vaut `null` sans permission, et `save` appelle `create` avec les bonnes valeurs.

Lancer `npm test` et `npm run lint` avant de conclure.

## Mode audit (page existante)

Si on demande de vérifier ou de mettre à niveau une liste existante, **ne rien modifier d'abord**. Produire un tableau avec une ligne par point de la checklist ci-dessous (✅ présent / ❌ absent / ➖ volontairement omis), puis demander quels manques corriger.

## Checklist finale

- [ ] Colonnes déclarées une seule fois (`ColumnDef`), colonne principale `hideable: false`, optionnelles `visible: false`
- [ ] Choix des colonnes avec `storageKey` unique
- [ ] Recherche et filtres avancés (`app-data-filter`)
- [ ] Impression et export Excel sur les lignes filtrées
- [ ] Actualisation
- [ ] Import Excel (ou omission confirmée par l'utilisateur)
- [ ] Retour en page 1 au changement de filtre
- [ ] CRUD et actions protégés par permissions
- [ ] Toasts de succès et d'erreur, gestion du 409
- [ ] Accessibilité : `aria-label` des boutons icônes, `data-label`, labels de formulaire
- [ ] Tests ci-dessus, `npm test` et `npm run lint` au vert

Terminer par un récapitulatif : ce qui a été fait, ce qui a été omis et pourquoi, ce qui reste à vérifier.