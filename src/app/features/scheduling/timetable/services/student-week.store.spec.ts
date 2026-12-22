import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { StudentTimetableEntry } from '../models/timetable-view.model';
import { Timetable } from '../models/timetable.model';
import { StudentWeek, StudentWeekStore, nowKey, sessionKey } from './student-week.store';
import { ProfessorLabelService } from './professor-label.service';
import { TimetableService } from './timetable.service';

const session = (id: string, date: string, start: string) =>
    ({ id, date, start_hour: start, end_hour: '23:59', timetable_id: 't1', course_code: id, course_name: id }) as unknown as StudentTimetableEntry;

describe('StudentWeekStore', () => {
    let timetableService: jasmine.SpyObj<TimetableService>;
    let store: StudentWeekStore;

    beforeEach(() => {
        timetableService = jasmine.createSpyObj<TimetableService>('TimetableService', ['getOwnWeek', 'getById']);
        TestBed.configureTestingModule({
            providers: [
                { provide: TimetableService, useValue: timetableService },
                { provide: ProfessorLabelService, useValue: { labels: () => of(new Map([['prof-1', 'PO Ada Lovelace']])) } }
            ]
        });
        store = TestBed.inject(StudentWeekStore);
    });

    it('charge une semaine une seule fois pour tous les widgets, triée, avec l’horaire de la promotion', () => {
        timetableService.getOwnWeek.and.returnValue(of([session('b', '2026-12-16', '10:00'), session('a', '2026-12-14', '08:00')]));
        timetableService.getById.and.returnValue(of({ id: 't1', program_level_name: 'L3 GL' } as Timetable));

        let first: StudentWeek | undefined;
        let second: StudentWeek | undefined;
        store.week(new Date(2026, 11, 16)).subscribe((week) => (first = week));
        store.week(new Date(2026, 11, 18)).subscribe((week) => (second = week));

        expect(timetableService.getOwnWeek).toHaveBeenCalledTimes(1);
        expect(timetableService.getOwnWeek).toHaveBeenCalledWith('2026-12-14');
        expect(first?.sessions.map((item) => item.id)).toEqual(['a', 'b']);
        expect(first?.timetable?.program_level_name).toBe('L3 GL');
        expect(second).toBe(first);
    });

    it('distingue une semaine non publiée d’une erreur, sans garder l’échec en cache', () => {
        timetableService.getOwnWeek.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
        let week: StudentWeek | undefined;
        store.week(new Date(2026, 11, 16)).subscribe((value) => (week = value));
        expect(week?.status).toBe('unpublished');

        timetableService.getOwnWeek.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
        store.week(new Date(2026, 11, 16)).subscribe((value) => (week = value));
        expect(week?.status).toBe('error');
        expect(timetableService.getOwnWeek).toHaveBeenCalledTimes(2);
    });

    it('compare les séances à l’instant présent', () => {
        expect(nowKey(new Date(2026, 11, 16, 9, 5))).toBe('2026-12-16 09:05');
        expect(sessionKey(session('a', '2026-12-16', '10:00:00')) > nowKey(new Date(2026, 11, 16, 9, 5))).toBeTrue();
    });

    it('should give the professor of a session their grade', () => {
        timetableService.getOwnWeek.and.returnValue(of([{ ...session('s1', '2026-12-14', '08:00'), professor_id: 'prof-1', professor_name: 'Ada Lovelace' }]));
        timetableService.getById.and.returnValue(of({ id: 't1' } as Timetable));
        let week: StudentWeek | undefined;
        TestBed.inject(StudentWeekStore).week(new Date(2026, 11, 14)).subscribe((value) => (week = value));
        expect(week?.sessions[0].professor_name).toBe('PO Ada Lovelace');
    });
});
