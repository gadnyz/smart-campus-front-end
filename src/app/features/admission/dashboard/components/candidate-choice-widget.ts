import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, of, switchMap, tap } from 'rxjs';

import { DashboardCard } from '@/app/shared/ui/dashboard/dashboard-card/dashboard-card';
import { AdmissionAcademicReferenceService, CandidateAcademicLabels } from '../../services/admission-academic-reference.service';
import { CandidateService } from '../../services/candidate.service';

const EMPTY_VALUE = '—';

/** « Mon choix » : faculté, filière, promotion et année demandées. */
@Component({
    selector: 'app-candidate-choice-widget',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DashboardCard],
    template: `
        <app-dashboard-card>
            <div class="candidate-widget__header">
                <span class="candidate-widget__title">Mon choix</span>
            </div>

            @if (loading()) {
                <p class="candidate-widget__muted">Chargement…</p>
            } @else if (failed()) {
                <p class="candidate-widget__muted">Impossible de charger votre candidature.</p>
            } @else {
                <dl class="choice-list">
                    @for (row of rows(); track row.label) {
                        <div>
                            <dt>{{ row.label }}</dt>
                            <dd>{{ row.value }}</dd>
                        </div>
                    }
                </dl>
            }
        </app-dashboard-card>
    `,
    styleUrl: './candidate-widget.scss'
})
export class CandidateChoiceWidget implements OnInit {
    private readonly candidateService = inject(CandidateService);
    private readonly references = inject(AdmissionAcademicReferenceService);
    private readonly destroyRef = inject(DestroyRef);

    readonly loading = signal(true);
    readonly failed = signal(false);
    private readonly labels = signal<CandidateAcademicLabels | null>(null);

    readonly rows = computed(() => {
        const labels = this.labels();
        return [
            { label: 'Faculté', value: labels?.facultyLabel || EMPTY_VALUE },
            { label: 'Filière', value: labels?.programLabel || EMPTY_VALUE },
            { label: 'Promotion', value: labels?.levelLabel || EMPTY_VALUE },
            { label: 'Année académique', value: labels?.academicYearLabel || EMPTY_VALUE }
        ];
    });

    ngOnInit(): void {
        this.candidateService
            .getMine(true)
            .pipe(
                tap(() => this.loading.set(false)),
                switchMap((candidate) => this.references.resolveCandidateLabels(candidate).pipe(catchError(() => of(null)))),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe({
                next: (labels) => this.labels.set(labels),
                error: () => {
                    this.failed.set(true);
                    this.loading.set(false);
                }
            });
    }
}
