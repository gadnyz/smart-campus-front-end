import { CommonModule, Location } from '@angular/common';
import { apiErrorMessage } from '@/app/shared/http/api-error';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { switchMap, map, of, finalize } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { FileUploadModule } from 'primeng/fileupload';
import { InputTextModule } from 'primeng/inputtext';
import { ProgressBarModule } from 'primeng/progressbar';
import { TagModule } from 'primeng/tag';
import { FileSelectEvent } from 'primeng/types/fileupload';
import { ContentSubtopbar, SubtopbarAction } from '@/app/shared/ui/content-subtopbar/content-subtopbar';
import { AuthService } from '@/app/core/auth/services/auth.service';
import { UpdateOwnProfileRequest, User } from '../../models/user.model';
import { UsersService } from '../../services/user.service';
import { ElementRef } from '@angular/core';
import { MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import { PasswordModule } from 'primeng/password';
import { getUserInitial, resolveAvatarUrl } from '@/app/shared/utils/avatar-url';
import { AVATAR_UPLOAD_POLICY, FileUploadService, UploadRejection, checkUploadFile, uploadExtension } from '@/app/shared/upload';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { IdentityPermission } from '../../../permissions/permission.model';
import { ProfileLabelPipe } from '../../../models/profile-label';

@Component({
    selector: 'app-user-profile',
    standalone: true,
    imports: [CommonModule, ProfileLabelPipe, ReactiveFormsModule, ButtonModule, FileUploadModule, InputTextModule, PasswordModule, ProgressBarModule, ToastModule, TagModule, ContentSubtopbar],
    providers: [MessageService],
    templateUrl: './user-profile.html',
    styleUrl: './user-profile.scss'
})
export class UserProfile implements OnInit, OnDestroy {
    @ViewChild('avatarInput') avatarInput?: ElementRef<HTMLInputElement>;
    readonly avatarLoadFailed = signal(false);
    /** Avancement de l'envoi de la photo (0 à 100), `null` hors envoi. */
    readonly avatarUploadPercent = signal<number | null>(null);
    private readonly messageService = inject(MessageService);
    private readonly location = inject(Location);
    private readonly router = inject(Router);
    private readonly fb = inject(FormBuilder);
    private readonly authService = inject(AuthService);
    private readonly usersService = inject(UsersService);
    private readonly fileUpload = inject(FileUploadService);
    /** Sans `identity:user:update:own`, le profil reste en lecture seule. */
    readonly canEdit = inject(PermissionService).hasPermission(IdentityPermission.UserUpdateOwn);
    private avatarPreviewObjectUrl: string | null = null;
    readonly passwordSaving = signal(false);


    readonly user = signal<User | null>(null);
    readonly loading = signal(false);
    readonly saving = signal(false);
    readonly editing = signal(false);
    readonly validationErrors = signal<Record<string, string>>({});
    readonly selectedAvatarFile = signal<File | null>(null);
    readonly avatarPreviewUrl = signal<string | null>(null);

    readonly form = this.fb.nonNullable.group({
        username: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(30), Validators.pattern(/^[a-zA-Z][a-zA-Z0-9._-]{2,29}$/)]],
        email: ['', [Validators.required, Validators.pattern(/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+.[a-zA-Z]{2,}$/)]]
    });

    readonly avatarImageUrl = computed(() => {
        const previewUrl = this.avatarPreviewUrl();

        if (previewUrl) {
            return previewUrl;
        }

        if (this.avatarLoadFailed()) {
            return '';
        }

        return resolveAvatarUrl(this.user()?.avatar_url);
    });

    readonly userInitial = computed(() => {
        const currentUser = this.user();
        return getUserInitial(currentUser?.username, currentUser?.email);
    });

    onAvatarImageError(): void {
        this.avatarLoadFailed.set(true);
    }


    readonly actions = computed<SubtopbarAction[]>(() => [
        {
            label: 'Retour',
            icon: 'pi pi-arrow-left',
            severity: 'secondary',
            outlined: true,
            command: () => this.goBack()
        },
        ...(this.canEdit
            ? [
                  {
                      label: this.editing() ? 'Annuler' : 'Modifier',
                      icon: this.editing() ? 'pi pi-times' : 'pi pi-pencil',
                      severity: this.editing() ? ('secondary' as const) : ('info' as const),
                      outlined: this.editing(),
                      command: () => this.toggleEdit()
                  }
              ]
            : [])
    ]);

    readonly passwordForm = this.fb.nonNullable.group({
        current_password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(16)]],
        new_password: [
            '',
            [
                Validators.required,
                Validators.minLength(8),
                Validators.maxLength(16),
                Validators.pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,16}$/)
            ]
        ],
        confirm_password: [
            '',
            [
                Validators.required,
                Validators.minLength(8),
                Validators.maxLength(16),
                Validators.pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,16}$/)
            ]
        ]
    });

    ngOnInit(): void {
        this.form.disable();
        this.passwordForm.disable();
        this.loadCurrentUser();
    }

    ngOnDestroy(): void {
        this.revokeAvatarPreview();
    }

    loadCurrentUser(): void {
        this.loading.set(true);

        this.usersService.getMe().subscribe({
            next: (user) => {
                this.setLoadedUser(user);
                this.syncSession(user);
                this.loading.set(false);
            },
            error: (error: HttpErrorResponse) => {
                this.showError(apiErrorMessage(error, 'Impossible de charger ton profil.'));
                this.loading.set(false);
            }
        });
    }

    submitPassword(): void {
        if (!this.editing()) {
            return;
        }

        if (this.passwordForm.invalid) {
            this.passwordForm.markAllAsTouched();
            return;
        }

        const formValue = this.passwordForm.getRawValue();

        if (formValue.new_password !== formValue.confirm_password) {
            this.showWarning('Les mots de passe ne correspondent pas.');
            return;
        }

        const refreshToken = this.authService.getRefreshToken();

        if (!refreshToken) {
            this.showError('Session expirée. Reconnecte-toi pour continuer.');
            return;
        }

        this.passwordSaving.set(true);

        this.usersService
            .changeCurrentUserPassword({
                old_password: formValue.current_password,
                new_password: formValue.new_password,
                confirm_password: formValue.confirm_password,
                refresh_token: refreshToken
            })
            .pipe(finalize(() => this.passwordSaving.set(false)))
            .subscribe({
                next: () => {
                    this.passwordForm.reset();
                    this.passwordForm.disable();
                    this.form.disable();
                    this.editing.set(false);
                    this.clearAvatarSelection();
                    this.showSuccess('Mot de passe modifié avec succès.');
                },
                error: (error: HttpErrorResponse) => {
                    this.showError(apiErrorMessage(error, 'Impossible de modifier le mot de passe.'));
                }
            });
    }

    isPasswordInvalid(controlName: 'current_password' | 'new_password' | 'confirm_password'): boolean {
        const control = this.passwordForm.controls[controlName];
        return control.invalid && (control.dirty || control.touched);
    }

    toggleEdit(): void {
        const currentUser = this.user();

        if (!currentUser || !this.canEdit) {
            return;
        }

        this.validationErrors.set({});

        if (this.editing()) {
            this.editing.set(false);

            this.form.reset({
                username: currentUser.username,
                email: currentUser.email
            });

            this.passwordForm.reset();

            this.form.disable();
            this.passwordForm.disable();
            this.clearAvatarSelection();
            return;
        }

        this.editing.set(true);
        this.form.enable();
        this.passwordForm.enable();
    }

    private showSuccess(detail: string): void {
        this.messageService.add({ severity: 'success', summary: 'Succès', detail, life: 3000 });
    }

    private showError(detail: string): void {
        this.messageService.add({ severity: 'error', summary: 'Erreur', detail, life: 3000 });
    }

    private showWarning(detail: string): void {
        this.messageService.add({ severity: 'warn', summary: 'Attention', detail, life: 3000 });
    }

    openAvatarPicker(): void {
        if (!this.editing() || this.saving()) {
            return;
        }

        this.avatarInput?.nativeElement.click();
    }

    onAvatarInputChange(event: Event): void {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];

        if (!file) {
            return;
        }

        this.selectAvatarFile(file);
        input.value = '';
    }

    save(): void {
        const currentUser = this.user();

        if (!currentUser || !this.canEdit) {
            return;
        }

        this.validationErrors.set({});

        if (this.form.invalid) {
            this.form.markAllAsTouched();
            return;
        }

        const payload: UpdateOwnProfileRequest = this.form.getRawValue();
        const avatarFile = this.selectedAvatarFile();
        const usernameChanged = payload.username !== currentUser.username;

        this.saving.set(true);

        this.usersService
            .updateMe(payload)
            .pipe(
                switchMap((updatedUser) => {
                    if (!avatarFile) {
                        return of(updatedUser);
                    }

                    return this.uploadAvatar(avatarFile).pipe(
                        map((avatar) => ({
                            ...updatedUser,
                            avatar_url: avatar.public_url
                        }))
                    );
                })
            )
            .subscribe({
                next: (updatedUser) => {
                    this.setLoadedUser(updatedUser);
                    this.syncSession(updatedUser);

                    this.editing.set(false);
                    this.form.disable();
                    this.clearAvatarSelection();
                    this.saving.set(false);
                    this.avatarUploadPercent.set(null);

                    if (usernameChanged) {
                        this.showSuccess('Profil modifié avec succès. Reconnecte-toi pour continuer.');

                        setTimeout(() => {
                            this.authService.clearSession();
                            void this.router.navigate(['/auth/login']);
                        }, 1200);

                        return;
                    }

                    this.showSuccess('Profil modifié avec succès.');
                },
                error: (error: HttpErrorResponse | UploadRejection) => {
                    this.saving.set(false);
                    this.avatarUploadPercent.set(null);

                    if (error instanceof UploadRejection) {
                        this.showError(error.message);
                        return;
                    }

                    if (error.status === 400 && error.error?.invalid_fields) {
                        this.showError(apiErrorMessage(error, 'La requête contient des champs non valides.'));
                        this.validationErrors.set(error.error.invalid_fields);
                        return;
                    }

                    if (error.status === 409) {
                        this.showError(apiErrorMessage(error, 'Ces informations existent déjà.'));
                        return;
                    }

                    if (error.status === 401) {
                        this.showError('La session a expiré. Reconnecte-toi pour continuer.');
                        return;
                    }

                    this.showError(apiErrorMessage(error, 'Une erreur est survenue lors de la modification du profil.'));
                }
            });
    }

    onAvatarSelect(event: FileSelectEvent): void {
        const file = event.files[0];

        if (!file) {
            return;
        }

        this.selectAvatarFile(file);
    }

    private selectAvatarFile(file: File): void {
        const refusal = checkUploadFile(file, AVATAR_UPLOAD_POLICY);

        if (refusal) {
            this.showWarning(refusal);
            return;
        }

        this.revokeAvatarPreview();
        this.selectedAvatarFile.set(file);
        this.avatarLoadFailed.set(false);

        const previewUrl = URL.createObjectURL(file);
        this.avatarPreviewObjectUrl = previewUrl;
        this.avatarPreviewUrl.set(previewUrl);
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

    goBack(): void {
        if (window.history.length > 1) {
            this.location.back();
            return;
        }

        void this.router.navigate(['/']);
    }

    /**
     * Met à jour la session sans toucher à ses autorités : `/users/me` ne renvoie que celles des
     * profils, pas celles des mandats (SAF, doyen…) que le contexte de connexion ajoute.
     */
    private syncSession(user: User): void {
        const session = this.authService.getCurrentUser();
        this.authService.updateCurrentUser({ ...user, authorities: session?.authorities ?? user.authorities });
    }

    private setLoadedUser(user: User): void {
        this.avatarLoadFailed.set(false);

        this.user.set(user);
        this.form.reset({
            username: user.username,
            email: user.email
        });
    }

    /** Photo réduite à 512 px dans le navigateur, envoyée avec sa progression, puis confirmée. */
    private uploadAvatar(file: File) {
        this.avatarUploadPercent.set(0);

        return this.fileUpload.prepare(file, AVATAR_UPLOAD_POLICY).pipe(
            switchMap((prepared) =>
                this.usersService.requestAvatarUploadUrl(uploadExtension(prepared)).pipe(
                    switchMap((uploadData) =>
                        this.fileUpload.put(uploadData.upload_url, prepared, (percent) => this.avatarUploadPercent.set(percent)).pipe(
                            switchMap(() =>
                                this.usersService.confirmAvatarUpload({
                                    object_path: uploadData.object_path
                                })
                            )
                        )
                    )
                )
            )
        );
    }

    private clearAvatarSelection(): void {
        this.selectedAvatarFile.set(null);
        this.revokeAvatarPreview();
        this.avatarLoadFailed.set(false);

        if (this.avatarInput?.nativeElement) {
            this.avatarInput.nativeElement.value = '';
        }
    }
    private revokeAvatarPreview(): void {
        if (this.avatarPreviewObjectUrl) {
            URL.revokeObjectURL(this.avatarPreviewObjectUrl);
            this.avatarPreviewObjectUrl = null;
        }

        this.avatarPreviewUrl.set(null);
    }
}
