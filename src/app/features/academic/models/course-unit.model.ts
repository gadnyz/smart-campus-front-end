export type KnowledgeSkillsBloc = 'FONDAMENTAL' | 'DEVELOPMENT' | 'CROSS_FUNCTIONAL';

/**
 * Une UE dans le curriculum d'une promotion (`ProgramLevelCourseUnitResponse`) : c'est la
 * forme des listes par promotion. Le bloc dépend de la promotion, une même UE pouvant figurer
 * dans plusieurs curricula (tronc commun).
 */
export interface CourseUnit {
    id: string;
    code: string;
    faculty_id?: string;
    program_level_id: string;
    knowledge_skills_bloc: KnowledgeSkillsBloc;
    /** Cours de l'UE pour cette promotion, avec leurs crédits ; absent des anciennes réponses. */
    courses?: CourseUnitCourse[];
    created_at?: string;
    updated_at?: string;
}

/** La place d'une UE dans le curriculum d'une promotion (`CurriculumEntryResponse`). */
export interface CurriculumEntry {
    program_level_id: string;
    knowledge_skills_bloc: KnowledgeSkillsBloc;
}

/** Une UE et toutes les promotions où elle figure (`CourseUnitResponse`). */
export interface CourseUnitDetail {
    id: string;
    code: string;
    faculty_id: string;
    curriculum: CurriculumEntry[];
    created_at?: string;
    updated_at?: string;
}

/**
 * `POST /course-units` : l'UE entre au catalogue d'une faculté. Son inscription dans une
 * promotion, avec son bloc, se fait ensuite (`addToCurriculum`).
 */
export interface CreateCourseUnitRequest {
    code: string;
    faculty_id: string;
}

/** Filtres du catalogue des UE d'une faculté (`GET /course-units`). */
export interface CourseUnitQuery {
    facultyId?: string | null;
    search?: string | null;
    page?: number;
    size?: number;
    sort?: string[];
}

/** `PUT /course-units/{id}` : seul le code ; le bloc se change par promotion. */
export interface UpdateCourseUnitRequest {
    code: string;
}

/** Un cours d'une UE dans le curriculum d'une promotion, avec ses crédits là (`CurriculumCourseResponse`). */
export interface CourseUnitCourse {
    course_id: string;
    code: string;
    name: string;
    credits: number;
}

/** `POST /course-units/{id}/program-levels/{pl}/courses` : crédits du cours par défaut s'ils sont omis. */
export interface AttachCourseRequest {
    course_id: string;
    credits?: number;
}

export const UE_BLOC_OPTIONS: { label: string; value: KnowledgeSkillsBloc }[] = [
    { label: 'Fondamental', value: 'FONDAMENTAL' },
    { label: 'Développement', value: 'DEVELOPMENT' },
    { label: 'Transversal', value: 'CROSS_FUNCTIONAL' }
];

export function blocLabel(bloc: string | null | undefined): string {
    return UE_BLOC_OPTIONS.find((item) => item.value === bloc)?.label ?? (bloc || '—');
}
