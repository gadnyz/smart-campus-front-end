import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { Table, TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@/app/core/auth/services/auth.service';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { IdentityPermission } from '@/app/features/identity/permissions/permission.model';
import { BulkAction, BulkActions, allowedBulkActions, bulkFailureReason, bulkNames, runBulk } from '@/app/shared/data-table/bulk-actions/bulk-actions';
import { ColumnDef, ImportParse } from '@/app/shared/data-table/column.model';
import { DataFilter } from '@/app/shared/data-table/data-filter/data-filter';
import { listState } from '@/app/shared/data-table/list-state';
import { resetPageOnChange } from '@/app/shared/data-table/reset-page';
import { TableToolbar } from '@/app/shared/data-table/table-toolbar/table-toolbar';
import { apiErrorMessage } from '@/app/shared/http/api-error';
import { ImportConfig } from '@/app/shared/import/import.model';
import { DetailNavigationService } from '@/app/shared/navigation/detail-navigation.service';
import { profileCode, profileLabel } from '../../../models/profile-label';
import { User, toRegisterRequest } from '../../models/user.model';
import { UsersService } from '../../services/user.service';

const EMAIL_PATTERN = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const CONNECTION_FORMAT = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' });

/** « Sans profil », ou les libellés français des profils. */
export function formatProfiles(user: Pick<User, 'profiles'>): string {
    return user.profiles?.length ? user.profiles.map(profileLabel).join(', ') : 'Sans profil';
}

/** Règle de l'API : une lettre d'abord, puis lettres, chiffres, « . », « _ » ou « - » ; 3 à 30 caractères. */
const USERNAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9._-]{2,29}$/;
const parseUsername: ImportParse = (text) =>
    USERNAME_PATTERN.test(text)
        ? { value: text }
        : { error: `Nom d'utilisateur : 3 à 30 caractères, commençant par une lettre, sans espace (« ${text} »).` };

const parseEmail: ImportParse = (text) => (EMAIL_PATTERN.test(text) ? { value: text.toLowerCase() } : { error: `E-mail invalide : « ${text} ».` });

/** Profils séparés par des virgules, en code (`PROFESSOR`) ou en libellé (« Professeur »). */
export const parseProfiles: ImportParse = (text) => {
    const parts = text.split(/[,;]/).map((part) => part.trim()).filter(Boolean);
    const codes = parts.map(profileCode);
    const unknown = parts.filter((_, index) => !codes[index]);
    if (unknown.length) {
        return { error: `Profil inconnu : ${unknown.map((part) => `« ${part} »`).join(', ')}.` };
    }
    return codes.length ? { value: [...new Set(codes)] } : { error: 'Au moins un profil est requis.' };
};

/** Les colonnes des utilisateurs, déclarées une fois : affichage, recherche, filtres, export et import. */
export const USER_COLUMNS: ColumnDef<User>[] = [
    {
        key: 'username',
        label: "Nom d'utilisateur",
        type: 'text',
        value: (row) => row.username,
        searchable: true,
        hideable: false,
        exportWidth: 2,
        import: { required: true, example: 'jean.mukendi', parse: parseUsername }
    },
    {
        key: 'email',
        label: 'E-mail',
        type: 'text',
        value: (row) => row.email,
        searchable: true,
        exportWidth: 2,
        import: { required: true, example: 'jean.mukendi@unhorizon.org', parse: parseEmail }
    },
    {
        key: 'profiles',
        label: 'Profils',
        type: 'text',
        value: (row) => formatProfiles(row),
        searchable: true,
        exportWidth: 2,
        import: { required: true, example: 'Professeur', parse: parseProfiles }
    },
    {
        key: 'last_connected_at',
        label: 'Dernière connexion',
        type: 'date',
        value: (row) => row.last_connected_at,
        format: (row) => (row.last_connected_at ? CONNECTION_FORMAT.format(new Date(row.last_connected_at)) : 'Jamais')
    },
    {
        key: 'enabled',
        label: 'Actif',
        type: 'boolean',
        value: (row) => row.enabled,
        format: (row) => (row.enabled ? 'Actif' : 'Désactivé'),
        visible: false
    }
];

/**
 * Liste des comptes. L'API n'offre ni recherche ni filtre : tout est chargé, puis filtré dans
 * le navigateur. Un clic sur la ligne ouvre la fiche, où se font la modification et la
 * suppression d'un compte ; la création se fait depuis sa page (« Nouveau ») ou par import Excel.
 * Les comptes cochés sont seuls imprimés et exportés, et peuvent être supprimés ensemble (sauf
 * le sien, toujours écarté de la suppression).
 */
@Component({
    selector: 'app-user-list',
    standalone: true,
    imports: [TableModule, ButtonModule, ConfirmDialogModule, TagModule, ToastModule, BulkActions, DataFilter, TableToolbar],
    templateUrl: './user-list.html',
    styleUrl: './user-list.scss',
    providers: [MessageService, ConfirmationService],
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class UserList implements OnInit {
    private readonly usersService = inject(UsersService);
    private readonly messageService = inject(MessageService);
    private readonly permissionService = inject(PermissionService);
    private readonly detailNavigation = inject(DetailNavigationService);
    private readonly confirmationService = inject(ConfirmationService);
    private readonly router = inject(Router);
    private readonly auth = inject(AuthService);

    private readonly navigationScope = 'identity.users';

    readonly users = signal<User[]>([]);
    readonly loading = signal(false);
    /** Recherche, filtres et colonnes affichées ; `list.rows()` est aussi ce qu'on imprime et exporte. */
    readonly list = listState(USER_COLUMNS, this.users);
    private readonly table = viewChild(Table);

    /** Comptes cochés ; vidé quand la recherche ou les filtres changent, et après chaque rechargement. */
    readonly selected = signal<User[]>([]);
    readonly deleting = signal(false);

    readonly bulkActions = computed<BulkAction[]>(() =>
        allowedBulkActions(this.permissionService, [
            {
                label: 'Supprimer',
                icon: 'pi pi-trash',
                severity: 'danger',
                permissions: [IdentityPermission.UserDeleteAll],
                command: () => this.confirmDeleteSelected()
            }
        ])
    );
    /** Lignes imprimées et exportées : les cochées s'il y en a, dans l'ordre affiché (pas celui des clics). */
    readonly printedRows = computed(() => {
        const ids = new Set(this.selected().map((user) => user.id));
        return ids.size ? this.list.rows().filter((user) => ids.has(user.id)) : this.list.rows();
    });
    readonly printSelection = computed(() => (this.selected().length ? { count: this.printedRows().length, total: this.list.rows().length } : null));

    readonly canCreate = computed(() => this.permissionService.hasAnyPermission([IdentityPermission.UserCreateAll]));

    /** Import Excel des comptes, pour qui peut en créer : un compte par ligne (l'API envoie l'e-mail d'activation). */
    readonly importConfig = computed<ImportConfig<User> | null>(() =>
        this.canCreate()
            ? {
                  title: 'Importer des utilisateurs',
                  templateName: 'utilisateurs',
                  columns: USER_COLUMNS,
                  save: async (record) => {
                      const ids = await this.profileIds();
                      const codes = record['profiles'] as string[];
                      const missing = codes.filter((code) => !ids.has(code));
                      if (missing.length) {
                          throw new Error(`Profil absent de la plateforme : ${missing.map(profileLabel).join(', ')}.`);
                      }
                      return firstValueFrom(
                          this.usersService.createUser(
                              toRegisterRequest({
                                  username: String(record['username']),
                                  email: String(record['email']),
                                  // L'API attend les identifiants des profils, comme le formulaire de création.
                                  profiles: codes.map((code) => ids.get(code)!),
                                  // Comme le formulaire : la faculté reste facultative, à compléter dans la fiche.
                                  faculty_id: null
                              })
                          )
                      );
                  }
              }
            : null
    );

    /** Code du profil → identifiant, chargé une fois pour tout l'import (rechargé si l'appel échoue). */
    private profileIdsRequest: Promise<Map<string, string>> | null = null;

    private profileIds(): Promise<Map<string, string>> {
        this.profileIdsRequest ??= firstValueFrom(this.usersService.getProfiles())
            .then((page) => new Map(page.content.map((profile) => [profile.name, profile.id])))
            .catch((error: unknown) => {
                this.profileIdsRequest = null;
                throw error;
            });
        return this.profileIdsRequest;
    }

    constructor() {
        resetPageOnChange(this.list.query, this.table);

        // Une ligne cochée ne doit jamais être cachée par un filtre.
        effect(() => {
            this.list.query();
            untracked(() => this.selected.set([]));
        });

        // La fiche propose Précédent/Suivant dans l'ordre affiché (recherche, filtres et tri compris).
        effect(() => {
            const rows = this.list.rows();
            untracked(() =>
                this.detailNavigation.setContext({
                    scope: this.navigationScope,
                    listRoute: ['/settings/identity/users'],
                    page: 0,
                    size: rows.length,
                    totalElements: rows.length,
                    totalPages: 1,
                    items: rows.map((user) => ({ id: user.id, label: user.username }))
                })
            );
        });
    }

    ngOnInit(): void {
        this.load();
    }

    load(): void {
        this.loading.set(true);

        this.usersService.getAllUsers().subscribe({
            next: (users) => {
                const sorted = [...users].sort((a, b) => a.username.localeCompare(b.username, 'fr'));
                this.users.set(sorted);
                this.selected.set([]);
                this.loading.set(false);
            },
            error: (error: HttpErrorResponse) => {
                this.users.set([]);
                this.selected.set([]);
                this.loading.set(false);
                this.messageService.add({
                    severity: 'error',
                    summary: 'Erreur',
                    detail: apiErrorMessage(error, 'Impossible de charger les utilisateurs.'),
                    life: 5000
                });
            }
        });
    }

    openDetail(user: User): void {
        void this.router.navigate(['/settings/identity/users', user.id]);
    }

    confirmDeleteSelected(): void {
        if (this.deleting()) {
            return;
        }
        // Son propre compte reste cochable (pour l'imprimer) mais n'est jamais supprimé d'ici.
        const myId = this.auth.currentUser()?.id;
        const users = this.selected().filter((user) => user.id !== myId);
        const includesMe = users.length < this.selected().length;
        if (!users.length) {
            this.messageService.add({ severity: 'info', summary: 'Suppression', detail: 'Votre propre compte ne peut pas être supprimé depuis la liste.', life: 5000 });
            return;
        }
        const count = users.length;
        this.confirmationService.confirm({
            header: count > 1 ? `Supprimer ${count} utilisateurs` : 'Supprimer un utilisateur',
            message:
                `Supprimer ${count > 1 ? `${count} utilisateurs` : "l'utilisateur"} : ${bulkNames(users.map((user) => user.username))} ? Les comptes supprimés ne pourront plus se connecter.` +
                (includesMe ? " Votre propre compte, coché, n'est pas supprimé." : ''),
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Supprimer',
            rejectLabel: 'Annuler',
            acceptButtonStyleClass: 'p-button-danger',
            rejectButtonStyleClass: 'p-button-text',
            accept: () => void this.deleteSelected(users)
        });
    }

    private async deleteSelected(users: User[]): Promise<void> {
        this.deleting.set(true);
        const outcome = await runBulk(users, (user) => firstValueFrom(this.usersService.deleteUser(user.id)));
        this.deleting.set(false);

        const done = outcome.succeeded.length;
        const deleted = `${done} supprimé${done > 1 ? 's' : ''}`;
        if (!outcome.failed.length) {
            this.messageService.add({ severity: 'success', summary: 'Suppression', detail: deleted, life: 4000 });
        } else {
            const failures = outcome.failed.length;
            const reason = bulkFailureReason(outcome.failed[0].error, 'Ce compte est encore utilisé.', "Impossible de supprimer l'utilisateur.");
            this.messageService.add({
                severity: done ? 'warn' : 'error',
                summary: 'Suppression',
                detail: `${deleted}, ${failures} échec${failures > 1 ? 's' : ''} (${outcome.failed[0].row.username} : ${reason})`,
                life: 8000
            });
        }
        this.load();
    }
}
