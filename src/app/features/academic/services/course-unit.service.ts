import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, expand, reduce } from 'rxjs';
import { environment } from '@/environments/environment';
import { toApiParams } from '@/app/shared/http/api-params';
import { PagedResponse } from '../models/academic-reference.model';
import {
    AttachCourseRequest,
    CourseUnit,
    CourseUnitCourse,
    CourseUnitDetail,
    CourseUnitQuery,
    CreateCourseUnitRequest,
    CurriculumEntry,
    KnowledgeSkillsBloc,
    UpdateCourseUnitRequest
} from '../models/course-unit.model';

/** Plafond de l'API : au plus 100 UE par page. */
const MAX_PAGE_SIZE = 100;

@Injectable({ providedIn: 'root' })
export class CourseUnitService {
    private readonly http = inject(HttpClient);
    private readonly baseUrl = `${environment.apiBaseUrl}/api/v1/course-units`;

    /** Catalogue des UE, filtré par faculté et par début de code. */
    list(query: CourseUnitQuery = {}): Observable<PagedResponse<CourseUnitDetail>> {
        return this.http.get<PagedResponse<CourseUnitDetail>>(this.baseUrl, {
            params: toApiParams({
                faculty_id: query.facultyId,
                search: query.search,
                page: query.page ?? 0,
                size: query.size ?? 20,
                sort: query.sort ?? []
            })
        });
    }

    /** Tout le catalogue d'une faculté, page après page, trié par code. */
    getCatalogue(facultyId: string): Observable<CourseUnitDetail[]> {
        const fetch = (page: number) => this.list({ facultyId, page, size: MAX_PAGE_SIZE, sort: ['code,asc'] });
        return fetch(0).pipe(
            expand((current) => (current.page + 1 < current.total_pages ? fetch(current.page + 1) : EMPTY)),
            reduce((all, page) => [...all, ...page.content], [] as CourseUnitDetail[])
        );
    }

    /** Curriculum d'une promotion, avec les cours de chaque UE ; éventuellement filtré sur un bloc. */
    getByProgramLevel(programLevelId: string, knowledgeSkillsBloc?: KnowledgeSkillsBloc): Observable<CourseUnit[]> {
        return this.http.get<CourseUnit[]>(`${this.baseUrl}/program-level/${programLevelId}`, {
            params: toApiParams({ knowledge_skills_bloc: knowledgeSkillsBloc })
        });
    }

    getById(id: string): Observable<CourseUnitDetail> {
        return this.http.get<CourseUnitDetail>(`${this.baseUrl}/${id}`);
    }

    create(payload: CreateCourseUnitRequest): Observable<CourseUnitDetail> {
        return this.http.post<CourseUnitDetail>(this.baseUrl, payload);
    }

    update(id: string, payload: UpdateCourseUnitRequest): Observable<CourseUnitDetail> {
        return this.http.put<CourseUnitDetail>(`${this.baseUrl}/${id}`, payload);
    }

    /** 409 si l'un de ses cours a encore des séances à venir. */
    delete(id: string): Observable<void> {
        return this.http.delete<void>(`${this.baseUrl}/${id}`);
    }

    /** Inscrit l'UE dans le curriculum d'une autre promotion de sa faculté (tronc commun), avec son bloc. */
    addToCurriculum(id: string, programLevelId: string, knowledgeSkillsBloc: KnowledgeSkillsBloc): Observable<CurriculumEntry> {
        return this.http.post<CurriculumEntry>(`${this.baseUrl}/${id}/program-levels/${programLevelId}`, { knowledge_skills_bloc: knowledgeSkillsBloc });
    }

    /** Retire l'UE d'une promotion ; 409 si l'un de ses cours y a encore des séances à venir. */
    removeFromCurriculum(id: string, programLevelId: string): Observable<void> {
        return this.http.delete<void>(`${this.baseUrl}/${id}/program-levels/${programLevelId}`);
    }

    /** Change le bloc de l'UE pour une promotion de son curriculum. */
    changeBloc(id: string, programLevelId: string, knowledgeSkillsBloc: KnowledgeSkillsBloc): Observable<CurriculumEntry> {
        return this.http.put<CurriculumEntry>(`${this.baseUrl}/${id}/program-levels/${programLevelId}`, {
            knowledge_skills_bloc: knowledgeSkillsBloc
        });
    }

    /** Cours de l'UE dans le curriculum d'une promotion, avec leurs crédits là. */
    getCourses(id: string, programLevelId: string): Observable<CourseUnitCourse[]> {
        return this.http.get<CourseUnitCourse[]>(`${this.baseUrl}/${id}/program-levels/${programLevelId}/courses`);
    }

    /** Rattache un cours de la faculté à l'UE, pour une promotion de son curriculum. */
    attachCourse(id: string, programLevelId: string, payload: AttachCourseRequest): Observable<CourseUnitCourse> {
        return this.http.post<CourseUnitCourse>(`${this.baseUrl}/${id}/program-levels/${programLevelId}/courses`, payload);
    }

    /** 409 si le cours a encore des séances à venir dans cette promotion. */
    detachCourse(id: string, programLevelId: string, courseId: string): Observable<void> {
        return this.http.delete<void>(`${this.baseUrl}/${id}/program-levels/${programLevelId}/courses/${courseId}`);
    }
}
