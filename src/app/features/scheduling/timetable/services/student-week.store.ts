import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, combineLatest, map, of, shareReplay, switchMap } from 'rxjs';

import { StudentTimetableEntry } from '../models/timetable-view.model';
import { Timetable } from '../models/timetable.model';
import { formatEntryTime, toApiDate, weekBounds } from '../utils/timetable-time';
import { ProfessorLabelService } from './professor-label.service';
import { TimetableService } from './timetable.service';

/** La semaine de l'étudiant connecté : séances triées et horaire de sa promotion. */
export interface StudentWeek {
    weekStart: string;
    sessions: StudentTimetableEntry[];
    /** Horaire VALIDÉ de la promotion : faculté, programme et niveau. `null` si la semaine n'est pas publiée. */
    timetable: Timetable | null;
    /** `unpublished` : pas d'horaire validé (ou pas d'inscription) ; `error` : échec du chargement. */
    status: 'ok' | 'unpublished' | 'error';
}

/** Clé de tri chronologique d'une séance : `AAAA-MM-JJ HH:mm`. */
export function sessionKey(session: Pick<StudentTimetableEntry, 'date' | 'start_hour'>): string {
    return `${session.date} ${formatEntryTime(session.start_hour)}`;
}

/** `AAAA-MM-JJ HH:mm` de l'instant donné, comparable à `sessionKey`. */
export function nowKey(now: Date): string {
    return `${toApiDate(now)} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/**
 * Semaines de l'étudiant pour le tableau de bord, une requête par semaine partagée entre les
 * widgets (« Aujourd'hui », « Ma semaine », « Mon inscription »). Le cache vit le temps de la
 * session de l'onglet ; une erreur n'est pas mise en cache.
 */
@Injectable({ providedIn: 'root' })
export class StudentWeekStore {
    private readonly timetableService = inject(TimetableService);
    private readonly professorLabels = inject(ProfessorLabelService);
    private readonly weeks = new Map<string, Observable<StudentWeek>>();

    /** La semaine (du lundi au dimanche) qui contient `day`. */
    week(day: Date): Observable<StudentWeek> {
        const weekStart = weekBounds(day).start;
        let week = this.weeks.get(weekStart);
        if (!week) {
            week = this.load(weekStart).pipe(shareReplay({ bufferSize: 1, refCount: false }));
            this.weeks.set(weekStart, week);
        }
        return week;
    }

    private load(weekStart: string): Observable<StudentWeek> {
        // Le nom de l'enseignant prend son grade (« PO Antoine Bagula ») quand l'annuaire le donne.
        return combineLatest([this.timetableService.getOwnWeek(weekStart), this.professorLabels.labels()]).pipe(
            map(([entries, labels]) =>
                entries
                    .map((entry) => ({ ...entry, professor_name: labels.get(entry.professor_id) ?? entry.professor_name }))
                    .sort((a, b) => sessionKey(a).localeCompare(sessionKey(b)))
            ),
            switchMap((sessions) =>
                sessions.length
                    ? this.timetableService.getById(sessions[0].timetable_id).pipe(
                          catchError(() => of(null)),
                          map((timetable): StudentWeek => ({ weekStart, sessions, timetable, status: 'ok' }))
                      )
                    : of<StudentWeek>({ weekStart, sessions, timetable: null, status: 'ok' })
            ),
            catchError((error: unknown) => {
                this.weeks.delete(weekStart);
                // 404 : semaine pas encore publiée, ou étudiant sans inscription cette année.
                const unpublished = error instanceof HttpErrorResponse && (error.status === 404 || error.status === 422 || error.status === 409);
                return of<StudentWeek>({ weekStart, sessions: [], timetable: null, status: unpublished ? 'unpublished' : 'error' });
            })
        );
    }
}
