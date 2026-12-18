import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';

import { DashboardCard } from '@/app/shared/ui/dashboard/dashboard-card/dashboard-card';
import { requiredDocuments } from '../../components/candidate-dossier/candidate-dossier.model';
import { CandidateResponse } from '../../models/candidate.model';
import { CandidateService } from '../../services/candidate.service';
import { candidateProgress } from '../candidate-progress.model';

/** « Pièces du dossier » : compteur, état de chaque pièce et accès au dépôt tant que le dossier est modifiable. */
@Component({
    selector: 'app-candidate-documents-widget',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ButtonModule, DashboardCard, RouterLink],
    template: `
        <app-dashboard-card>
            <div class="candidate-widget__header">
                <span class="candidate-widget__title">Pièces du dossier</span>
                @if (progress(); as current) {
                    <span class="candidate-widget__count" [class.candidate-widget__count--complete]="!current.missing.length">
                        {{ current.provided }}/{{ current.required }}
                    </span>
                }
            </div>

            @if (loading()) {
                <p class="candidate-widget__muted">Chargement…</p>
            } @else if (failed()) {
                <p class="candidate-widget__muted">Impossible de charger votre dossier.</p>
            } @else if (progress(); as current) {
                <ul class="document-status">
                    @for (item of documents(); track item.type) {
                        <li [class.document-status--missing]="!item.document">
                            <i [class]="item.document ? 'pi pi-check-circle' : 'pi pi-circle'"></i>
                            <span>{{ item.label }}</span>
                            <small>{{ item.document ? 'Déposée' : 'Manquante' }}</small>
                        </li>
                    }
                </ul>

                @if (current.editable) {
                    <a pButton routerLink="/admission/my-application" fragment="portal-documents" size="small"
                        [icon]="current.missing.length ? 'pi pi-upload' : 'pi pi-folder-open'"
                        [label]="current.missing.length ? 'Compléter mon dossier' : 'Voir mes pièces'"
                        [outlined]="!current.missing.length"></a>
                }
            }
        </app-dashboard-card>
    `,
    styleUrl: './candidate-widget.scss'
})
export class CandidateDocumentsWidget implements OnInit {
    private readonly candidateService = inject(CandidateService);
    private readonly destroyRef = inject(DestroyRef);

    readonly loading = signal(true);
    readonly failed = signal(false);
    private readonly candidate = signal<CandidateResponse | null>(null);

    readonly documents = computed(() => requiredDocuments(this.candidate()));
    readonly progress = computed(() => {
        const candidate = this.candidate();
        return candidate ? candidateProgress(candidate) : null;
    });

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
}
