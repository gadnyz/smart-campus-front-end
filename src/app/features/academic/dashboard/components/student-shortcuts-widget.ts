import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { PermissionService } from '@/app/core/permissions/permission.service';
import { AdmissionPermission } from '@/app/features/admission/permissions/permission.model';
import { DashboardCard } from '@/app/shared/ui/dashboard/dashboard-card/dashboard-card';

/** Raccourcis de l'étudiant vers ses écrans personnels. */
@Component({
    selector: 'app-student-shortcuts-widget',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DashboardCard, RouterLink],
    template: `
        <app-dashboard-card>
            <span class="shortcuts-title">Raccourcis</span>
            <nav class="shortcuts" aria-label="Raccourcis">
                @for (shortcut of shortcuts; track shortcut.link) {
                    <a class="shortcut" [routerLink]="shortcut.link">
                        <i [class]="shortcut.icon"></i>
                        <span>
                            <strong>{{ shortcut.label }}</strong>
                            <small>{{ shortcut.hint }}</small>
                        </span>
                    </a>
                }
            </nav>
        </app-dashboard-card>
    `,
    styles: `
        :host {
            display: block;
            height: 100%;
        }

        .shortcuts-title {
            display: block;
            margin-bottom: 0.75rem;
            font-weight: 600;
            font-size: 1.25rem;
        }

        .shortcuts {
            display: grid;
            gap: 0.5rem;
        }

        .shortcut {
            display: flex;
            align-items: center;
            gap: 0.75rem;
            padding: 0.625rem 0.75rem;
            border: 1px solid var(--surface-border);
            border-radius: var(--content-border-radius);
            color: inherit;
            text-decoration: none;
            transition: border-color var(--element-transition-duration), background-color var(--element-transition-duration);

            i {
                color: var(--primary-color);
                font-size: 1.125rem;
            }

            span {
                display: flex;
                flex-direction: column;
            }

            small {
                color: var(--text-color-secondary);
            }

            &:hover {
                border-color: var(--primary-color);
                background: var(--surface-hover);
            }

            &:focus-visible {
                outline: 2px solid var(--primary-color);
                outline-offset: 2px;
            }
        }
    `
})
export class StudentShortcutsWidget {
    private readonly permissions = inject(PermissionService);

    /** « Mon dossier d'admission » seulement si le compte est lié à une candidature en ligne. */
    readonly shortcuts = [
        { label: 'Mon horaire', hint: 'Mes cours de la semaine, salles et enseignants', icon: 'pi pi-calendar-clock', link: '/scheduling/my-timetable' },
        { label: 'Ma faculté', hint: 'Programmes et direction de ma faculté', icon: 'pi pi-building-columns', link: '/academic/my-faculty' },
        { label: 'Mon profil', hint: 'Photo, nom d’utilisateur et mot de passe', icon: 'pi pi-user', link: '/identity/profile' },
        ...(this.permissions.hasPermission(AdmissionPermission.AdmissionCandidateReadOwn)
            ? [{ label: 'Mon dossier d’admission', hint: 'Mes informations et mes pièces, en consultation', icon: 'pi pi-folder-open', link: '/admission/my-application' }]
            : [])
    ];
}
