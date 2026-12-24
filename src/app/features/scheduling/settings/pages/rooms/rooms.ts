import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogModule } from 'primeng/dialog';
import { InputNumber } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { Table, TableModule } from 'primeng/table';
import { ToastModule } from 'primeng/toast';
import { firstValueFrom } from 'rxjs';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { BulkAction, BulkActions, allowedBulkActions, bulkFailureReason, bulkNames, runBulk } from '@/app/shared/data-table/bulk-actions/bulk-actions';
import { ColumnDef } from '@/app/shared/data-table/column.model';
import { DataFilter } from '@/app/shared/data-table/data-filter/data-filter';
import { listState } from '@/app/shared/data-table/list-state';
import { resetPageOnChange } from '@/app/shared/data-table/reset-page';
import { TableToolbar } from '@/app/shared/data-table/table-toolbar/table-toolbar';
import { apiErrorMessage } from '@/app/shared/http/api-error';
import { readableApiText } from '@/app/shared/http/readable-api-text';
import { ImportConfig } from '@/app/shared/import/import.model';
import { ContentSubtopbar, SubtopbarAction } from '@/app/shared/ui/content-subtopbar/content-subtopbar';
import { copyCode } from '@/app/shared/utils/copy-code';
import { ROOM_TYPE_OPTIONS, Room, RoomRequest, RoomType, roomTypeLabel } from '../../../models/room.model';
import { SchedulingPermission } from '../../../permissions/permission.model';
import { RoomService } from '../../../services/room.service';

/** Les colonnes des salles, déclarées une fois : affichage, recherche, filtres, export et import. */
export const ROOM_COLUMNS: ColumnDef<Room>[] = [
    { key: 'name', label: 'Nom', type: 'text', value: (row) => row.name, searchable: true, hideable: false, import: { required: true, example: '402 A' } },
    { key: 'location', label: 'Localisation', type: 'text', value: (row) => row.location, searchable: true, import: { required: true, example: 'Bâtiment UNH 1' } },
    { key: 'capacity', label: 'Capacité', type: 'number', value: (row) => row.capacity, import: { required: true, example: '60' } },
    {
        key: 'type',
        label: 'Type',
        type: 'enum',
        value: (row) => row.type,
        options: ROOM_TYPE_OPTIONS.map((option) => ({ label: option.label, value: option.value })),
        import: { example: 'Standard' }
    },
    { key: 'coordinates', label: 'Coordonnées', type: 'text', value: (row) => row.coordinates, visible: false, import: { example: 'Étage 2, aile Est' } },
    { key: 'link', label: 'Lien', type: 'text', value: (row) => row.link, filterable: false, import: { example: '' } }
];

/** Ce que saisit le formulaire, l'import ou la duplication, avant mise en forme. */
export interface RoomDraft {
    name: string;
    location: string;
    capacity: number;
    type?: RoomType | null;
    coordinates?: string | null;
    link?: string | null;
}

/** Le corps de `POST` et `PUT /rooms`, construit au même endroit pour le formulaire, l'import et la duplication. */
export function toRoomPayload(source: RoomDraft): RoomRequest {
    return {
        name: source.name.trim(),
        location: source.location.trim(),
        coordinates: source.coordinates?.trim() || null,
        capacity: source.capacity,
        type: source.type ?? 'NORMAL',
        link: source.link?.trim() || null
    };
}

/**
 * Gestion des salles — onglet « Planification » des Paramètres : une seule page qui porte la liste,
 * le dialogue de création/modification, la duplication (directe, nom suivi de « -COPIE ») et la
 * suppression, unitaire ou groupée. Pas de page de détail : pas de clic sur la ligne. Les cases
 * servent aussi à choisir les lignes à imprimer et exporter.
 */
@Component({
    selector: 'app-scheduling-rooms',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ReactiveFormsModule, TableModule, ButtonModule, ToastModule, ConfirmDialogModule, DialogModule, InputTextModule, InputNumber, SelectModule, ContentSubtopbar, BulkActions, DataFilter, TableToolbar],
    templateUrl: './rooms.html',
    styleUrl: './rooms.scss',
    providers: [ConfirmationService, MessageService]
})
export class RoomsPage implements OnInit {
    private readonly roomService = inject(RoomService);
    private readonly confirmationService = inject(ConfirmationService);
    private readonly messageService = inject(MessageService);
    private readonly permissionService = inject(PermissionService);
    private readonly fb = inject(FormBuilder);

    readonly rooms = signal<Room[]>([]);
    /**
     * Recherche, filtres et colonnes affichées. Filtrage dans le navigateur : `GET /api/v1/rooms`
     * n'expose aucun paramètre de requête.
     */
    readonly list = listState(ROOM_COLUMNS, this.rooms);
    private readonly table = viewChild(Table);
    readonly loading = signal(false);
    readonly saving = signal(false);
    readonly dialogVisible = signal(false);
    readonly editingId = signal<string | null>(null);
    readonly typeOptions = ROOM_TYPE_OPTIONS;
    readonly roomTypeLabel = roomTypeLabel;
    readonly dialogTitle = computed(() => (this.editingId() ? 'Modifier la salle' : 'Nouvelle salle'));

    /** Salles cochées ; vidé quand la recherche ou les filtres changent, et après chaque rechargement. */
    readonly selected = signal<Room[]>([]);
    readonly deleting = signal(false);
    /** Identifiant de la salle en cours de duplication : son bouton tourne, pas de double envoi. */
    readonly duplicating = signal<string | null>(null);
    /** Lignes imprimées et exportées : les cochées s'il y en a, dans l'ordre affiché (pas celui des clics). */
    readonly printedRows = computed(() => {
        const ids = new Set(this.selected().map((room) => room.id));
        return ids.size ? this.list.rows().filter((room) => ids.has(room.id)) : this.list.rows();
    });
    readonly printSelection = computed(() => (this.selected().length ? { count: this.printedRows().length, total: this.list.rows().length } : null));

    readonly canCreate = computed(() => this.permissionService.hasAnyPermission([SchedulingPermission.RoomCreateAll]));
    readonly canUpdate = computed(() => this.permissionService.hasAnyPermission([SchedulingPermission.RoomUpdateAll]));
    readonly canDelete = computed(() => this.permissionService.hasAnyPermission([SchedulingPermission.RoomDeleteAll]));

    readonly bulkActions = computed<BulkAction[]>(() =>
        allowedBulkActions(this.permissionService, [
            { label: 'Supprimer', icon: 'pi pi-trash', severity: 'danger', permissions: [SchedulingPermission.RoomDeleteAll], command: () => this.confirmDeleteSelected() }
        ])
    );

    /** Import Excel des salles, pour qui peut en créer : une salle par ligne du modèle. */
    readonly importConfig = computed<ImportConfig<Room> | null>(() =>
        this.canCreate()
            ? {
                  title: 'Importer des salles',
                  templateName: 'salles',
                  columns: ROOM_COLUMNS,
                  save: (record) =>
                      firstValueFrom(
                          this.roomService.create(
                              toRoomPayload({
                                  name: String(record['name']),
                                  location: String(record['location']),
                                  capacity: Number(record['capacity']),
                                  type: record['type'] as RoomType | undefined,
                                  coordinates: record['coordinates'] as string | undefined,
                                  link: record['link'] as string | undefined
                              })
                          )
                      )
              }
            : null
    );

    readonly form = this.fb.nonNullable.group({
        name: ['', Validators.required],
        location: ['', Validators.required],
        coordinates: [''],
        capacity: [1, [Validators.required, Validators.min(1)]],
        type: ['NORMAL' as RoomType, Validators.required],
        link: ['']
    });

    readonly actions = computed<SubtopbarAction[]>(() => [
        {
            label: 'Nouvelle salle',
            icon: 'pi pi-plus',
            severity: 'info',
            outlined: false,
            command: () => this.openCreateDialog(),
            permissions: [SchedulingPermission.RoomCreateAll],
            mode: 'any'
        }
    ]);

    constructor() {
        resetPageOnChange(this.list.query, this.table);
        // Une ligne cochée ne doit jamais être cachée par un filtre.
        effect(() => {
            this.list.query();
            untracked(() => this.selected.set([]));
        });
    }

    ngOnInit(): void {
        this.load();
    }

    openCreateDialog(): void {
        this.editingId.set(null);
        this.form.reset({ name: '', location: '', coordinates: '', capacity: 1, type: 'NORMAL', link: '' });
        this.dialogVisible.set(true);
    }

    openEditDialog(room: Room): void {
        this.editingId.set(room.id);
        this.form.reset({
            name: room.name,
            location: room.location,
            coordinates: room.coordinates ?? '',
            capacity: room.capacity,
            type: room.type,
            link: room.link ?? ''
        });
        this.dialogVisible.set(true);
    }

    closeDialog(): void {
        this.dialogVisible.set(false);
        this.editingId.set(null);
    }

    isInvalid(controlName: 'name' | 'location' | 'capacity' | 'type'): boolean {
        const control = this.form.controls[controlName];
        return control.invalid && (control.dirty || control.touched);
    }

    submit(): void {
        if (this.form.invalid) {
            this.form.markAllAsTouched();
            return;
        }

        const payload = toRoomPayload(this.form.getRawValue());
        const editingId = this.editingId();
        this.saving.set(true);

        const request$ = editingId ? this.roomService.update(editingId, payload) : this.roomService.create(payload);

        request$.subscribe({
            next: (room) => {
                this.saving.set(false);
                this.dialogVisible.set(false);
                this.editingId.set(null);
                this.load();
                this.showSuccess(editingId ? `Salle ${room.name} modifiée.` : `Salle ${room.name} créée.`);
            },
            error: (error: HttpErrorResponse) => {
                this.saving.set(false);
                this.showError(
                    (readableApiText(error.error?.detail ?? '') || null) ?? (error.status === 409 ? 'Une salle porte déjà ce nom.' : 'Impossible d’enregistrer la salle.')
                );
            }
        });
    }

    /**
     * Copie directe, sans fenêtre : mêmes informations, nom suivi de « -COPIE » (« -COPIE2 »… s'il
     * est pris). Les séances qui utilisent la salle ne sont pas copiées.
     */
    duplicate(room: Room): void {
        if (this.duplicating()) {
            return;
        }
        const name = copyCode(room.name, this.rooms().map((item) => item.name));
        this.duplicating.set(room.id);
        this.roomService.create(toRoomPayload({ ...room, name })).subscribe({
            next: (copy) => {
                this.duplicating.set(null);
                this.load();
                this.showSuccess(`${room.name} dupliquée : ${copy.name}.`);
            },
            error: (error: HttpErrorResponse) => {
                this.duplicating.set(null);
                this.showError(apiErrorMessage(error, error.status === 409 ? `Une salle porte déjà le nom ${name}.` : 'Impossible de dupliquer la salle.'));
            }
        });
    }

    confirmDelete(room: Room): void {
        this.confirmationService.confirm({
            header: 'Supprimer la salle',
            message: `Supprimer ${room.name} — ${room.location} ?`,
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Supprimer',
            rejectLabel: 'Annuler',
            acceptButtonStyleClass: 'p-button-danger',
            rejectButtonStyleClass: 'p-button-text',
            accept: () => this.delete(room)
        });
    }

    private delete(room: Room): void {
        this.roomService.delete(room.id).subscribe({
            next: () => {
                this.load();
                this.showSuccess(`Salle ${room.name} supprimée.`);
            },
            error: (error: HttpErrorResponse) => {
                this.showError(
                    (readableApiText(error.error?.detail ?? '') || null) ??
                        (error.status === 409 ? 'Cette salle est utilisée par des séances et ne peut pas être supprimée.' : 'Impossible de supprimer cette salle.')
                );
            }
        });
    }

    confirmDeleteSelected(): void {
        const rows = this.selected();
        if (!rows.length || this.deleting()) {
            return;
        }
        const count = rows.length;
        this.confirmationService.confirm({
            header: count > 1 ? `Supprimer ${count} salles` : 'Supprimer une salle',
            message: `Supprimer ${count > 1 ? `${count} salles` : 'la salle'} : ${bulkNames(rows.map((row) => row.name))} ?`,
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Supprimer',
            rejectLabel: 'Annuler',
            acceptButtonStyleClass: 'p-button-danger',
            rejectButtonStyleClass: 'p-button-text',
            accept: () => void this.deleteSelected(rows)
        });
    }

    private async deleteSelected(rows: Room[]): Promise<void> {
        this.deleting.set(true);
        const outcome = await runBulk(rows, (row) => firstValueFrom(this.roomService.delete(row.id)));
        this.deleting.set(false);
        const done = outcome.succeeded.length;
        const deleted = `${done} supprimée${done > 1 ? 's' : ''}`;
        if (!outcome.failed.length) {
            this.messageService.add({ severity: 'success', summary: 'Suppression', detail: deleted, life: 4000 });
        } else {
            const failures = outcome.failed.length;
            const reason = bulkFailureReason(outcome.failed[0].error, 'Cette salle est utilisée par des séances.', 'Impossible de supprimer la salle.');
            this.messageService.add({
                severity: done ? 'warn' : 'error',
                summary: 'Suppression',
                detail: `${deleted}, ${failures} échec${failures > 1 ? 's' : ''} (${outcome.failed[0].row.name} : ${reason})`,
                life: 8000
            });
        }
        this.load();
    }

    /** Actualiser : recharge les salles. */
    load(): void {
        this.loading.set(true);

        this.roomService.getAll().subscribe({
            next: (rooms) => {
                this.rooms.set([...rooms].sort((a, b) => a.name.localeCompare(b.name, 'fr')));
                this.selected.set([]);
                this.loading.set(false);
            },
            error: (error: HttpErrorResponse) => {
                this.rooms.set([]);
                this.selected.set([]);
                this.loading.set(false);
                this.showError(apiErrorMessage(error, 'Impossible de charger les salles.'));
            }
        });
    }

    private showSuccess(detail: string): void {
        this.messageService.add({ severity: 'success', summary: 'Succès', detail, life: 3000 });
    }

    private showError(detail: string): void {
        this.messageService.add({ severity: 'error', summary: 'Erreur', detail, life: 5000 });
    }
}
