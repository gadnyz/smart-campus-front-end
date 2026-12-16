import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { of, switchMap } from 'rxjs';

import { DashboardCard } from '@/app/shared/ui/dashboard/dashboard-card/dashboard-card';
import { sessionTypeLabel } from '../../timetable/models/timetable-entry.model';
import { StudentTimetableEntry } from '../../timetable/models/timetable-view.model';
import { StudentWeek, StudentWeekStore, nowKey, sessionKey } from '../../timetable/services/student-week.store';
import { formatEntryTime, toApiDate } from '../../timetable/utils/timetable-time';
import { dayLabel, hourLabel } from './student-schedule-format';

/**
 * « Aujourd'hui » : les séances du jour (passées estompées, séance en cours signalée), puis le
 * prochain cours, cherché dans la semaine suivante si celle-ci est terminée.
 */
@Component({
    selector: 'app-student-today-widget',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DashboardCard, RouterLink],
    template: `
        <app-dashboard-card>
            <div class="widget-header">
                <span class="widget-title">Aujourd’hui</span>
                <small>{{ todayLabel }}</small>
            </div>

            @if (loading()) {
                <p class="widget-muted">Chargement…</p>
            } @else if (status() === 'error') {
                <p class="widget-muted">Impossible de charger votre horaire.</p>
            } @else {
                @if (today().length) {
                    <ul class="session-list">
                        @for (session of today(); track session.id) {
                            <li class="session" [class.session--past]="isPast(session)" [class.session--current]="isCurrent(session)">
                                <span class="session__time">{{ hour(session.start_hour) }} – {{ hour(session.end_hour) }}</span>
                                <span class="session__text">
                                    <strong>{{ session.course_name || session.course_code }}</strong>
                                    <small>{{ details(session) }}</small>
                                </span>
                                @if (isCurrent(session)) {
                                    <span class="session__badge">En cours</span>
                                }
                            </li>
                        }
                    </ul>
                } @else {
                    <p class="widget-muted">
                        {{ status() === 'unpublished' ? 'L’horaire de cette semaine n’est pas encore publié.' : 'Pas de cours aujourd’hui.' }}
                    </p>
                }

                <div class="next">
                    <span class="next__label">Prochain cours</span>
                    @if (next(); as session) {
                        <strong>{{ day(session.date) }}, {{ hour(session.start_hour) }} – {{ hour(session.end_hour) }}</strong>
                        <span>{{ session.course_name || session.course_code }}</span>
                        <small>{{ details(session) }}</small>
                    } @else {
                        <span class="widget-muted">Aucun cours publié dans les deux semaines à venir.</span>
                    }
                </div>
            }

            <a class="widget-link" routerLink="/scheduling/my-timetable">Voir mon horaire <i class="pi pi-arrow-right"></i></a>
        </app-dashboard-card>
    `,
    styleUrl: './student-schedule-widget.scss'
})
export class StudentTodayWidget implements OnInit {
    private readonly store = inject(StudentWeekStore);
    private readonly destroyRef = inject(DestroyRef);

    private readonly now = new Date();
    private readonly nowKey = nowKey(this.now);
    readonly todayLabel = dayLabel(toApiDate(this.now));

    readonly loading = signal(true);
    private readonly week = signal<StudentWeek | null>(null);
    readonly next = signal<StudentTimetableEntry | null>(null);

    readonly status = computed(() => this.week()?.status ?? 'ok');
    readonly today = computed(() => (this.week()?.sessions ?? []).filter((session) => session.date === toApiDate(this.now)));

    ngOnInit(): void {
        const nextWeekDay = new Date(this.now.getFullYear(), this.now.getMonth(), this.now.getDate() + 7);
        this.store
            .week(this.now)
            .pipe(
                switchMap((week) => {
                    this.week.set(week);
                    const upcoming = this.upcoming(week);
                    return upcoming ? of(upcoming) : this.store.week(nextWeekDay).pipe(switchMap((following) => of(this.upcoming(following))));
                }),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe((next) => {
                this.next.set(next);
                this.loading.set(false);
            });
    }

    isPast(session: StudentTimetableEntry): boolean {
        return `${session.date} ${formatEntryTime(session.end_hour)}` <= this.nowKey;
    }

    isCurrent(session: StudentTimetableEntry): boolean {
        return sessionKey(session) <= this.nowKey && !this.isPast(session);
    }

    details(session: StudentTimetableEntry): string {
        return [sessionTypeLabel(session.session_type), session.room_name, session.professor_name].filter(Boolean).join(' · ');
    }

    hour(time: string): string {
        return hourLabel(time);
    }

    day(date: string): string {
        return dayLabel(date);
    }

    /** Première séance qui n'a pas encore commencé. */
    private upcoming(week: StudentWeek): StudentTimetableEntry | null {
        return week.sessions.find((session) => sessionKey(session) > this.nowKey) ?? null;
    }
}
