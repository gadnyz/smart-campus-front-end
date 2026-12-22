import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, shareReplay } from 'rxjs';
import { TimetableService } from '@/app/features/scheduling/timetable/services/timetable.service';

/** La promotion de l'étudiant connecté, telle que ses horaires la donnent. */
export interface StudentPromotion {
    programLevelId: string;
    programName: string;
    levelName: string;
    facultyName: string;
}

/**
 * `GET /students/me` ne renvoie pas l'inscription de l'année. Avec son droit
 * `timetable:read:promotion`, la liste des horaires ne renvoie à l'étudiant que ceux de sa
 * promotion : le premier horaire validé donne donc sa promotion, y compris quand ses séances
 * sont partagées et hébergées par une autre promotion. `null` tant qu'aucun horaire n'est publié.
 */
@Injectable({ providedIn: 'root' })
export class StudentPromotionService {
    private readonly timetableService = inject(TimetableService);
    private mine$?: Observable<StudentPromotion | null>;

    mine(): Observable<StudentPromotion | null> {
        this.mine$ ??= this.timetableService.list({ status: 'VALIDATED', size: 1 }).pipe(
            map((page) => page.content[0] ?? null),
            map((timetable) =>
                timetable?.program_level_id
                    ? {
                          programLevelId: timetable.program_level_id,
                          programName: timetable.program_name,
                          levelName: timetable.program_level_name,
                          facultyName: timetable.faculty_name
                      }
                    : null
            ),
            catchError(() => of(null)),
            shareReplay({ bufferSize: 1, refCount: false })
        );
        return this.mine$;
    }
}
