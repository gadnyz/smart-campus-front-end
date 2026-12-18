import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { DashboardCard } from '@/app/shared/ui/dashboard/dashboard-card/dashboard-card';
import { StudentTimetableEntry } from '../../timetable/models/timetable-view.model';
import { StudentWeek, StudentWeekStore } from '../../timetable/services/student-week.store';
import { addDays, toApiDate } from '../../timetable/utils/timetable-time';
import { dayLabel, hourLabel, shortDayLabel } from './student-schedule-format';

interface WeekDay {
    date: string;
    label: string;
    short: string;
    sessions: StudentTimetableEntry[];
}

/** « Ma semaine » : un aperçu compact de l'horaire validé, du lundi au samedi (dimanche s'il a des séances). */
@Component({
    selector: 'app-student-week-widget',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DashboardCard, RouterLink],
    template: `
        <app-dashboard-card>
            <div class="widget-header">
                <span class="widget-title">Ma semaine</span>
                @if (week(); as current) {
                    <small>du {{ day(current.weekStart) }} au {{ day(lastDay()) }}</small>
                }
            </div>

            @if (loading()) {
                <p class="widget-muted">Chargement…</p>
            } @else if (week()?.status === 'error') {
                <p class="widget-muted">Impossible de charger votre horaire.</p>
            } @else if (week()?.status === 'unpublished') {
                <p class="widget-muted">L’horaire de cette semaine n’est pas encore publié.</p>
            } @else {
                <div class="week-grid">
                    @for (weekDay of days(); track weekDay.date) {
                        <section class="week-day" [class.week-day--today]="weekDay.date === today" [attr.aria-label]="weekDay.label">
                            <header>
                                <span class="week-day__long">{{ weekDay.label }}</span>
                                <span class="week-day__short">{{ weekDay.short }}</span>
                            </header>
                            @for (session of weekDay.sessions; track session.id) {
                                <div class="week-session" [title]="session.course_name + (session.room_name ? ' · ' + session.room_name : '')">
                                    <small>{{ hour(session.start_hour) }} – {{ hour(session.end_hour) }}</small>
                                    <span>{{ session.course_code || session.course_name }}</span>
                                </div>
                            } @empty {
                                <span class="week-day__empty">—</span>
                            }
                        </section>
                    }
                </div>
            }

            <a class="widget-link" routerLink="/scheduling/my-timetable">Voir mon horaire <i class="pi pi-arrow-right"></i></a>
        </app-dashboard-card>
    `,
    styleUrl: './student-schedule-widget.scss'
})
export class StudentWeekWidget implements OnInit {
    private readonly store = inject(StudentWeekStore);
    private readonly destroyRef = inject(DestroyRef);

    readonly today = toApiDate(new Date());
    readonly loading = signal(true);
    readonly week = signal<StudentWeek | null>(null);

    readonly days = computed<WeekDay[]>(() => {
        const week = this.week();
        if (!week) return [];
        const sessions = week.sessions;
        const count = sessions.some((session) => session.date === addDays(week.weekStart, 6)) ? 7 : 6;
        return Array.from({ length: count }, (_, index) => {
            const date = addDays(week.weekStart, index);
            return { date, label: dayLabel(date), short: shortDayLabel(date), sessions: sessions.filter((session) => session.date === date) };
        });
    });

    readonly lastDay = computed(() => this.days().at(-1)?.date ?? this.week()?.weekStart ?? this.today);

    ngOnInit(): void {
        this.store
            .week(new Date())
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe((week) => {
                this.week.set(week);
                this.loading.set(false);
            });
    }

    hour(time: string): string {
        return hourLabel(time);
    }

    day(date: string): string {
        return dayLabel(date);
    }
}
