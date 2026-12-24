import { CommonModule } from '@angular/common';
import { apiErrorMessage } from '@/app/shared/http/api-error';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { ProgressBarModule } from 'primeng/progressbar';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import {
    DetailNavigationService,
    DetailNavigationState
} from '@/app/shared/navigation/detail-navigation.service';
import { ContentSubtopbar, SubtopbarAction, SubtopbarNavigation } from '@/app/shared/ui/content-subtopbar/content-subtopbar';
import { AuthService } from '@/app/core/auth/services/auth.service';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { AcademicCatalogService } from '@/app/features/academic/academic.public-api';
import { IdentityPermission } from '../../../permissions/permission.model';
import { PrivilegeResponse, RoleResponse } from '../../../models/identity-management.model';
import { IdentityManagementService } from '../../../services/identity-management.service';
import { UpdateUserRequest, User, UserProfileResponse } from '../../models/user.model';
import { ProfileLabelPipe, profileLabel } from '../../../models/profile-label';
import { UsersService } from '../../services/user.service';
import { ModuleAccess, buildModuleAccess, currentModuleRole, moduleAccessChange } from '../../utils/module-access';
import { firstValueFrom } from 'rxjs';
import { getUserInitial, resolveAvatarUrl } from '@/app/shared/utils/avatar-url';

type ProfileOption = {
    label: string;
    value: string;
};

@Component({
    selector: 'app-user-detail',
    standalone: true,
    imports: [
        CommonModule,
        ProfileLabelPipe,
        FormsModule,
        ReactiveFormsModule,
        ButtonModule,
        ToastModule,
        ConfirmDialogModule,
        DialogModule,
        InputTextModule,
        SelectModule,
        ProgressBarModule,
        SkeletonModule,
        TagModule,
        ContentSubtopbar
    ],
    templateUrl: './user-detail.html',
    styleUrl: './user-detail.scss',
    providers: [ConfirmationService, MessageService],
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class UserDetail implements OnInit {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly usersService = inject(UsersService);
    private readonly identityService = inject(IdentityManagementService);
    private readonly detailNavigation = inject(DetailNavigationService);
    private readonly messageService = inject(MessageService);
    private readonly confirmationService = inject(ConfirmationService);
    private readonly permissionService = inject(PermissionService);
    private readonly fb = inject(FormBuilder);
    private readonly catalog = inject(AcademicCatalogService);
    private readonly auth = inject(AuthService);

    private readonly navigationScope = 'identity.users';

    readonly user = signal<User | null>(null);
    readonly allProfiles = signal<UserProfileResponse[]>([]);
    readonly allPrivileges = signal<PrivilegeResponse[]>([]);
    readonly allRoles = signal<RoleResponse[]>([]);
    readonly faculties = signal<{ label: string; value: string }[]>([]);
    readonly loading = signal(false);
    readonly saving = signal(false);
    readonly togglingStatus = signal(false);
    readonly assigningProfile = signal(false);
    readonly removingProfileName = signal<string | null>(null);
    readonly editing = signal(false);
    readonly validationErrors = signal<Record<string, string>>({});
    readonly selectedProfileId = signal<string | null>(null);
    /** Rôle choisi par module pendant la modification (`null` : aucun), appliqué à l'enregistrement. */
    readonly accessDraft = signal<Record<string, string | null>>({});
    readonly navigationState = signal<DetailNavigationState | null>(null);

    readonly canUpdate = computed(() =>
        this.permissionService.hasAnyPermission([IdentityPermission.UserUpdateAll])
    );

    readonly canDelete = computed(() =>
        this.permissionService.hasAnyPermission([IdentityPermission.UserDeleteAll])
    );

    /** Sa propre fiche : ni Supprimer ni Désactiver, pour ne pas se couper l'accès par erreur. */
    readonly isSelf = computed(() => !!this.user() && this.user()!.id === this.auth.currentUser()?.id);

    /** Un enregistrement est en cours (fiche, droits, statut, profils) : barre de progression. */
    readonly busy = computed(() => this.saving() || this.togglingStatus() || this.assigningProfile() || !!this.removingProfileName());

    readonly title = computed(() => this.user()?.username ?? 'Utilisateur');

    /** Voir les droits par module exige de lire le catalogue des rôles. */
    readonly canSeeAccess = computed(() => this.permissionService.hasAnyPermission([IdentityPermission.RoleReadAll]));

    /** Les modifier exige aussi de lire les privilèges (pour leurs identifiants) et de modifier l'utilisateur. */
    readonly canManageAccess = computed(() =>
        this.permissionService.hasAllPermissions([IdentityPermission.UserUpdateAll, IdentityPermission.RoleReadAll, IdentityPermission.PrivilegeReadAll])
    );

    /** Les modules et leurs rôles, du plus restreint au plus large. */
    readonly modules = computed<ModuleAccess[]>(() => buildModuleAccess(this.allRoles()));

    /** Photo de l'utilisateur ; à défaut, l'initiale de son nom sur fond de couleur. */
    readonly avatarUrl = computed(() => resolveAvatarUrl(this.user()?.avatar_url));
    /** Photo affichée en grand dans une fenêtre, au clic sur l'avatar. */
    readonly photoVisible = signal(false);
    readonly initial = computed(() => getUserInitial(this.user()?.username, this.user()?.email));

    readonly facultyName = computed(() => {
        const facultyId = this.user()?.faculty_id;
        if (!facultyId) {
            return null;
        }
        return this.faculties().find((faculty) => faculty.value === facultyId)?.label ?? null;
    });

    readonly profileNameToId = computed(() => {
        const map = new Map<string, string>();

        for (const profile of this.allProfiles()) {
            map.set(profile.name, profile.id);
        }

        return map;
    });

    readonly privilegeNameToId = computed(() => {
        const map = new Map<string, string>();

        for (const privilege of this.allPrivileges()) {
            map.set(privilege.name, privilege.id);
        }

        return map;
    });

    readonly assignableProfiles = computed<ProfileOption[]>(() => {
        const assigned = new Set(this.user()?.profiles ?? []);

        return this.allProfiles()
            .filter((profile) => !assigned.has(profile.name))
            .map((profile) => ({
                label: profileLabel(profile.name),
                value: profile.id
            }));
    });

    readonly canGoPrevious = computed(() => this.navigationState()?.hasPrevious ?? false);
    readonly canGoNext = computed(() => this.navigationState()?.hasNext ?? false);

    readonly form = this.fb.nonNullable.group({
        username: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(30), Validators.pattern(/^[a-zA-Z][a-zA-Z0-9._-]{2,29}$/)]],
        email: ['', [Validators.required, Validators.pattern(/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+.[a-zA-Z]{2,}$/)]],
        /** Facultatif. Toujours renvoyé : le backend remplace `faculty_id` à chaque modification. */
        faculty_id: [null as string | null]
    });

    /** Précédent et Suivant dans la sous-barre, avec la position dans la liste. */
    readonly navigation = computed<SubtopbarNavigation | null>(() => {
        const state = this.navigationState();
        if (!state) {
            return null;
        }
        return {
            position: state.label,
            hasPrevious: !(!this.canGoPrevious() || this.loading()),
            hasNext: !(!this.canGoNext() || this.loading()),
            previous: () => this.goToPreviousUser(),
            next: () => this.goToNextUser()
        };
    });

    /** Liste, Modifier (principale), Activer/Désactiver, Supprimer : chacune selon ses droits. */
    readonly actions = computed<SubtopbarAction[]>(() => {
        const user = this.user();
        const actions: SubtopbarAction[] = [
            {
                label: 'Liste',
                icon: 'pi pi-list',
                severity: 'secondary',
                permissions: [IdentityPermission.UserReadAll, IdentityPermission.UserUpdateAll],
                mode: 'any',
                command: () => this.goToList()
            }
        ];
        if (!user) {
            return actions;
        }
        if (this.canUpdate()) {
            actions.push(
                this.editing()
                    ? { label: 'Annuler', icon: 'pi pi-times', severity: 'secondary', outlined: true, primary: true, command: () => this.toggleEdit() }
                    : { label: 'Modifier', icon: 'pi pi-pencil', severity: 'info', primary: true, command: () => this.toggleEdit() }
            );
            if (!user.enabled) {
                actions.push({ label: 'Activer', icon: 'pi pi-check', severity: 'success', outlined: true, disabled: this.togglingStatus(), command: () => this.enableUser() });
            } else if (!this.isSelf()) {
                actions.push({ label: 'Désactiver', icon: 'pi pi-ban', severity: 'warn', outlined: true, disabled: this.togglingStatus(), command: () => this.disableUser() });
            }
        }
        if (this.canDelete() && !this.isSelf()) {
            actions.push({ label: 'Supprimer', icon: 'pi pi-trash', severity: 'danger', outlined: true, command: () => this.confirmDelete() });
        }
        return actions;
    });

    ngOnInit(): void {
        this.form.disable();
        this.loadProfiles();
        this.loadFaculties();
        if (this.canSeeAccess()) {
            this.loadRoles();
        }
        if (this.canManageAccess()) {
            this.loadPrivileges();
        }

        this.route.paramMap.subscribe((params) => {
            const userId = params.get('id');

            if (!userId) {
                void this.router.navigate(['/notfound']);
                return;
            }
            this.syncNavigation(userId);
            this.loadUser(userId);
        });
    }

    loadProfiles(): void {
        this.usersService.getProfiles({ page: 0, size: 200, sort: ['name,asc'] }).subscribe({
            next: (response) => this.allProfiles.set(response.content),
            error: () => this.allProfiles.set([])
        });
    }

    private loadFaculties(): void {
        this.catalog.getFaculties().subscribe({
            next: (faculties) => this.faculties.set(faculties.map((faculty) => ({ label: faculty.name, value: faculty.id }))),
            error: () => this.faculties.set([])
        });
    }

    private loadRoles(): void {
        this.identityService.getAllRoles().subscribe({
            next: (roles) => this.allRoles.set(roles),
            error: (error: HttpErrorResponse) => {
                this.allRoles.set([]);
                this.showError(apiErrorMessage(error, 'Impossible de charger les rôles.'));
            }
        });
    }

    private loadPrivileges(): void {
        this.identityService.getAllPrivileges().subscribe({
            next: (privileges) => this.allPrivileges.set(privileges),
            error: (error: HttpErrorResponse) => {
                this.allPrivileges.set([]);
                this.showError(apiErrorMessage(error, 'Impossible de charger les privilèges.'));
            }
        });
    }

    /** Le rôle de l'utilisateur dans le module, tel qu'il découle de ses droits. */
    currentRoleLabel(module: ModuleAccess): string {
        return currentModuleRole(module, this.user()?.authorities ?? [])?.label ?? 'Aucun';
    }

    roleOptions(module: ModuleAccess): { label: string; value: string | null }[] {
        return [{ label: 'Aucun', value: null }, ...module.roles.map((role) => ({ label: role.label, value: role.name }))];
    }

    setAccessDraft(moduleKey: string, roleName: string | null): void {
        this.accessDraft.update((draft) => ({ ...draft, [moduleKey]: roleName }));
    }

    private hasAccessChanges(): boolean {
        const authorities = this.user()?.authorities ?? [];
        const draft = this.accessDraft();
        return this.modules().some((module) => (draft[module.key] ?? null) !== (currentModuleRole(module, authorities)?.name ?? null));
    }

    private resetAccessDraft(): void {
        const authorities = this.user()?.authorities ?? [];
        this.accessDraft.set(Object.fromEntries(this.modules().map((module) => [module.key, currentModuleRole(module, authorities)?.name ?? null])));
    }

    /**
     * Applique les rôles changés : pour chaque module modifié, accorde les privilèges du rôle
     * choisi et retire les autres du module. Les appels se suivent, sans s'arrêter au premier
     * échec ; renvoie le nombre d'échecs.
     */
    private async applyAccessChanges(userId: string): Promise<number> {
        const authorities = this.user()?.authorities ?? [];
        const ids = this.privilegeNameToId();
        const draft = this.accessDraft();
        let failures = 0;

        for (const module of this.modules()) {
            const target = draft[module.key] ?? null;
            if (target === (currentModuleRole(module, authorities)?.name ?? null)) {
                continue;
            }
            const change = moduleAccessChange(module, target);
            const calls = [
                ...change.revoke.map((name) => ({ id: ids.get(name), run: (id: string) => this.usersService.revokePrivilege(userId, id) })),
                ...change.grant.map((name) => ({ id: ids.get(name), run: (id: string) => this.usersService.grantPrivilege(userId, id) }))
            ];
            for (const call of calls) {
                if (!call.id) {
                    failures++;
                    continue;
                }
                try {
                    await firstValueFrom(call.run(call.id));
                } catch {
                    failures++;
                }
            }
        }
        return failures;
    }

    loadUser(userId: string): void {
        this.loading.set(true);
        this.validationErrors.set({});
        this.editing.set(false);
        this.selectedProfileId.set(null);

        this.usersService.getUserById(userId).subscribe({
            next: (user) => {
                this.setUser(user);
                this.loading.set(false);
            },
            error: (error: HttpErrorResponse) => {
                this.user.set(null);
                this.loading.set(false);
                if (error.status === 404) {
                    void this.router.navigate(['/notfound']);
                    return;
                }
                this.showError(apiErrorMessage(error, 'Impossible de charger l\'utilisateur.'));
            }
        });
    }

    toggleEdit(): void {
        const currentUser = this.user();

        if (!currentUser) {
            return;
        }

        this.validationErrors.set({});

        if (this.editing()) {
            this.editing.set(false);
            this.form.reset({
                username: currentUser.username,
                email: currentUser.email,
                faculty_id: currentUser.faculty_id ?? null
            });
            this.form.disable();
            return;
        }

        this.resetAccessDraft();
        this.editing.set(true);
        this.form.enable();
    }

    save(): void {
        const currentUser = this.user();

        if (!currentUser || this.form.invalid) {
            this.form.markAllAsTouched();
            return;
        }

        const raw = this.form.getRawValue();
        const payload: UpdateUserRequest = { username: raw.username, email: raw.email, faculty_id: raw.faculty_id ?? null };
        this.saving.set(true);
        this.validationErrors.set({});

        this.usersService.updateUser(currentUser.id, payload).subscribe({
            next: (updatedUser) => {
                this.refreshNavigationLabel(updatedUser);
                void this.finishSave(currentUser.id, updatedUser);
            },
            error: (error: HttpErrorResponse) => {
                this.saving.set(false);

                if (error.status === 400 && error.error?.invalid_fields) {
                    this.validationErrors.set(error.error.invalid_fields);
                }

                this.showError(apiErrorMessage(error, 'Impossible de mettre à jour l\'utilisateur.'));
            }
        });
    }

    /** Après la fiche, les droits d'accès changés ; puis rechargement pour afficher les droits réels. */
    private async finishSave(userId: string, updatedUser: User): Promise<void> {
        let failures = 0;
        if (this.canManageAccess() && this.hasAccessChanges()) {
            failures = await this.applyAccessChanges(userId);
            try {
                updatedUser = await firstValueFrom(this.usersService.getUserById(userId));
            } catch {
                // On garde la fiche renvoyée par la modification.
            }
        }
        this.setUser(updatedUser);
        this.editing.set(false);
        this.form.disable();
        this.saving.set(false);
        if (failures) {
            this.showError(`Utilisateur enregistré, mais ${failures} changement(s) de droits n'ont pas pu être appliqués.`);
        } else {
            this.showSuccess('Utilisateur mis à jour avec succès.');
        }
    }

    enableUser(): void {
        this.toggleUserStatus(true);
    }

    disableUser(): void {
        this.toggleUserStatus(false);
    }

    private toggleUserStatus(enable: boolean): void {
        const currentUser = this.user();

        if (!currentUser || this.togglingStatus() || (!enable && this.isSelf())) {
            return;
        }

        this.togglingStatus.set(true);

        const request$ = enable
            ? this.usersService.enableUser(currentUser.id)
            : this.usersService.disableUser(currentUser.id);

        request$.subscribe({
            next: () => {
                this.setUser({ ...currentUser, enabled: enable });
                this.togglingStatus.set(false);
                this.showSuccess(enable ? 'Utilisateur activé.' : 'Utilisateur désactivé.');
            },
            error: (error: HttpErrorResponse) => {
                this.togglingStatus.set(false);
                this.showError(apiErrorMessage(error, 'Impossible de modifier le statut.'));
            }
        });
    }

    assignProfile(): void {
        const currentUser = this.user();
        const profileId = this.selectedProfileId();

        if (!currentUser || !profileId || this.assigningProfile()) {
            return;
        }

        const profileName = this.allProfiles().find((profile) => profile.id === profileId)?.name;

        if (!profileName) {
            return;
        }

        this.assigningProfile.set(true);

        this.usersService.assignProfile(currentUser.id, profileId).subscribe({
            next: () => {
                this.selectedProfileId.set(null);
                this.assigningProfile.set(false);
                this.showSuccess('Profil assigné avec succès.');
                this.reloadUserAuthorities(currentUser.id);
            },
            error: (error: HttpErrorResponse) => {
                this.assigningProfile.set(false);
                this.showError(apiErrorMessage(error, 'Impossible d\'assigner le profil.'));
            }
        });
    }

    removeProfile(profileName: string): void {
        const currentUser = this.user();
        const profileId = this.profileNameToId().get(profileName);

        if (!currentUser || !profileId || this.removingProfileName()) {
            return;
        }

        this.removingProfileName.set(profileName);

        this.usersService.removeProfile(currentUser.id, profileId).subscribe({
            next: () => {
                this.removingProfileName.set(null);
                this.showSuccess('Profil retiré avec succès.');
                this.reloadUserAuthorities(currentUser.id);
            },
            error: (error: HttpErrorResponse) => {
                this.removingProfileName.set(null);
                this.showError(apiErrorMessage(error, 'Impossible de retirer le profil.'));
            }
        });
    }

    confirmDelete(): void {
        const currentUser = this.user();

        if (!currentUser || this.isSelf()) {
            return;
        }

        this.confirmationService.confirm({
            message: `Voulez-vous vraiment supprimer l'utilisateur ${currentUser.username} ?`,
            header: 'Confirmation',
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Supprimer',
            rejectLabel: 'Annuler',
            acceptButtonStyleClass: 'p-button-danger',
            rejectButtonStyleClass: 'p-button-text',
            accept: () => this.deleteUser(currentUser.id)
        });
    }

    private reloadUserAuthorities(userId: string): void {
        this.usersService.getUserById(userId).subscribe({
            next: (user) => this.setUser(user),
            error: () => undefined
        });
    }

    private deleteUser(userId: string): void {
        this.usersService.deleteUser(userId).subscribe({
            next: () => {
                this.showSuccess('Utilisateur supprimé avec succès.');
                void this.router.navigate(['/settings/identity/users']);
            },
            error: (error: HttpErrorResponse) => {
                this.showError(apiErrorMessage(error, 'Impossible de supprimer l\'utilisateur.'));
            }
        });
    }

    isInvalid(controlName: 'username' | 'email'): boolean {
        const control = this.form.controls[controlName];
        return control.invalid && (control.dirty || control.touched);
    }

    statusLabel(user: User): string {
        return user.enabled ? 'Actif' : 'Inactif';
    }

    statusSeverity(user: User): 'success' | 'secondary' {
        return user.enabled ? 'success' : 'secondary';
    }

    goToList(): void {
        const route = this.navigationState()?.context.listRoute ?? ['/settings/identity/users'];
        void this.router.navigate(route);
    }

    goToPreviousUser(): void {
        const state = this.navigationState();

        if (!state?.hasPrevious) {
            return;
        }

        const previous = state.context.items[state.localIndex - 1];

        if (previous) {
            void this.router.navigate(['/settings/identity/users', previous.id]);
        }
    }

    goToNextUser(): void {
        const state = this.navigationState();

        if (!state?.hasNext) {
            return;
        }

        const next = state.context.items[state.localIndex + 1];

        if (next) {
            void this.router.navigate(['/settings/identity/users', next.id]);
        }
    }

    /**
     * Précédent/Suivant : l'ordre transmis par la liste ; sans lui (lien direct, nouvel onglet), la
     * liste est rechargée et triée comme la page liste (nom d'utilisateur).
     */
    private syncNavigation(id: string): void {
        const state = this.detailNavigation.getState(this.navigationScope, id);
        this.navigationState.set(state);
        if (state) {
            return;
        }
        this.usersService.getAllUsers().subscribe({
            next: (users) => {
                const sorted = [...users].sort((a, b) => a.username.localeCompare(b.username, 'fr'));
                this.detailNavigation.setContext({
                    scope: this.navigationScope,
                    listRoute: ['/settings/identity/users'],
                    page: 0,
                    size: sorted.length,
                    totalElements: sorted.length,
                    totalPages: 1,
                    items: sorted.map((user) => ({ id: user.id, label: user.username }))
                });
                this.navigationState.set(this.detailNavigation.getState(this.navigationScope, id));
            },
            error: () => this.navigationState.set(null)
        });
    }

    /** Après un renommage, la position affichée (et la liste mémorisée) reprend le nouveau nom. */
    private refreshNavigationLabel(user: User): void {
        const context = this.detailNavigation.getContext(this.navigationScope);
        if (!context) {
            this.syncNavigation(user.id);
            return;
        }
        this.detailNavigation.setContext({
            ...context,
            items: context.items.map((item) => (item.id === user.id ? { id: user.id, label: user.username } : item))
        });
        this.navigationState.set(this.detailNavigation.getState(this.navigationScope, user.id));
    }

    private setUser(user: User): void {
        this.user.set(user);
        this.form.reset({
            username: user.username,
            email: user.email,
            faculty_id: user.faculty_id ?? null
        });

        if (!this.editing()) {
            this.form.disable();
        }
    }

    private showSuccess(detail: string): void {
        this.messageService.add({ severity: 'success', summary: 'Succès', detail, life: 3000 });
    }

    private showError(detail: string): void {
        this.messageService.add({ severity: 'error', summary: 'Erreur', detail, life: 5000 });
    }
}
