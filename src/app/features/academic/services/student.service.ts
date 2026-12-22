import { HttpClient } from '@angular/common/http';
import { toApiParams } from '@/app/shared/http/api-params';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { environment } from '@/environments/environment';
import { PagedResponse } from '../models/academic-reference.model';
import { Student, StudentQuery, StudentRequest, normalizeStudent } from '../models/student.model';
import { toPaged } from '../utils/academic-page';
import { AcademicCatalogService } from './academic-catalog.service';

@Injectable({ providedIn: 'root' })
export class StudentService {
    private readonly http = inject(HttpClient);
    private readonly catalog = inject(AcademicCatalogService);
    private readonly baseUrl = `${environment.apiBaseUrl}/api/v1/students`;

    getAll(query: StudentQuery = {}): Observable<PagedResponse<Student>> {
        const params = toApiParams({
            faculty_id: query.facultyId,
            program_id: query.programId,
            program_level_id: query.programLevelId,
            academic_year_id: query.academicYearId,
            search: query.search,
            page: query.page ?? 0,
            size: query.size ?? 10
        });
        return this.http
            .get<unknown>(this.baseUrl, { params })
            .pipe(map((body) => toPaged(body, normalizeStudent)));
    }

    getById(id: string): Observable<Student> {
        return this.http.get<unknown>(`${this.baseUrl}/${id}`).pipe(map(normalizeStudent));
    }

    /**
     * La fiche avec son parcours de l'année active. `GET /students/{id}` ne renvoie pas
     * l'inscription : on la reprend de la ligne de la liste (`GET /students`, cherchée par
     * matricule ou nom), et le libellé de l'année depuis le référentiel. Sans inscription
     * trouvée, la fiche reste telle quelle.
     */
    getDetail(id: string): Observable<Student> {
        return this.getById(id).pipe(switchMap((student) => this.withEnrollment(student)));
    }

    private withEnrollment(student: Student): Observable<Student> {
        const search = student.matricule || student.last_name;
        if (!search) {
            return of(student);
        }
        return forkJoin({
            row: this.getAll({ search, size: 50 }).pipe(
                map((page) => page.content.find((item) => item.id === student.id) ?? null),
                catchError(() => of(null))
            ),
            years: this.catalog.getAcademicYears().pipe(catchError(() => of([])))
        }).pipe(
            map(({ row, years }) =>
                row
                    ? {
                          ...student,
                          faculty_id: row.faculty_id,
                          faculty_name: row.faculty_name,
                          program_id: row.program_id,
                          program_name: row.program_name,
                          level_id: row.level_id,
                          level_name: row.level_name,
                          academic_year_id: row.academic_year_id,
                          academic_year_label: years.find((year) => year.id === row.academic_year_id)?.label
                      }
                    : student
            )
        );
    }

    /** Fiche de l'étudiant connecté (`GET /students/me`). */
    getMe(): Observable<Student> {
        return this.http.get<unknown>(`${this.baseUrl}/me`).pipe(map(normalizeStudent));
    }

    update(id: string, payload: StudentRequest): Observable<Student> {
        return this.http.put<unknown>(`${this.baseUrl}/${id}`, payload).pipe(map(normalizeStudent));
    }

    /**
     * Étudiants d'une promotion (année active). L'API n'expose pas les inscrits d'un cours :
     * ce sont ceux des promotions auxquelles le cours est enseigné.
     */
    getByProgramLevel(programLevelId: string, size = 100): Observable<PagedResponse<Student>> {
        return this.getAll({ programLevelId, page: 0, size });
    }
}
