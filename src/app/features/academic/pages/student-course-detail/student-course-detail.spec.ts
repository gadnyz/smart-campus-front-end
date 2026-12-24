import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { CourseAssignment } from '../../models/course-assignment.model';
import { CourseAssignmentService } from '../../services/course-assignment.service';
import { CourseService } from '../../services/course.service';
import { ProfessorService } from '../../services/professor.service';
import { StudentCourseDetailPage, courseSpeakers } from './student-course-detail';

const assignment = (overrides: Partial<CourseAssignment>): CourseAssignment => ({
    id: 'a', course_id: 'c1', professor_id: 'p1', academic_year_id: 'y', assignment_type: 'LEAD_INSTRUCTOR', status: 'ACTIVE', ...overrides
});

describe('StudentCourseDetailPage', () => {
    const assignments = [
        assignment({ id: 'a2', professor_id: 'p2', assignment_type: 'CO_INSTRUCTOR', professor_first_name: 'Audrey', professor_last_name: 'Kasongo' }),
        assignment({ id: 'a1', professor_id: 'p1', professor_first_name: 'Antoine', professor_last_name: 'Bagula' }),
        assignment({ id: 'a3', professor_id: 'p3', status: 'INACTIVE', professor_last_name: 'Ancien' })
    ];
    const professors = [{ id: 'p1', first_name: 'Antoine', last_name: 'Bagula', professor_grade_code: 'PO' }];

    function setup(course: unknown, professorList$: unknown = of(professors)) {
        TestBed.configureTestingModule({
            imports: [StudentCourseDetailPage],
            providers: [
                provideRouter([]),
                { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'c1' }) } } },
                { provide: CourseService, useValue: { findById: () => of(course) } },
                { provide: CourseAssignmentService, useValue: { getByCourse: () => of(assignments) } },
                { provide: ProfessorService, useValue: { getAll: () => professorList$ } }
            ]
        });
        const fixture = TestBed.createComponent(StudentCourseDetailPage);
        fixture.detectChanges();
        return fixture.nativeElement as HTMLElement;
    }

    it('should list the active speakers, lead first, with the grade when known', () => {
        const map = new Map(professors.map((professor) => [professor.id, professor as never]));
        expect(courseSpeakers(assignments, map)).toEqual([
            { name: 'PO Antoine Bagula', role: 'Titulaire' },
            { name: 'Audrey Kasongo', role: 'Assistant' }
        ]);
    });

    it('should show the description and the speakers of the course', () => {
        const element = setup({ id: 'c1', code: 'MRI1361', name: 'Méthodes de recherche', description: 'Initiation à la recherche.', credits: 3 });
        expect(element.textContent).toContain('Initiation à la recherche.');
        expect(element.textContent).toContain('PO Antoine Bagula');
        expect(element.textContent).toContain('Titulaire');
        expect(element.textContent).not.toContain('Ancien');
    });

    it('should keep the names without grade when the directory is unavailable', () => {
        const element = setup({ id: 'c1', code: 'X', name: 'X', description: '', credits: 1 }, throwError(() => new Error('403')));
        expect(element.textContent).toContain('Antoine Bagula');
        expect(element.textContent).not.toContain('PO Antoine');
    });

    it('should say when the course is not in the promotion', () => {
        const element = setup(null);
        expect(element.textContent).toContain('ne fait pas partie de votre promotion');
    });
});
