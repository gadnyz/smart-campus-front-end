import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { Table } from 'primeng/table';
import { of, throwError } from 'rxjs';
import { AuthService } from '@/app/core/auth/services/auth.service';
import { EXPORT_SERVICE, ExportService } from '@/app/shared/export/export.service';
import { TableExportDocument } from '@/app/shared/export/export-document.model';
import { Level } from '../../../models/level.model';
import { AcademicCatalogService } from '../../../services/academic-catalog.service';
import { LevelService } from '../../../services/level.service';
import { LevelsPage } from './levels';

describe('LevelsPage (Paramètres › Niveaux)', () => {
    let fixture: ComponentFixture<LevelsPage>;
    let component: LevelsPage;
    let levelService: jasmine.SpyObj<LevelService>;
    let catalog: jasmine.SpyObj<AcademicCatalogService>;
    let exporter: jasmine.SpyObj<ExportService>;
    let granted: string[];

    const levels: Level[] = [
        { id: 'l-2', code: 'L2', name: 'Licence 2', level_order: 2 },
        { id: 'l-1', code: 'L1', name: 'Licence 1', level_order: 1 },
        { id: 'l-0', code: 'PREP', name: 'Préparatoire', level_order: 1 }
    ];

    beforeEach(async () => {
        granted = ['academic:level:read:all', 'academic:level:create:all', 'academic:level:update:all', 'academic:level:delete:all'];
        exporter = jasmine.createSpyObj<ExportService>('ExportService', ['print', 'downloadPdf', 'downloadExcel']);
        levelService = jasmine.createSpyObj<LevelService>('LevelService', ['getAll', 'create', 'update', 'delete']);
        levelService.getAll.and.returnValue(of(levels));
        catalog = jasmine.createSpyObj<AcademicCatalogService>('AcademicCatalogService', ['invalidateLevels']);

        await TestBed.configureTestingModule({
            imports: [LevelsPage],
            providers: [
                provideRouter([]),
                { provide: LevelService, useValue: levelService },
                { provide: AcademicCatalogService, useValue: catalog },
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
                }
            ]
        }).compileComponents();
        await create();
    });

    async function create(): Promise<void> {
        fixture = TestBed.createComponent(LevelsPage);
        component = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
    }

    const element = () => fixture.nativeElement as HTMLElement;
    const messages = () => fixture.debugElement.injector.get(MessageService);
    const confirmation = () => fixture.debugElement.injector.get(ConfirmationService);

    it('should load the levels sorted by order then code, with no title above the table', () => {
        expect(component.list.rows().map((level) => level.code)).toEqual(['L1', 'PREP', 'L2']);
        expect(element().textContent).not.toContain('Liste des niveaux');
    });

    it('should clear the list and explain when loading fails', () => {
        spyOn(messages(), 'add');
        levelService.getAll.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
        component.load();
        expect(component.levels()).toEqual([]);
        expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    });

    it('should search in the browser, without a new API call, and go back to page 1', () => {
        const table = fixture.debugElement.query(By.directive(Table)).componentInstance as Table;
        table.first = 10;
        component.list.query.set({ search: 'prépa', filters: [], sort: null });
        fixture.detectChanges();
        expect(component.list.rows().map((level) => level.id)).toEqual(['l-0']);
        expect(levelService.getAll).toHaveBeenCalledTimes(1);
        expect(table.first).toBe(0);
    });

    it('should filter on the order with the advanced filters', () => {
        component.list.query.set({ search: '', filters: [{ key: 'order', operator: 'gte', value: 2 }], sort: null });
        expect(component.list.rows().map((level) => level.code)).toEqual(['L2']);
    });

    it('should print only the shown columns', () => {
        exporter.print.and.resolveTo();
        component.list.visibleKeys.set(['code']);
        fixture.detectChanges();
        (element().querySelector('[aria-label="Imprimer la liste"]') as HTMLElement).click();
        expect((exporter.print.calls.mostRecent().args[0] as TableExportDocument).columns.map((column) => column.label)).toEqual(['N°', 'Code']);
    });

    it('should hide the row buttons and the import without the matching permissions', async () => {
        granted = ['academic:level:read:all'];
        await create();
        expect(element().querySelector('[aria-label^="Dupliquer"]')).toBeNull();
        expect(element().querySelector('[aria-label^="Modifier"]')).toBeNull();
        expect(element().querySelector('[aria-label^="Supprimer"]')).toBeNull();
        expect(component.importConfig()).toBeNull();
    });

    describe('création et modification', () => {
        it('should not send an invalid form', () => {
            component.openCreateDialog();
            component.form.patchValue({ order: 0 });
            component.submit();
            expect(levelService.create).not.toHaveBeenCalled();
            expect(component.isInvalid('code')).toBeTrue();
            expect(component.isInvalid('order')).toBeTrue();
        });

        it('should create a trimmed level, invalidate the catalogue, then reload', () => {
            levelService.create.and.returnValue(of(levels[0]));
            component.openCreateDialog();
            component.form.setValue({ code: ' M1 ', name: 'Master 1 ', order: 6 });
            component.submit();
            expect(levelService.create).toHaveBeenCalledWith({ code: 'M1', name: 'Master 1', order: 6 });
            expect(levelService.update).not.toHaveBeenCalled();
            expect(catalog.invalidateLevels).toHaveBeenCalled();
            expect(levelService.getAll).toHaveBeenCalledTimes(2);
        });

        it('should update the edited level instead of creating a new one', () => {
            levelService.update.and.returnValue(of(levels[1]));
            component.openEditDialog(levels[1]);
            expect(component.dialogTitle()).toBe('Modifier le niveau');
            component.form.patchValue({ name: 'Licence un' });
            component.submit();
            expect(levelService.update).toHaveBeenCalledWith('l-1', { code: 'L1', name: 'Licence un', order: 1 });
            expect(levelService.create).not.toHaveBeenCalled();
        });

        it('should explain a duplicate code without server detail', () => {
            spyOn(messages(), 'add');
            levelService.create.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: {} })));
            component.openCreateDialog();
            component.form.setValue({ code: 'L1', name: 'Autre', order: 1 });
            component.submit();
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ detail: 'Ce code de niveau existe déjà.' }));
        });

        it('should delete a level only after confirmation', () => {
            levelService.delete.and.returnValue(of(undefined));
            spyOn(confirmation(), 'confirm');
            component.confirmDelete(levels[1]);
            expect(levelService.delete).not.toHaveBeenCalled();
        });
    });

    describe('import', () => {
        it('should create a level per line, with a whole order of at least 1', async () => {
            levelService.create.and.returnValue(of(levels[0]));
            const config = component.importConfig()!;
            expect(config.columns.filter((column) => column.import?.required).map((column) => column.label)).toEqual(['Code', 'Nom', 'Ordre']);
            const order = config.columns.find((column) => column.key === 'order')!.import!.parse!;
            expect(order('0')).toEqual(jasmine.objectContaining({ error: jasmine.any(String) }));
            expect(order('1.5')).toEqual(jasmine.objectContaining({ error: jasmine.any(String) }));
            expect(order('3')).toEqual({ value: 3 });

            await config.save({ code: ' M2 ', name: 'Master 2', order: 7 });
            expect(levelService.create).toHaveBeenCalledWith({ code: 'M2', name: 'Master 2', order: 7 });
            expect(catalog.invalidateLevels).toHaveBeenCalled();
        });
    });

    describe('dupliquer', () => {
        it('should copy at once, without any window, with code and name followed by « -COPIE », then reload', () => {
            spyOn(messages(), 'add');
            spyOn(confirmation(), 'confirm');
            levelService.create.and.returnValue(of({ ...levels[1], id: 'l-9', code: 'L1-COPIE', name: 'Licence 1-COPIE' }));

            (element().querySelector('[aria-label="Dupliquer L1"]') as HTMLElement).click();
            expect(confirmation().confirm).not.toHaveBeenCalled();
            expect(component.dialogVisible()).toBeFalse();
            expect(levelService.create).toHaveBeenCalledOnceWith({ code: 'L1-COPIE', name: 'Licence 1-COPIE', order: 1 });
            expect(catalog.invalidateLevels).toHaveBeenCalled();
            expect(levelService.getAll).toHaveBeenCalledTimes(2);
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', detail: 'L1 dupliqué : L1-COPIE.' }));
        });

        it('should skip taken values, and explain a conflict', () => {
            levelService.getAll.and.returnValue(of([...levels, { id: 'l-3', code: 'l1-copie', name: 'Licence 1-COPIE', level_order: 1 }]));
            component.load();
            spyOn(messages(), 'add');
            levelService.create.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: {} })));
            component.duplicate(levels[1]);
            expect(levelService.create).toHaveBeenCalledWith({ code: 'L1-COPIE2', name: 'Licence 1-COPIE2', order: 1 });
            expect(component.duplicating()).toBeNull();
            expect(messages().add).toHaveBeenCalledWith(
                jasmine.objectContaining({ severity: 'error', detail: 'Un niveau porte déjà le code L1-COPIE2 ou le nom Licence 1-COPIE2.' })
            );
        });
    });

    describe('sélection', () => {
        it('should keep the checkboxes but hide « Supprimer » without the right to delete', async () => {
            granted = ['academic:level:read:all'];
            await create();
            component.selected.set([levels[0]]);
            fixture.detectChanges();
            expect(element().querySelector('p-tablecheckbox')).not.toBeNull();
            expect(component.bulkActions()).toEqual([]);
            expect(element().textContent).toContain('1 niveau sélectionné');
        });

        it('should print only the ticked rows in the displayed order', () => {
            exporter.downloadExcel.and.resolveTo();
            component.selected.set([levels[0], levels[1]]);
            fixture.detectChanges();
            (element().querySelector('[aria-label="Exporter la sélection en Excel (2)"]') as HTMLElement).click();
            const document = exporter.downloadExcel.calls.mostRecent().args[0] as TableExportDocument;
            expect(document.rows.map((row) => row[1])).toEqual(['L1', 'L2']);
        });

        it('should clear the selection when the search changes', () => {
            component.selected.set([levels[0]]);
            component.list.query.set({ search: 'licence', filters: [], sort: null });
            fixture.detectChanges();
            expect(component.selected()).toEqual([]);
        });

        it('should delete the ticked levels only after confirmation, then reload', async () => {
            levelService.delete.and.returnValue(of(undefined));
            spyOn(messages(), 'add');
            let asked: Confirmation | undefined;
            spyOn(confirmation(), 'confirm').and.callFake((options: Confirmation) => ((asked = options), confirmation()));

            component.selected.set([levels[1], levels[0]]);
            component.confirmDeleteSelected();
            expect(asked?.message).toBe('Supprimer 2 niveaux : L1, L2 ?');
            expect(levelService.delete).not.toHaveBeenCalled();

            asked!.accept!();
            await fixture.whenStable();
            expect(levelService.delete).toHaveBeenCalledTimes(2);
            expect(catalog.invalidateLevels).toHaveBeenCalled();
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', detail: '2 supprimés' }));
            expect(levelService.getAll).toHaveBeenCalledTimes(2);
        });

        it('should report partial failures with the reason', async () => {
            levelService.delete.and.callFake((id: string) => (id === 'l-2' ? throwError(() => new HttpErrorResponse({ status: 409, error: {} })) : of(undefined)));
            spyOn(messages(), 'add');
            spyOn(confirmation(), 'confirm').and.callFake((options: Confirmation) => (options.accept!(), confirmation()));

            component.selected.set([levels[1], levels[0]]);
            component.confirmDeleteSelected();
            await fixture.whenStable();
            expect(messages().add).toHaveBeenCalledWith(
                jasmine.objectContaining({ severity: 'warn', detail: '1 supprimé, 1 échec (L2 : Ce niveau est encore utilisé.)' })
            );
        });
    });
});
