import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { Table } from 'primeng/table';
import { of, throwError } from 'rxjs';

import { AuthService } from '@/app/core/auth/services/auth.service';
import { EXPORT_SERVICE, ExportService } from '@/app/shared/export/export.service';
import { isAdvancedFilter } from '@/app/shared/data-table/column.model';
import { TableExportDocument } from '@/app/shared/export/export-document.model';
import { DetailNavigationService } from '@/app/shared/navigation/detail-navigation.service';

import { CandidateListItem, CandidateResponse } from '../../models/candidate.model';
import { AdmissionAcademicReferenceService } from '../../services/admission-academic-reference.service';
import { CandidateService } from '../../services/candidate.service';
import { CandidateManagement, statusFilterRule } from './candidate-management';

describe('CandidateManagement', () => {
    let component: CandidateManagement;
    let fixture: ComponentFixture<CandidateManagement>;
    let candidateService: jasmine.SpyObj<CandidateService>;
    let academicReferenceService: jasmine.SpyObj<AdmissionAcademicReferenceService>;
    let exporter: jasmine.SpyObj<ExportService>;
    let router: Router;
    let granted: string[];

    const candidate = (id: string, first_name: string, last_name: string, status: CandidateListItem['status']): CandidateListItem => ({
        id,
        first_name,
        middle_name: '',
        last_name,
        gender: 'FEMALE',
        email: `${first_name.toLowerCase()}@example.com`,
        phone: '+243810000001',
        status,
        submitted_at: '2026-01-10T10:00:00Z',
        created_at: '2026-01-10T10:00:00Z'
    });
    const candidates: CandidateListItem[] = [
        candidate('c1', 'Ada', 'Lovelace', 'PENDING'),
        candidate('c2', 'Grace', 'Hopper', 'DRAFT'),
        { ...candidate('c3', 'Alan', 'Turing', 'VALIDATED'), gender: 'MALE' }
    ];

    // La faculté choisie est gardée dans la session : un test ne doit pas en filtrer un autre.
    afterEach(() => sessionStorage.removeItem('smartcampus.working-faculty'));

    beforeEach(async () => {
        sessionStorage.removeItem('smartcampus.working-faculty');
        granted = ['admission:candidate:read:all', 'admission:candidate:update:all'];
        exporter = jasmine.createSpyObj<ExportService>('ExportService', ['print', 'downloadPdf', 'downloadExcel']);
        candidateService = jasmine.createSpyObj<CandidateService>('CandidateService', ['getAll', 'validate']);
        academicReferenceService = jasmine.createSpyObj<AdmissionAcademicReferenceService>('AdmissionAcademicReferenceService', ['getFacultyOptions']);

        candidateService.getAll.and.returnValue(of({ content: candidates, page: 0, size: 1000, total_elements: 3, total_pages: 1 }));
        academicReferenceService.getFacultyOptions.and.returnValue(of([{ label: 'Sciences', value: 'fac-1' }]));

        await TestBed.configureTestingModule({
            imports: [CandidateManagement],
            providers: [
                provideRouter([]),
                { provide: CandidateService, useValue: candidateService },
                { provide: AdmissionAcademicReferenceService, useValue: academicReferenceService },
                { provide: EXPORT_SERVICE, useFactory: () => exporter },
                {
                    provide: AuthService,
                    useValue: {
                        getCurrentUser: () => ({
                            id: 'admin',
                            get authorities() {
                                return granted;
                            }
                        })
                    }
                },
                DetailNavigationService
            ]
        }).compileComponents();

        router = TestBed.inject(Router);
        spyOn(router, 'navigate').and.resolveTo(true);
        await create();
    });

    async function create(): Promise<void> {
        fixture = TestBed.createComponent(CandidateManagement);
        component = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
    }

    const element = () => fixture.nativeElement as HTMLElement;
    const messages = () => fixture.debugElement.injector.get(MessageService);
    const confirmation = () => fixture.debugElement.injector.get(ConfirmationService);

    it('should load the candidatures of the scope at once, with no title, counter nor « Nouvelle candidature »', () => {
        expect(candidateService.getAll).toHaveBeenCalledWith(jasmine.objectContaining({ page: 0, size: 1000 }));
        expect(component.candidates()).toEqual(candidates);
        expect(element().textContent).not.toContain('Liste des candidats');
        expect(element().textContent).not.toContain('candidature(s)');
        expect(element().textContent).not.toContain('Nouvelle candidature');
    });

    it('should offer a single refresh button', () => {
        expect(element().querySelectorAll('[aria-label^="Actualiser"]').length).toBe(1);
    });

    it('should clear the list and explain when loading fails', () => {
        spyOn(messages(), 'add');
        candidateService.getAll.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
        component.loadCandidates();
        expect(component.candidates()).toEqual([]);
        expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    });

    it('should search in the browser, without a new API call, and go back to page 1', () => {
        const table = fixture.debugElement.query(By.directive(Table)).componentInstance as Table;
        table.first = 10;
        component.list.query.set({ search: 'lovelace', filters: [], sort: null });
        fixture.detectChanges();
        expect(component.list.rows().map((row) => row.id)).toEqual(['c1']);
        expect(candidateService.getAll).toHaveBeenCalledTimes(1);
        expect(table.first).toBe(0);
    });

    it('should reload with the faculty chosen, never with a status', () => {
        candidateService.getAll.calls.reset();
        component.onFacultyChange('fac-1');
        expect(candidateService.getAll).toHaveBeenCalledWith(jasmine.objectContaining({ page: 0, facultyId: 'fac-1' }));
        expect(candidateService.getAll.calls.mostRecent().args[0]?.status).toBeUndefined();
    });

    it('should have no status select, and offer every column in the advanced filters', () => {
        expect(element().querySelector('[aria-label="Filtrer par statut"]')).toBeNull();
        expect(component.list.columns.filter((column) => isAdvancedFilter(column)).map((column) => column.label)).toEqual([
            'Candidat',
            'E-mail',
            'Téléphone',
            'Soumise le',
            'Statut',
            'Genre',
            'Créée le'
        ]);
    });

    it('should filter the status in the browser, by ticking values', () => {
        component.list.query.set({ search: '', filters: [{ key: 'status', operator: 'in', values: ['Brouillon', 'En attente'] }], sort: null });
        expect(component.list.rows().map((row) => row.id)).toEqual(['c1', 'c2']);
        expect(candidateService.getAll).toHaveBeenCalledTimes(1);
        expect(component.list.columns.find((column) => column.key === 'status')!.options!.map((option) => option.label)).toEqual([
            'Brouillon',
            'En attente',
            'Validée',
            'Rejetée',
            'Annulée'
        ]);
    });

    it('should filter the gender by ticking values', () => {
        component.list.query.set({ search: '', filters: [{ key: 'gender', operator: 'in', values: ['Masculin'] }], sort: null });
        expect(component.list.rows().map((row) => row.id)).toEqual(['c3']);
    });

    it('should turn an old « ?status= » link into a status filter', async () => {
        spyOnProperty(TestBed.inject(ActivatedRoute).snapshot, 'queryParamMap').and.returnValue(convertToParamMap({ status: 'PENDING' }));
        await create();
        expect(component.list.query().filters).toEqual([statusFilterRule('PENDING')]);
        expect(component.list.rows().map((row) => row.id)).toEqual(['c1']);
        expect(candidateService.getAll.calls.mostRecent().args[0]?.status).toBeUndefined();
    });

    it('should give the detail the displayed order, search included', () => {
        component.list.query.set({ search: 'hopper', filters: [], sort: null });
        fixture.detectChanges();
        expect(TestBed.inject(DetailNavigationService).getContext('admission.candidates')?.items).toEqual([{ id: 'c2', label: 'Grace Hopper' }]);
    });

    it('should open the dossier from the row and its button, but not from its checkbox', () => {
        const row = element().querySelector('tbody tr.clickable-row') as HTMLElement;
        (row.querySelector('td') as HTMLElement).click();
        expect(router.navigate).not.toHaveBeenCalledWith(['/admission/candidates', 'c1']);

        (row.querySelector('td[data-label]') as HTMLElement).click();
        expect(router.navigate).toHaveBeenCalledWith(['/admission/candidates', 'c1']);

        (router.navigate as jasmine.Spy).calls.reset();
        (row.querySelector('[aria-label="Ouvrir la candidature de Ada Lovelace"]') as HTMLElement).click();
        expect(router.navigate).toHaveBeenCalledOnceWith(['/admission/candidates', 'c1']);
    });

    it('should not display a submission date for draft applications', () => {
        const submitted = component.list.columns.find((column) => column.key === 'submitted')!;
        expect(component.list.cellText(submitted, candidates[1])).toBe('');
    });

    it('should print only the shown columns', () => {
        exporter.print.and.resolveTo();
        component.list.visibleKeys.set(['name']);
        fixture.detectChanges();
        (element().querySelector('[aria-label="Imprimer la liste"]') as HTMLElement).click();
        expect((exporter.print.calls.mostRecent().args[0] as TableExportDocument).columns.map((column) => column.label)).toEqual(['N°', 'Candidat']);
    });

    describe('sélection', () => {
        it('should keep the checkboxes but hide « Valider » without the right to update', async () => {
            granted = ['admission:candidate:read:all'];
            await create();
            component.selected.set([candidates[0]]);
            fixture.detectChanges();
            expect(element().querySelector('p-tablecheckbox')).not.toBeNull();
            expect(component.bulkActions()).toEqual([]);
            expect(element().textContent).toContain('1 candidature sélectionnée');
        });

        it('should offer « Valider » with the faculty right too', async () => {
            granted = ['admission:candidate:read:faculty', 'admission:candidate:update:faculty'];
            await create();
            expect(component.bulkActions().map((action) => action.label)).toEqual(['Valider']);
        });

        it('should print only the ticked rows in the displayed order', () => {
            exporter.downloadExcel.and.resolveTo();
            component.selected.set([candidates[2], candidates[0]]);
            fixture.detectChanges();
            expect(element().textContent).toContain('2 candidatures sélectionnées');
            (element().querySelector('[aria-label="Exporter la sélection en Excel (2)"]') as HTMLElement).click();
            const document = exporter.downloadExcel.calls.mostRecent().args[0] as TableExportDocument;
            expect(document.rows.map((row) => row[1])).toEqual(['Ada Lovelace', 'Alan Turing']);
        });

        it('should clear the selection when the search or the faculty changes', () => {
            component.selected.set([candidates[0]]);
            component.list.query.set({ search: 'ada', filters: [], sort: null });
            fixture.detectChanges();
            expect(component.selected()).toEqual([]);

            component.selected.set([candidates[0]]);
            component.onFacultyChange('fac-1');
            expect(component.selected()).toEqual([]);
        });
    });

    describe('validation groupée', () => {
        it('should validate only drafts and pending ones, after confirmation, then reload', async () => {
            candidateService.validate.and.returnValue(of({} as CandidateResponse));
            spyOn(messages(), 'add');
            let asked: Confirmation | undefined;
            spyOn(confirmation(), 'confirm').and.callFake((options: Confirmation) => ((asked = options), confirmation()));

            component.selected.set([...candidates]);
            component.confirmValidateSelected();
            expect(asked?.message).toBe(
                'Valider 2 candidatures : Ada Lovelace, Grace Hopper ? Chaque personne validée devient étudiante et reçoit un e-mail ; la validation ne peut pas être annulée. 1 candidature déjà traitée (validée, rejetée ou annulée) est ignorée.'
            );
            expect(candidateService.validate).not.toHaveBeenCalled();

            asked!.accept!();
            await fixture.whenStable();
            expect(candidateService.validate.calls.allArgs()).toEqual([['c1'], ['c2']]);
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', detail: '2 validées' }));
            expect(candidateService.getAll).toHaveBeenCalledTimes(2);
            expect(component.selected()).toEqual([]);
        });

        it('should not ask anything when no ticked candidature can be validated', () => {
            spyOn(messages(), 'add');
            spyOn(confirmation(), 'confirm');
            component.selected.set([candidates[2]]);
            component.confirmValidateSelected();
            expect(confirmation().confirm).not.toHaveBeenCalled();
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'info' }));
        });

        it('should report partial failures with the reason', async () => {
            candidateService.validate.and.callFake((id: string) =>
                id === 'c2' ? throwError(() => new HttpErrorResponse({ status: 409, error: {} })) : of({} as CandidateResponse)
            );
            spyOn(messages(), 'add');
            spyOn(confirmation(), 'confirm').and.callFake((options: Confirmation) => (options.accept!(), confirmation()));

            component.selected.set([candidates[0], candidates[1]]);
            component.confirmValidateSelected();
            await fixture.whenStable();
            expect(messages().add).toHaveBeenCalledWith(
                jasmine.objectContaining({ severity: 'warn', detail: '1 validée, 1 échec (Grace Hopper : Cette candidature est déjà validée.)' })
            );
        });
    });
});
