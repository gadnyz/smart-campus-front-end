import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@/environments/environment';
import { Student } from '../models/student.model';
import { StudentService } from './student.service';

describe('StudentService', () => {
    let service: StudentService;
    let httpTesting: HttpTestingController;
    const student: Student = {
        id: 'st-1',
        first_name: 'Ada',
        last_name: 'Lovelace',
        matricule: 'FST-001',
        program_name: 'Génie Logiciel',
        level_code: 'L1'
    };
    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [provideHttpClient(), provideHttpClientTesting()]
        });
        service = TestBed.inject(StudentService);
        httpTesting = TestBed.inject(HttpTestingController);
    });

    afterEach(() => {
        httpTesting.verify();
    });

    it('should list students with the filters of the API only, in snake_case', () => {
        let total = 0;
        service
            .getAll({ page: 1, size: 10, facultyId: 'fac-1', programId: 'p-1', programLevelId: 'pl-1', search: ' Lov ' })
            .subscribe((response) => (total = response.total_elements));

        const request = httpTesting.expectOne((httpRequest) => httpRequest.url === `${environment.apiBaseUrl}/api/v1/students`);
        expect(request.request.params.keys().sort()).toEqual(['faculty_id', 'page', 'program_id', 'program_level_id', 'search', 'size']);
        expect(request.request.params.get('program_level_id')).toBe('pl-1');
        expect(request.request.params.get('search')).toBe('Lov');
        request.flush({ content: [student], page: 1, size: 10, total_elements: 11, total_pages: 2 });
        expect(total).toBe(11);
    });

    it('should list the students of a promotion', () => {
        let names: (string | undefined)[] = [];
        service.getByProgramLevel('pl-1').subscribe((page) => (names = page.content.map((item) => item.last_name)));

        const request = httpTesting.expectOne((httpRequest) => httpRequest.url === `${environment.apiBaseUrl}/api/v1/students`);
        expect(request.request.params.get('program_level_id')).toBe('pl-1');
        expect(request.request.params.get('size')).toBe('100');
        request.flush({ content: [{ ...student, program_level_id: 'pl-1', level_name: 'Licence 1' }], page: 0, size: 100, total_elements: 1, total_pages: 1 });
        expect(names).toEqual(['Lovelace']);
    });

    it('should load a student by id', () => {
        let result: Student | undefined;
        service.getById('st-1').subscribe((loaded) => (result = loaded));

        const request = httpTesting.expectOne(`${environment.apiBaseUrl}/api/v1/students/st-1`);
        expect(request.request.method).toBe('GET');
        request.flush({
            ...student,
            faculty: { id: 'fac-1', name: 'Sciences informatiques' }
        });
        expect(result?.faculty_id).toBe('fac-1');
        expect(result?.faculty_name).toBe('Sciences informatiques');
    });

    it('should update a student with PUT', () => {
        let result: Student | undefined;
        service.update('st-1', { first_name: 'Ada', last_name: 'Lovelace', nationality: 'Zambienne' }).subscribe((updated) => {
            result = updated;
        });

        const request = httpTesting.expectOne(`${environment.apiBaseUrl}/api/v1/students/st-1`);
        expect(request.request.method).toBe('PUT');
        expect(request.request.body.nationality).toBe('Zambienne');
        request.flush({ ...student, nationality: 'Zambienne' });
        expect(result?.nationality).toBe('Zambienne');
    });

    it('should complete the detail with the enrollment of the listing and the year label', () => {
        let result: Student | undefined;
        service.getDetail('st-1').subscribe((value) => (result = value));

        httpTesting.expectOne(`${environment.apiBaseUrl}/api/v1/students/st-1`).flush({ id: 'st-1', matricule: 'FSI/2027/0002', last_name: 'KABONGO' });
        const listing = httpTesting.expectOne((r) => r.url === `${environment.apiBaseUrl}/api/v1/students`);
        expect(listing.request.params.get('search')).toBe('FSI/2027/0002');
        listing.flush({
            content: [
                { id: 'other', faculty_name: 'Autre' },
                { id: 'st-1', faculty_id: 'fac-1', faculty_name: 'FSI', program_id: 'p-1', program_name: 'Tronc commun', program_level_id: 'pl-1', level_name: 'Licence 1', academic_year_id: 'y-1' }
            ],
            page: 0, size: 50, total_elements: 2, total_pages: 1
        });
        httpTesting.expectOne((r) => r.url === `${environment.apiBaseUrl}/api/v1/academic-years`).flush({ content: [{ id: 'y-1', label: '2026-2027' }] });

        expect(result).toEqual(jasmine.objectContaining({
            faculty_name: 'FSI', program_name: 'Tronc commun', level_id: 'pl-1', level_name: 'Licence 1', academic_year_label: '2026-2027'
        }));
    });

    it('should keep the detail as is when the student is not in the listing', () => {
        let result: Student | undefined;
        service.getDetail('st-1').subscribe((value) => (result = value));

        httpTesting.expectOne(`${environment.apiBaseUrl}/api/v1/students/st-1`).flush({ id: 'st-1', matricule: 'X' });
        httpTesting.expectOne((r) => r.url === `${environment.apiBaseUrl}/api/v1/students`).flush({ content: [], page: 0, size: 50, total_elements: 0, total_pages: 0 });
        httpTesting.expectOne((r) => r.url === `${environment.apiBaseUrl}/api/v1/academic-years`).flush({ content: [] });

        expect(result?.id).toBe('st-1');
        expect(result?.faculty_name).toBeUndefined();
    });
});
