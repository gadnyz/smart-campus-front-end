import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { Table } from 'primeng/table';
import { Observable, of, throwError } from 'rxjs';
import { EXPORT_SERVICE, ExportService } from '@/app/shared/export/export.service';
import { TableExportDocument } from '@/app/shared/export/export-document.model';
import { AuthService } from '@/app/core/auth/services/auth.service';
import { Room } from '../../../models/room.model';
import { RoomService } from '../../../services/room.service';
import { RoomsPage, toRoomPayload } from './rooms';

describe('RoomsPage (Paramètres › Planification)', () => {
    let component: RoomsPage;
    let fixture: ComponentFixture<RoomsPage>;
    let roomService: jasmine.SpyObj<RoomService>;
    let confirmationService: ConfirmationService;
    let messageService: MessageService;
    let exporter: jasmine.SpyObj<ExportService>;

    const rooms: Room[] = [
        {
            id: 'room-2',
            name: 'Z201',
            location: 'Bâtiment B',
            coordinates: null,
            capacity: 25,
            type: 'LABORATORY',
            link: null,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z'
        },
        {
            id: 'room-1',
            name: 'A101',
            location: 'Bâtiment A',
            coordinates: null,
            capacity: 40,
            type: 'NORMAL',
            link: null,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z'
        }
    ];

    /**
     * L'action « Nouvelle salle » est filtrée par `ContentSubtopbar.visibleActions` via
     * `action.permissions` : on interroge les boutons réellement rendus plutôt qu'un `computed()`,
     * qui ne prouverait rien sur ce qui est affiché.
     */
    function renderedActionLabels(): string[] {
        return fixture.debugElement
            .queryAll(By.css('app-content-subtopbar button'))
            .map((button) => ((button.nativeElement as HTMLElement).textContent ?? '').trim());
    }

    function rowButton(ariaLabel: string): HTMLElement | null {
        return (fixture.nativeElement as HTMLElement).querySelector(`button[aria-label="${ariaLabel}"]`);
    }

    async function createComponent(authorities: string[], getAll?: Observable<Room[]>): Promise<void> {
        roomService = jasmine.createSpyObj<RoomService>('RoomService', [
            'getAll',
            'create',
            'update',
            'delete'
        ]);
        roomService.getAll.and.returnValue(getAll ?? of(rooms));
        exporter = jasmine.createSpyObj<ExportService>('ExportService', ['print', 'downloadPdf', 'downloadExcel']);

        await TestBed.configureTestingModule({
            imports: [RoomsPage],
            providers: [
                provideRouter([]),
                { provide: RoomService, useValue: roomService },
                { provide: EXPORT_SERVICE, useFactory: () => exporter },
                {
                    provide: AuthService,
                    useValue: {
                        getCurrentUser: () => ({ id: 'admin', email: 'admin@unh.edu', authorities })
                    }
                }
            ]
        }).compileComponents();

        fixture = TestBed.createComponent(RoomsPage);
        component = fixture.componentInstance;

        // RoomsPage déclare ses propres `providers: [ConfirmationService, MessageService]` : ces
        // jetons se résolvent via l'injecteur du composant, pas via TestBed.inject().
        confirmationService = fixture.debugElement.injector.get(ConfirmationService);
        messageService = fixture.debugElement.injector.get(MessageService);

        fixture.detectChanges();
        await fixture.whenStable();
    }

    it('should list rooms sorted by name', async () => {
        await createComponent(['scheduling:room:update:all']);
        expect(component.rooms().map((room) => room.name)).toEqual(['A101', 'Z201']);
    });

    it('should filter by type without a new HTTP call', async () => {
        await createComponent(['scheduling:room:update:all']);
        // Le type se filtre avec les filtres avancés : l'API des salles n'a aucun paramètre.
        component.list.query.set({ search: '', filters: [{ key: 'type', operator: 'in', values: ['Laboratoire'] }], sort: null });

        expect(component.list.rows().map((room) => room.id)).toEqual(['room-2']);
        expect(roomService.getAll).toHaveBeenCalledTimes(1);
    });

    it('should reset the table pagination when the filters change', async () => {
        await createComponent(['scheduling:room:update:all']);
        const table = fixture.debugElement.query(By.directive(Table)).componentInstance as Table;
        table.first = 10;

        component.list.query.set({ search: 'A1', filters: [], sort: null });
        fixture.detectChanges();

        expect(table.first).toBe(0);
    });

    it('should print only the columns shown on screen', async () => {
        await createComponent(['scheduling:room:update:all']);
        expect(component.list.shownColumns().map((column) => column.key)).not.toContain('coordinates');

        component.list.visibleKeys.set(['name', 'coordinates']);
        expect(component.list.shownColumns().map((column) => column.label)).toEqual(['Nom', 'Coordonnées']);
    });

    it('should not render the create action without scheduling:room:create:all', async () => {
        await createComponent(['scheduling:room:update:all']);
        expect(renderedActionLabels()).not.toContain('Nouvelle salle');
    });

    it('should render the create action with scheduling:room:create:all', async () => {
        await createComponent(['scheduling:room:update:all', 'scheduling:room:create:all']);
        expect(renderedActionLabels()).toContain('Nouvelle salle');
    });

    it('should not render row edit/delete buttons without the matching permissions', async () => {
        await createComponent(['scheduling:room:read:all']);

        expect(rowButton('Modifier A101')).toBeNull();
        expect(rowButton('Supprimer A101')).toBeNull();
    });

    it('should render row edit/delete buttons with the matching permissions', async () => {
        await createComponent(['scheduling:room:update:all', 'scheduling:room:delete:all']);

        expect(rowButton('Modifier A101')).not.toBeNull();
        expect(rowButton('Supprimer A101')).not.toBeNull();
    });

    it('should create a room and reload the list', async () => {
        await createComponent(['scheduling:room:update:all', 'scheduling:room:create:all']);
        roomService.create.and.returnValue(of(rooms[1]));

        component.openCreateDialog();
        component.form.patchValue({ name: 'A101', location: 'Bâtiment A', capacity: 40, type: 'NORMAL' });
        component.submit();

        expect(roomService.create).toHaveBeenCalledWith({
            name: 'A101',
            location: 'Bâtiment A',
            coordinates: null,
            capacity: 40,
            type: 'NORMAL',
            link: null
        });
        expect(roomService.update).not.toHaveBeenCalled();
        expect(roomService.getAll).toHaveBeenCalledTimes(2);
        expect(component.dialogVisible()).toBeFalse();
    });

    it('should update the edited room instead of creating a new one', async () => {
        await createComponent(['scheduling:room:update:all']);
        const updated: Room = { ...rooms[1], capacity: 50 };
        roomService.update.and.returnValue(of(updated));

        component.openEditDialog(rooms[1]);
        expect(component.dialogTitle()).toBe('Modifier la salle');

        component.form.patchValue({ capacity: 50 });
        component.submit();

        expect(roomService.update).toHaveBeenCalledWith('room-1', {
            name: 'A101',
            location: 'Bâtiment A',
            coordinates: null,
            capacity: 50,
            type: 'NORMAL',
            link: null
        });
        expect(roomService.create).not.toHaveBeenCalled();
        expect(component.editingId()).toBeNull();
    });

    it('should not submit an invalid form', async () => {
        await createComponent(['scheduling:room:update:all', 'scheduling:room:create:all']);
        component.openCreateDialog();
        component.form.patchValue({ name: '' });
        component.submit();

        expect(roomService.create).not.toHaveBeenCalled();
        expect(component.form.controls.name.touched).toBeTrue();
    });

    it('should ask for confirmation and delete the room, then reload', async () => {
        await createComponent(['scheduling:room:update:all', 'scheduling:room:delete:all']);
        roomService.delete.and.returnValue(of(undefined));
        spyOn(confirmationService, 'confirm').and.callFake((confirmation) => {
            confirmation.accept?.();
            return confirmationService;
        });

        component.confirmDelete(rooms[1]);

        expect(roomService.delete).toHaveBeenCalledWith('room-1');
        expect(roomService.getAll).toHaveBeenCalledTimes(2);
    });

    it('should not delete the room while the confirmation dialog has not been accepted', async () => {
        await createComponent(['scheduling:room:update:all', 'scheduling:room:delete:all']);
        roomService.delete.and.returnValue(of(undefined));
        spyOn(confirmationService, 'confirm'); // n'invoque pas `accept`

        component.confirmDelete(rooms[1]);

        expect(roomService.delete).not.toHaveBeenCalled();
    });

    it('should surface the backend conflict message when deletion is blocked', async () => {
        await createComponent(['scheduling:room:update:all', 'scheduling:room:delete:all']);
        roomService.delete.and.returnValue(
            throwError(() => ({ status: 409, error: { detail: 'Salle utilisée par des séances planifiées.' } }))
        );
        spyOn(confirmationService, 'confirm').and.callFake((confirmation) => {
            confirmation.accept?.();
            return confirmationService;
        });
        spyOn(messageService, 'add');

        component.confirmDelete(rooms[1]);

        expect(messageService.add).toHaveBeenCalledWith(
            jasmine.objectContaining({ severity: 'error', detail: 'Salle utilisée par des séances planifiées.' })
        );
    });

    it('should fall back to a generic message on a 409 without a backend detail', async () => {
        await createComponent(['scheduling:room:update:all', 'scheduling:room:delete:all']);
        roomService.delete.and.returnValue(throwError(() => ({ status: 409, error: {} })));
        spyOn(confirmationService, 'confirm').and.callFake((confirmation) => {
            confirmation.accept?.();
            return confirmationService;
        });
        spyOn(messageService, 'add');

        component.confirmDelete(rooms[1]);

        expect(messageService.add).toHaveBeenCalledWith(
            jasmine.objectContaining({
                severity: 'error',
                detail: 'Cette salle est utilisée par des séances et ne peut pas être supprimée.'
            })
        );
    });

    it('should clear the list when loading fails', async () => {
        await createComponent(
            ['scheduling:room:update:all'],
            throwError(() => ({ error: { detail: 'Erreur serveur' } }))
        );

        expect(component.rooms()).toEqual([]);
        expect(component.loading()).toBeFalse();
    });

    it('should show no title above the table', async () => {
        await createComponent(['scheduling:room:read:all']);
        expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Liste des salles');
    });

    it('should build the same payload for the form, the import and the copy', () => {
        expect(toRoomPayload({ name: ' A101 ', location: ' Bâtiment A ', capacity: 40, coordinates: ' ', link: '' })).toEqual({
            name: 'A101',
            location: 'Bâtiment A',
            coordinates: null,
            capacity: 40,
            type: 'NORMAL',
            link: null
        });
    });

    it('should import a room per line through the same payload', async () => {
        await createComponent(['scheduling:room:create:all']);
        roomService.create.and.returnValue(of(rooms[1]));
        await component.importConfig()!.save({ name: 'B12 ', location: 'Bâtiment B', capacity: 30, type: 'LABORATORY' });
        expect(roomService.create).toHaveBeenCalledWith({ name: 'B12', location: 'Bâtiment B', coordinates: null, capacity: 30, type: 'LABORATORY', link: null });
    });

    describe('dupliquer', () => {
        it('should hide the copy button without scheduling:room:create:all', async () => {
            await createComponent(['scheduling:room:update:all']);
            expect(rowButton('Dupliquer A101')).toBeNull();
        });

        it('should copy at once, without any window, with the name followed by « -COPIE », then reload', async () => {
            await createComponent(['scheduling:room:create:all']);
            const copy: Room = { ...rooms[0], id: 'room-9', name: 'Z201-COPIE', coordinates: 'Étage 1', link: 'https://meet.example.com/z' };
            roomService.create.and.returnValue(of(copy));
            spyOn(confirmationService, 'confirm');
            spyOn(messageService, 'add');
            const source: Room = { ...rooms[0], coordinates: 'Étage 1', link: 'https://meet.example.com/z' };

            component.duplicate(source);
            expect(confirmationService.confirm).not.toHaveBeenCalled();
            expect(component.dialogVisible()).toBeFalse();
            expect(roomService.create).toHaveBeenCalledOnceWith({
                name: 'Z201-COPIE',
                location: 'Bâtiment B',
                coordinates: 'Étage 1',
                capacity: 25,
                type: 'LABORATORY',
                link: 'https://meet.example.com/z'
            });
            expect(roomService.update).not.toHaveBeenCalled();
            expect(roomService.getAll).toHaveBeenCalledTimes(2);
            expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', detail: 'Z201 dupliquée : Z201-COPIE.' }));
        });

        it('should skip a copy name already taken, and explain a conflict', async () => {
            await createComponent(['scheduling:room:create:all'], of([...rooms, { ...rooms[1], id: 'room-3', name: 'a101-copie' }]));
            roomService.create.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: {} })));
            spyOn(messageService, 'add');
            component.duplicate(rooms[1]);
            expect(roomService.create).toHaveBeenCalledWith(jasmine.objectContaining({ name: 'A101-COPIE2' }));
            expect(component.duplicating()).toBeNull();
            expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', detail: 'Une salle porte déjà le nom A101-COPIE2.' }));
        });
    });

    describe('sélection', () => {
        it('should keep the checkboxes but hide « Supprimer » without the right to delete', async () => {
            await createComponent(['scheduling:room:read:all']);
            component.selected.set([rooms[0]]);
            fixture.detectChanges();
            expect((fixture.nativeElement as HTMLElement).querySelector('p-tablecheckbox')).not.toBeNull();
            expect(component.bulkActions()).toEqual([]);
            expect((fixture.nativeElement as HTMLElement).textContent).toContain('1 salle sélectionnée');
        });

        it('should print only the ticked rows in the displayed order', async () => {
            await createComponent(['scheduling:room:read:all']);
            exporter.print.and.resolveTo();
            component.selected.set([rooms[0], rooms[1]]);
            fixture.detectChanges();
            (fixture.nativeElement.querySelector('[aria-label="Imprimer la sélection (2)"]') as HTMLElement).click();
            const document = exporter.print.calls.mostRecent().args[0] as TableExportDocument;
            expect(document.rows.map((row) => row[1])).toEqual(['A101', 'Z201']);
        });

        it('should clear the selection when the search changes', async () => {
            await createComponent(['scheduling:room:read:all']);
            component.selected.set([rooms[0]]);
            component.list.query.set({ search: 'A1', filters: [], sort: null });
            fixture.detectChanges();
            expect(component.selected()).toEqual([]);
        });

        it('should delete the ticked rooms only after confirmation, then reload', async () => {
            await createComponent(['scheduling:room:delete:all']);
            roomService.delete.and.returnValue(of(undefined));
            spyOn(messageService, 'add');
            let asked: Confirmation | undefined;
            spyOn(confirmationService, 'confirm').and.callFake((options: Confirmation) => ((asked = options), confirmationService));

            component.selected.set([rooms[1], rooms[0]]);
            component.confirmDeleteSelected();
            expect(asked?.message).toBe('Supprimer 2 salles : A101, Z201 ?');
            expect(roomService.delete).not.toHaveBeenCalled();

            asked!.accept!();
            await fixture.whenStable();
            expect(roomService.delete).toHaveBeenCalledTimes(2);
            expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', detail: '2 supprimées' }));
            expect(roomService.getAll).toHaveBeenCalledTimes(2);
            expect(component.selected()).toEqual([]);
        });

        it('should report partial failures with the reason', async () => {
            await createComponent(['scheduling:room:delete:all']);
            roomService.delete.and.callFake((id: string) => (id === 'room-2' ? throwError(() => new HttpErrorResponse({ status: 409, error: {} })) : of(undefined)));
            spyOn(messageService, 'add');
            spyOn(confirmationService, 'confirm').and.callFake((options: Confirmation) => (options.accept!(), confirmationService));

            component.selected.set([rooms[1], rooms[0]]);
            component.confirmDeleteSelected();
            await fixture.whenStable();
            expect(messageService.add).toHaveBeenCalledWith(
                jasmine.objectContaining({ severity: 'warn', detail: '1 supprimée, 1 échec (Z201 : Cette salle est utilisée par des séances.)' })
            );
        });
    });
});
