import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { Table } from 'primeng/table';
import { of, throwError } from 'rxjs';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { EXPORT_SERVICE, ExportService } from '@/app/shared/export/export.service';
import { TableExportDocument } from '@/app/shared/export/export-document.model';
import { AcademicYear, academicYearLabel } from '../../../models/academic-year.model';
import { AcademicCatalogService } from '../../../services/academic-catalog.service';
import { AcademicYearService } from '../../../services/academic-year.service';
import { AcademicYearsPage } from './academic-years';

describe('AcademicYearsPage — libellé de l’année', () => {
    let fixture: ComponentFixture<AcademicYearsPage>;
    let page: AcademicYearsPage;

    beforeEach(async () => {
        const years = jasmine.createSpyObj<AcademicYearService>('AcademicYearService', ['getAll', 'getCurrent', 'create', 'activate', 'close']);
        years.getAll.and.returnValue(of([]));
        years.getCurrent.and.returnValue(of({ id: 'y-1', label: '2026-2027', start_date: '2026-10-15', end_date: '2027-10-14', status: 'ACTIVE' }));
        await TestBed.configureTestingModule({
            imports: [AcademicYearsPage],
            providers: [
                provideRouter([]),
                { provide: AcademicYearService, useValue: years },
                { provide: AcademicCatalogService, useValue: jasmine.createSpyObj('AcademicCatalogService', ['invalidateAcademicYears']) },
                { provide: PermissionService, useValue: { hasAnyPermission: () => true, canAccess: () => true } }
            ]
        }).compileComponents();
        fixture = TestBed.createComponent(AcademicYearsPage);
        page = fixture.componentInstance;
        fixture.detectChanges();
        page.openCreateDialog();
    });

    it('should build the label from the years of the dates', () => {
        expect(academicYearLabel(new Date(2026, 9, 15), new Date(2027, 9, 14))).toBe('2026-2027');
        expect(academicYearLabel(null, new Date(2027, 9, 14))).toBe('');
    });

    it('should suggest the label while the user has not changed it', () => {
        page.createForm.patchValue({ start_date: new Date(2026, 9, 15), end_date: new Date(2027, 9, 14) });
        expect(page.createForm.controls.label.value).toBe('2026-2027');

        page.createForm.patchValue({ end_date: new Date(2028, 9, 14) });
        expect(page.createForm.controls.label.value).toBe('2026-2028');
    });

    it('should refuse a label that contradicts the dates, like 2026-2026', () => {
        page.createForm.patchValue({ start_date: new Date(2026, 9, 15), end_date: new Date(2027, 9, 14) });
        page.createForm.controls.label.setValue('2026-2026');

        expect(page.createForm.errors?.['labelMismatch']).toBe('2026-2027');
        expect(page.createForm.valid).toBeFalse();
    });
});

describe('AcademicYearsPage — liste', () => {
    let fixture: ComponentFixture<AcademicYearsPage>;
    let page: AcademicYearsPage;
    let service: jasmine.SpyObj<AcademicYearService>;
    let catalog: jasmine.SpyObj<AcademicCatalogService>;
    let exporter: jasmine.SpyObj<ExportService>;
    let canUpdate: boolean;

    const years: AcademicYear[] = [
        { id: 'y-1', label: '2025-2026', start_date: '2025-10-15T00:00:00Z', end_date: '2026-10-14T00:00:00Z', status: 'CLOSED' },
        { id: 'y-3', label: '2027-2028', start_date: '2027-10-15T00:00:00Z', end_date: '2028-10-14T00:00:00Z', status: 'PLANNING' },
        { id: 'y-2', label: '2026-2027', start_date: '2026-10-15T00:00:00Z', end_date: '2027-10-14T00:00:00Z', status: 'ACTIVE' }
    ];

    beforeEach(async () => {
        canUpdate = true;
        service = jasmine.createSpyObj<AcademicYearService>('AcademicYearService', ['getAll', 'getCurrent', 'create', 'activate', 'close']);
        service.getAll.and.returnValue(of(years));
        service.getCurrent.and.returnValue(of(years[2]));
        catalog = jasmine.createSpyObj<AcademicCatalogService>('AcademicCatalogService', ['invalidateAcademicYears']);
        exporter = jasmine.createSpyObj<ExportService>('ExportService', ['print', 'downloadPdf', 'downloadExcel']);
        await TestBed.configureTestingModule({
            imports: [AcademicYearsPage],
            providers: [
                provideRouter([]),
                { provide: AcademicYearService, useValue: service },
                { provide: AcademicCatalogService, useValue: catalog },
                { provide: EXPORT_SERVICE, useFactory: () => exporter },
                { provide: PermissionService, useValue: { hasAnyPermission: () => canUpdate, canAccess: () => canUpdate } }
            ]
        }).compileComponents();
        await create();
    });

    async function create(): Promise<void> {
        fixture = TestBed.createComponent(AcademicYearsPage);
        page = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
    }

    const element = () => fixture.nativeElement as HTMLElement;

    it('should list the most recent year first, with no title above the table', () => {
        expect(page.list.rows().map((year) => year.label)).toEqual(['2027-2028', '2026-2027', '2025-2026']);
        expect(element().textContent).not.toContain('Liste des années');
    });

    it('should show the statuses in French, « En préparation » included', () => {
        expect(page.statusLabel('PLANNING')).toBe('En préparation');
        expect(element().textContent).toContain('En préparation');
        expect(element().textContent).not.toContain('PLANNING');
        const status = page.list.columns.find((column) => column.key === 'status')!;
        expect(page.list.cellText(status, years[1])).toBe('En préparation');
    });

    it('should clear the list and explain when loading fails', () => {
        const messages = fixture.debugElement.injector.get(MessageService);
        spyOn(messages, 'add');
        service.getAll.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
        page.load();
        expect(page.years()).toEqual([]);
        expect(messages.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    });

    it('should filter the status in the browser and go back to page 1', () => {
        const table = fixture.debugElement.query(By.directive(Table)).componentInstance as Table;
        table.first = 10;
        page.list.query.set({ search: '', filters: [{ key: 'status', operator: 'in', values: ['En préparation'] }], sort: null });
        fixture.detectChanges();
        expect(page.list.rows().map((year) => year.id)).toEqual(['y-3']);
        expect(service.getAll).toHaveBeenCalledTimes(1);
        expect(table.first).toBe(0);
    });

    it('should name the year on the Activer and Clôturer buttons, and hide them without the right to update', async () => {
        expect(element().querySelector('[aria-label="Activer l’année 2027-2028"]')).not.toBeNull();
        expect(element().querySelector('[aria-label="Clôturer l’année 2026-2027"]')).not.toBeNull();
        expect(element().querySelector('[aria-label^="Supprimer"]')).toBeNull();
        expect(element().querySelector('[aria-label^="Dupliquer"]')).toBeNull();

        canUpdate = false;
        await create();
        expect(element().querySelector('[aria-label^="Activer"]')).toBeNull();
    });

    it('should create the year with API dates, then reload the sorted list', () => {
        service.create.and.returnValue(of({ ...years[1], id: 'y-4', label: '2028-2029' }));
        page.openCreateDialog();
        page.createForm.setValue({ label: ' 2028-2029 ', start_date: new Date(2028, 9, 15), end_date: new Date(2029, 9, 14) });
        page.submitCreate();
        expect(service.create).toHaveBeenCalledWith({ label: '2028-2029', start_date: '2028-10-15T00:00:00Z', end_date: '2029-10-14T00:00:00Z' });
        expect(catalog.invalidateAcademicYears).toHaveBeenCalled();
        expect(service.getAll).toHaveBeenCalledTimes(2);
    });

    it('should have no import, and print only the shown columns', () => {
        exporter.print.and.resolveTo();
        expect(element().querySelector('[aria-label^="Importer"]')).toBeNull();
        page.list.visibleKeys.set(['label']);
        fixture.detectChanges();
        (element().querySelector('[aria-label="Imprimer la liste"]') as HTMLElement).click();
        expect((exporter.print.calls.mostRecent().args[0] as TableExportDocument).columns.map((column) => column.label)).toEqual(['N°', 'Libellé']);
    });

    describe('sélection', () => {
        it('should offer checkboxes with no grouped action, and print only the ticked rows in the displayed order', () => {
            exporter.downloadExcel.and.resolveTo();
            page.selected.set([years[0], years[1]]);
            fixture.detectChanges();
            expect(element().textContent).toContain('2 années sélectionnées');
            expect(element().textContent).toContain('Désélectionner');
            (element().querySelector('[aria-label="Exporter la sélection en Excel (2)"]') as HTMLElement).click();
            const document = exporter.downloadExcel.calls.mostRecent().args[0] as TableExportDocument;
            expect(document.rows.map((row) => row[1])).toEqual(['2027-2028', '2025-2026']);
        });

        it('should clear the selection when the search changes', () => {
            page.selected.set([years[0]]);
            page.list.query.set({ search: '2026', filters: [], sort: null });
            fixture.detectChanges();
            expect(page.selected()).toEqual([]);
        });
    });
});
