import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@/environments/environment';
import { StudentPromotion, StudentPromotionService } from './student-promotion.service';

describe('StudentPromotionService', () => {
    let service: StudentPromotionService;
    let http: HttpTestingController;
    const url = `${environment.apiBaseUrl}/api/v1/timetables`;

    beforeEach(() => {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
        service = TestBed.inject(StudentPromotionService);
        http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => http.verify());

    it('should read the promotion from the first validated timetable, once', () => {
        let first: StudentPromotion | null | undefined;
        let second: StudentPromotion | null | undefined;
        service.mine().subscribe((value) => (first = value));
        service.mine().subscribe((value) => (second = value));

        const request = http.expectOne((r) => r.url === url);
        expect(request.request.params.get('status')).toBe('VALIDATED');
        request.flush({
            content: [{ id: 't1', program_level_id: 'pl-si-l3', program_name: 'Systèmes informatiques', program_level_name: 'L3', faculty_name: 'FSI' }],
            page: 0, size: 1, total_elements: 1, total_pages: 1
        });

        expect(first).toEqual({ programLevelId: 'pl-si-l3', programName: 'Systèmes informatiques', levelName: 'L3', facultyName: 'FSI' });
        expect(second).toEqual(first);
    });

    it('should give null without any timetable or on error', () => {
        let result: StudentPromotion | null | undefined;
        service.mine().subscribe((value) => (result = value));
        http.expectOne((r) => r.url === url).flush('boom', { status: 500, statusText: 'Error' });
        expect(result).toBeNull();
    });
});
