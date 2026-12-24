import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of } from 'rxjs';
import { ContentSubtopbar } from '@/app/shared/ui/content-subtopbar/content-subtopbar';
import { Course } from '../../models/course.model';
import { CourseAssignment } from '../../models/course-assignment.model';
import { Professor } from '../../models/professor.model';
import { CourseAssignmentService } from '../../services/course-assignment.service';
import { CourseService } from '../../services/course.service';
import { ProfessorService } from '../../services/professor.service';

export interface CourseSpeaker {
    name: string;
    role: string;
}

/** « PO Antoine Bagula » : le grade de l'annuaire, sinon le nom de l'affectation seul. */
function speakerName(assignment: CourseAssignment, professors: ReadonlyMap<string, Professor>): string {
    const professor = professors.get(assignment.professor_id);
    if (professor) {
        return [professor.professor_grade_code, professor.first_name, professor.last_name].filter(Boolean).join(' ');
    }
    return assignment.professor_name || [assignment.professor_first_name, assignment.professor_last_name].filter(Boolean).join(' ') || 'Enseignant';
}

/** Les intervenants actifs du cours : le titulaire d'abord, puis les assistants, par nom. */
export function courseSpeakers(assignments: readonly CourseAssignment[], professors: ReadonlyMap<string, Professor>): CourseSpeaker[] {
    return assignments
        .filter((assignment) => assignment.status !== 'INACTIVE')
        .map((assignment) => ({
            lead: assignment.assignment_type === 'LEAD_INSTRUCTOR',
            name: speakerName(assignment, professors),
            lastName: professors.get(assignment.professor_id)?.last_name ?? assignment.professor_last_name ?? ''
        }))
        .sort((a, b) => Number(b.lead) - Number(a.lead) || a.lastName.localeCompare(b.lastName, 'fr'))
        .map(({ lead, name }) => ({ name, role: lead ? 'Titulaire' : 'Assistant' }));
}

/**
 * Fiche d'un cours pour l'étudiant, en lecture seule : sa description et les personnes qui y
 * interviennent. Le cours est cherché parmi ceux de sa promotion : un autre reste introuvable.
 */
@Component({
    selector: 'app-student-course-detail',
    standalone: true,
    imports: [ContentSubtopbar, RouterLink],
    templateUrl: './student-course-detail.html',
    styleUrl: './student-course-detail.scss',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class StudentCourseDetailPage implements OnInit {
    private readonly route = inject(ActivatedRoute);
    private readonly courseService = inject(CourseService);
    private readonly assignmentService = inject(CourseAssignmentService);
    private readonly professorService = inject(ProfessorService);
    private readonly destroyRef = inject(DestroyRef);

    readonly loading = signal(true);
    readonly failed = signal(false);
    readonly course = signal<Course | null>(null);
    readonly speakers = signal<CourseSpeaker[]>([]);

    ngOnInit(): void {
        const id = this.route.snapshot.paramMap.get('id') ?? '';
        forkJoin({
            course: this.courseService.findById(id),
            assignments: this.assignmentService.getByCourse(id).pipe(catchError(() => of([] as CourseAssignment[]))),
            // Sans l'annuaire, les noms restent affichés sans grade.
            professors: this.professorService.getAll().pipe(
                map((professors) => new Map(professors.map((professor) => [professor.id, professor]))),
                catchError(() => of(new Map<string, Professor>()))
            )
        })
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: ({ course, assignments, professors }) => {
                    this.course.set(course);
                    this.speakers.set(courseSpeakers(assignments, professors));
                    this.loading.set(false);
                },
                error: () => {
                    this.failed.set(true);
                    this.loading.set(false);
                }
            });
    }
}
