import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { StudentPromotion, StudentPromotionService } from '../../services/student-promotion.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';

import { AuthService } from '@/app/core/auth/services/auth.service';
import { DashboardCard } from '@/app/shared/ui/dashboard/dashboard-card/dashboard-card';
import { Faculty } from '../../models/faculty.model';
import { Student } from '../../models/student.model';
import { FacultyService } from '../../services/faculty.service';
import { StudentService } from '../../services/student.service';

const EMPTY_VALUE = '—';

/**
 * « Mon inscription » : identité et matricule (`/students/me`), faculté du compte, filière et
 * promotion d'après l'horaire validé de la semaine. Le back n'expose pas encore l'inscription
 * de l'étudiant connecté : sans horaire publié, filière et promotion restent vides.
 */
@Component({
    selector: 'app-student-enrollment-widget',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DashboardCard],
    template: `
        <app-dashboard-card>
            <div class="enrollment-header">
                <span class="enrollment-icon"><i class="pi pi-id-card"></i></span>
                <div>
                    <span class="enrollment-title">Mon inscription</span>
                    @if (student(); as current) {
                        <small>{{ fullName(current) }}</small>
                    }
                </div>
            </div>

            @if (loading()) {
                <p class="enrollment-muted">Chargement…</p>
            } @else if (failed()) {
                <p class="enrollment-muted">Impossible de charger votre fiche étudiant.</p>
            } @else {
                <dl class="enrollment-list">
                    @for (row of rows(); track row.label) {
                        <div>
                            <dt>{{ row.label }}</dt>
                            <dd [class.enrollment-matricule]="row.label === 'Matricule'">{{ row.value }}</dd>
                        </div>
                    }
                </dl>
            }
        </app-dashboard-card>
    `,
    styles: `
        :host {
            display: block;
            height: 100%;
        }

        .enrollment-header {
            display: flex;
            align-items: center;
            gap: 0.75rem;
            margin-bottom: 0.75rem;

            small {
                display: block;
                color: var(--text-color-secondary);
            }
        }

        .enrollment-icon {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 2.5rem;
            height: 2.5rem;
            border-radius: var(--content-border-radius);
            background: var(--primary-50, var(--surface-hover));
            color: var(--primary-color);
        }

        .enrollment-title {
            font-weight: 600;
            font-size: 1.25rem;
        }

        .enrollment-muted {
            margin: 0.5rem 0;
            color: var(--text-color-secondary);
        }

        .enrollment-list {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
            gap: 0.75rem 1rem;
            margin: 0;

            dt {
                color: var(--text-color-secondary);
                font-size: 0.8125rem;
            }

            dd {
                margin: 0;
                font-weight: 500;
            }
        }

        .enrollment-matricule {
            font-variant-numeric: tabular-nums;
            letter-spacing: 0.02em;
        }
    `
})
export class StudentEnrollmentWidget implements OnInit {
    private readonly studentService = inject(StudentService);
    private readonly facultyService = inject(FacultyService);
    private readonly promotionService = inject(StudentPromotionService);
    private readonly auth = inject(AuthService);
    private readonly destroyRef = inject(DestroyRef);

    readonly loading = signal(true);
    readonly failed = signal(false);
    readonly student = signal<Student | null>(null);
    private readonly faculty = signal<Faculty | null>(null);
    private readonly promotion = signal<StudentPromotion | null>(null);

    readonly rows = computed(() => {
        const promotion = this.promotion();
        return [
            { label: 'Matricule', value: this.student()?.matricule || EMPTY_VALUE },
            { label: 'Faculté', value: this.faculty()?.name || promotion?.facultyName || EMPTY_VALUE },
            { label: 'Filière', value: promotion?.programName || EMPTY_VALUE },
            { label: 'Promotion', value: promotion?.levelName || EMPTY_VALUE }
        ];
    });

    ngOnInit(): void {
        this.studentService
            .getMe()
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: (student) => {
                    this.student.set(student);
                    this.loading.set(false);
                },
                error: () => {
                    this.failed.set(true);
                    this.loading.set(false);
                }
            });

        const facultyId = this.auth.currentUser()?.faculty_id;
        if (facultyId) {
            this.facultyService
                .getById(facultyId)
                .pipe(
                    catchError(() => of(null)),
                    takeUntilDestroyed(this.destroyRef)
                )
                .subscribe((faculty) => this.faculty.set(faculty));
        }

        this.promotionService
            .mine()
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe((promotion) => this.promotion.set(promotion));
    }

    fullName(student: Student): string {
        return [student.first_name, student.middle_name, student.last_name].filter(Boolean).join(' ');
    }
}
