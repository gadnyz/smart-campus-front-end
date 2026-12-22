import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { CourseService } from '../../services/course.service';
import { StudentCoursesPage } from './student-courses';

describe('StudentCoursesPage', () => {
    function setup(courses$ = of([
        { id: 'c2', code: 'RIF1241', name: 'Réseaux', description: '', credits: 4 },
        { id: 'c1', code: 'ALG1111', name: 'Algèbre', description: '', credits: 3 }
    ])) {
        const courseService = jasmine.createSpyObj<CourseService>('CourseService', ['getAll']);
        courseService.getAll.and.returnValue(courses$);
        TestBed.configureTestingModule({
            imports: [StudentCoursesPage],
            providers: [provideRouter([]), { provide: CourseService, useValue: courseService }]
        });
        const fixture = TestBed.createComponent(StudentCoursesPage);
        fixture.detectChanges();
        return fixture.nativeElement as HTMLElement;
    }

    it('should list every course of the promotion by name, each opening its sheet', () => {
        const element = setup();
        const links = Array.from(element.querySelectorAll<HTMLAnchorElement>('.student-courses__item'));
        expect(links.map((link) => link.querySelector('.student-courses__name')?.textContent)).toEqual(['Algèbre', 'Réseaux']);
        expect(links[0].getAttribute('href')).toContain('c1');
        expect(element.textContent).not.toContain('UE');
    });

    it('should say when the courses cannot be loaded', () => {
        const element = setup(throwError(() => new Error('boom')));
        expect(element.textContent).toContain('Impossible de charger vos cours');
    });
});
