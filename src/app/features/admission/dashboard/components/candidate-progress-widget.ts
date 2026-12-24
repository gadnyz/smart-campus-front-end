import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';

import { SessionAuthoritiesService } from '@/app/core/auth/services/session-authorities.service';
import { DashboardCard } from '@/app/shared/ui/dashboard/dashboard-card/dashboard-card';
import { CandidateResponse } from '../../models/candidate.model';
import { CandidateService } from '../../services/candidate.service';
import { candidateProgress } from '../candidate-progress.model';

/** « Où en est ma candidature » : frise d'avancement, message du moment et, une fois admis, l'accès à l'espace étudiant. */
@Component({
    selector: 'app-candidate-progress-widget',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ButtonModule, DashboardCard, RouterLink],
    template: `
        <app-dashboard-card>
            <div class="candidate-widget__header">
                <span class="candidate-widget__title">Où en est ma candidature</span>
            </div>

            @if (loading()) {
                <p class="candidate-widget__muted">Chargement…</p>
            } @else if (failed()) {
                <p class="candidate-widget__muted">Impossible de charger votre candidature.</p>
            } @else if (progress(); as current) {
                <ol class="progress-steps">
                    @for (step of current.steps; track step.label; let index = $index) {
                        <li class="progress-step" [class]="'progress-step progress-step--' + step.state" [attr.aria-current]="step.state === 'current' ? 'step' : null">
                            <span class="progress-step__marker">
                                @switch (step.state) {
                                    @case ('done') { <i class="pi pi-check"></i> }
                                    @case ('failed') { <i class="pi pi-times"></i> }
                                    @default { {{ index + 1 }} }
                                }
                            </span>
                            <span class="progress-step__label">{{ step.label }}</span>
                        </li>
                    }
                </ol>

                @if (validated()) {
                    <div class="welcome" role="status">
                        <i class="pi pi-graduation-cap"></i>
                        <div>
                            <strong>Bienvenue dans votre parcours étudiant</strong>
                            <p>Votre admission est confirmée. Votre dossier d’admission reste consultable dans Mon dossier.</p>
                            <button pButton type="button" icon="pi pi-arrow-right" iconPos="right" label="Ouvrir mon espace étudiant" size="small"
                                [loading]="opening()" (click)="openStudentSpace()"></button>
                            @if (openFailed()) {
                                <small class="welcome__error">Impossible d’ouvrir l’espace étudiant. Déconnectez-vous puis reconnectez-vous.</small>
                            }
                        </div>
                    </div>
                } @else {
                    <p class="candidate-widget__message">{{ current.message }}</p>
                    @if (current.editable) {
                        <a pButton routerLink="/admission/my-application" icon="pi pi-folder-open" label="Ouvrir mon dossier" size="small" [outlined]="true"></a>
                    }
                }
            }
        </app-dashboard-card>
    `,
    styleUrl: './candidate-widget.scss'
})
export class CandidateProgressWidget implements OnInit {
    private readonly candidateService = inject(CandidateService);
    private readonly sessionAuthorities = inject(SessionAuthoritiesService);
    private readonly destroyRef = inject(DestroyRef);

    readonly loading = signal(true);
    readonly opening = signal(false);
    readonly openFailed = signal(false);
    readonly failed = signal(false);
    private readonly candidate = signal<CandidateResponse | null>(null);

    readonly progress = computed(() => {
        const candidate = this.candidate();
        return candidate ? candidateProgress(candidate) : null;
    });
    readonly validated = computed(() => this.candidate()?.candidature.status === 'VALIDATED');

    ngOnInit(): void {
        this.candidateService
            .getMine(true)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: (candidate) => {
                    this.candidate.set(candidate);
                    this.loading.set(false);
                },
                error: () => {
                    this.failed.set(true);
                    this.loading.set(false);
                }
            });
    }

    /** Le compte a reçu le profil Étudiant : ses droits sont ajoutés à la session, sans reconnexion. */
    openStudentSpace(): void {
        this.opening.set(true);
        this.openFailed.set(false);
        this.sessionAuthorities.refreshAndOpenHome().subscribe({
            error: () => {
                this.opening.set(false);
                this.openFailed.set(true);
            }
        });
    }
}
