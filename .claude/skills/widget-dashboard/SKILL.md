---
name: widget-dashboard
description: Crée, complète ou audite un widget du tableau de bord central de Smart Campus — déclaration dans dashboard.widgets.ts du module, ciblage par profil via les permissions, compteur (dashboard-stat-card) ou widget de contenu (dashboard-card), taille et ordre, chargement à la demande, états chargement/erreur/vide, lien vers l'écran complet, tests. Utiliser dès qu'on ajoute, modifie ou retire un widget ou une statistique du tableau de bord, qu'on veut un tableau de bord pour un profil, ou qu'on demande si les widgets respectent le standard.
---

# Widget de tableau de bord — contrat commun Smart Campus

Le tableau de bord central n'a aucun contenu propre : il affiche les widgets que chaque module déclare. Chaque profil (personnel, professeur, étudiant, candidat…) ne voit que les widgets que ses permissions autorisent. Brancher les briques existantes, ne jamais les réécrire.

| Brique | Rôle |
|---|---|
| `core/modules/app-feature.model.ts` (`DashboardWidget`, `DashboardWidgetSize`) | Contrat d'un widget : `key`, `title`, `module`, `component` ou `loadComponent`, `size`, `order`, permissions |
| `core/permissions/permission.model.ts` (`PermissionAwareItem`) | `permissions` + `mode`, `hiddenWhenPermissions` + `hiddenWhenMode` |
| `core/modules/app-feature.registry.ts` (`appDashboardWidgets`) | Collecte automatique des widgets de tous les modules |
| `features/<module>/dashboard/dashboard.widgets.ts` | Liste des widgets du module, référencée par `dashboardWidgets` dans `<module>.feature.ts` |
| `shared/ui/dashboard/dashboard-stat-card` (`DashboardStat`) | Carte compteur : libellé, valeur, icône, lien vers la liste ou la création |
| `shared/ui/dashboard/dashboard-card` | Cadre d'un widget de contenu, cliquable en option (`interactive`, `ariaLabel`, `activated`) |

Lire ces fichiers avant d'écrire du code : leurs commentaires font foi, et ils prévalent sur ce skill s'ils ont évolué. Respecter aussi `conventions_architecturales.md`.

## Étape 0 — Cadrage : demander avant de coder

Relever ce que la demande fournit. Lire le `permission.model.ts` du module, l'endpoint qui fournit les données, et les widgets déjà déclarés (ordres, tailles). Puis **demander ce qui manque ou reste douteux** avec l'outil AskUserQuestion : au plus 4 questions en un seul appel, option par défaut en premier avec la mention « (Recommandé) ».

Points à vérifier :

1. **Public.** Quel profil doit voir ce widget, et lequel ne doit **pas** le voir ? C'est la question la plus importante. Une même permission est souvent partagée par plusieurs profils (par exemple, le secrétariat a aussi un droit `:own`). Il faut donc souvent un `hiddenWhenPermissions` pour isoler le bon profil.
2. **Type.**
   - **Compteur** (un chiffre clé et un lien vers la liste) : par défaut pour le personnel.
   - **Contenu** (liste courte, progression, prochain événement…) : par défaut pour un profil personnel (étudiant, candidat).
3. **Données.** Quel endpoint ? Existe-t-il un total paginé (`total_elements`), pour éviter de tout charger ? Si aucune API ne fournit la donnée, le signaler et demander. Ne pas inventer d'endpoint.
4. **Lien.** Vers quel écran mène le widget (liste, création, page personnelle) ? Par défaut : la liste correspondante, si l'utilisateur y a accès.
5. **Place.** Taille (`sm` compteur, `md` contenu, `full` frise ou graphique large) et ordre. Par défaut : à la suite des widgets du même profil.

Règles :
- Ce qui est explicite dans la demande ne se redemande pas.
- Ce que l'utilisateur dit d'ignorer est **noté dans le récapitulatif final** comme volontairement omis.
- Si l'utilisateur dit « fais au mieux », appliquer les choix par défaut ci-dessus et les lister.

## Étape 1 — Déclaration

Dans `features/<module>/dashboard/dashboard.widgets.ts` :

```ts
{
    key: '<module>-<sujet>',          // unique dans toute l'application
    title: '…',                       // en français, tourné vers l'utilisateur (« Mon inscription », « Candidatures »)
    module: '<module>',
    component: …  /  loadComponent: () => import('./components/<nom>-widget').then((m) => m.<Nom>Widget),
    permissions: [...],
    mode: 'any' | 'all',
    hiddenWhenPermissions: [...],     // si besoin d'exclure un profil
    hiddenWhenMode: 'any' | 'all',
    size: 'sm' | 'md' | 'lg' | 'xl' | 'full',
    order: …
}
```

- **`loadComponent` par défaut.** Le code n'est chargé que pour qui voit le widget. Utiliser `component` seulement pour un petit compteur affiché à presque tout le personnel.
- **Ciblage d'un profil.** Quand plusieurs widgets visent le même profil, factoriser les permissions dans une constante commentée en tête de fichier (`STUDENT_ONLY`, `CANDIDATE_ONLY`) qui explique pourquoi cette combinaison désigne ce profil.
- **Ordre.** Les widgets personnels d'un profil occupent les premiers rangs (1, 2, 3…) ; les compteurs du personnel viennent ensuite (10 et plus). Vérifier qu'aucun autre widget visible par le même profil n'a le même `order`.
- Vérifier que `<module>.feature.ts` référence bien la liste dans `dashboardWidgets`.
- Un composant de widget qui n'est déclaré nulle part est du code mort : le déclarer, ou le supprimer avec l'accord de l'utilisateur.

## Étape 2 — Composant

Fichier `features/<module>/dashboard/components/<nom>-widget.ts`, classe `<Nom>Widget`, sélecteur `app-<nom>-widget`. Il doit être standalone et `ChangeDetectionStrategy.OnPush`, avec `inject()` et des signals.

### Compteur
- Gabarit : `<app-dashboard-stat-card [stat]="stat()" />`.
- `stat = computed<DashboardStat>` : `label`, `value`, `loading`, `icon`, `iconContainerClass`/`iconClass` (une couleur Tailwind par module, mode sombre compris), `listRoute` et/ou `createRoute`.
- Données : ne demander **que le total** (`list({ page: 0, size: 1 })` puis `total_elements`). Ne jamais charger toute la collection pour la compter.
- En cas d'erreur : valeur `'-'` et `loading` à faux. Pas de toast : un widget en échec ne doit pas gêner le reste du tableau de bord.

### Contenu
- Gabarit dans `<app-dashboard-card>` :
  1. en-tête `.widget-header` (titre `.widget-title` + précision `small`, par exemple la date) ;
  2. états **exclusifs** : chargement (« Chargement… »), erreur (message en clair : « Impossible de charger … »), vide (message utile : « Pas de cours aujourd'hui. », « … n'est pas encore publié. »), contenu ;
  3. lien `.widget-link` en bas vers l'écran complet (« Voir … » + `pi pi-arrow-right`).
- Si toute la carte est cliquable : `[interactive]="true"`, un `ariaLabel` explicite, et `(activated)` pour naviguer.
- Données : réutiliser le store ou le service de l'écran complet (cache partagé), avec `takeUntilDestroyed`. Pas de logique métier dans le widget : calculs et formats dans `utils/` ou dans le store.
- Styles : une feuille partagée par les widgets d'un même profil, plutôt qu'une par widget.

## Étape 3 — Accessibilité et lisibilité

- Une seule information principale par widget, lisible en 3 secondes.
- Textes en français, adressés à l'utilisateur pour les widgets personnels (« Mon … », « votre … »).
- Contrastes suffisants en clair et en sombre ; une icône seule n'est jamais la seule source d'information.
- Une carte cliquable doit être utilisable au clavier (gérée par `app-dashboard-card` avec `interactive`).

## Étape 4 — Tests

Pour le composant (`<nom>-widget.spec.ts`) :
- États chargement, erreur, vide et contenu.
- Compteur : appel avec `size: 1`, valeur issue de `total_elements`, `'-'` en cas d'erreur.
- Lien ou navigation vers le bon écran.

Pour la déclaration (dans le spec existant du tableau de bord, ou `profile-access.spec.ts`) :
- Le widget est visible pour le profil ciblé et **masqué pour les autres profils**, notamment ceux qui partagent une partie des permissions.

Lancer `npm test` et `npm run lint` avant de conclure. Viser la couverture fixée dans `AGENTS.md`.

## Mode audit

Si on demande de vérifier les widgets (d'un module ou de tout le tableau de bord), **ne rien modifier d'abord**. Produire un tableau avec une ligne par widget et une colonne par point de la checklist (✅ / ❌ / ➖ volontairement omis). Ajouter la liste des composants de widget non déclarés, et des collisions d'`order` pour un même profil. Puis demander quels manques corriger.

## Checklist finale

- [ ] Déclaré dans `dashboard.widgets.ts`, `key` unique, `module` correct, liste référencée dans `<module>.feature.ts`
- [ ] Visible pour le bon profil, masqué pour les autres (`hiddenWhenPermissions` si nécessaire), raison commentée
- [ ] `loadComponent`, sauf petit compteur largement partagé
- [ ] `size` et `order` cohérents avec les autres widgets du profil
- [ ] Composant standalone, OnPush, nommé `<nom>-widget.ts` / `<Nom>Widget`
- [ ] Compteur : total seul (`size: 1`), `'-'` en cas d'erreur ; contenu : états chargement/erreur/vide distincts
- [ ] Lien vers l'écran complet
- [ ] Pas de toast, pas de logique métier dans le widget
- [ ] Tests du composant et de la visibilité par profil, `npm test` et `npm run lint` au vert

Terminer par un récapitulatif : ce qui a été fait, ce qui a été omis et pourquoi, ce qui reste à vérifier.