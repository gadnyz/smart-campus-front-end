import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogModule } from 'primeng/dialog';
import { InputNumber } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { Table, TableModule } from 'primeng/table';
import { ToastModule } from 'primeng/toast';
import { firstValueFrom } from 'rxjs';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { BulkAction, BulkActions, allowedBulkActions, bulkFailureReason, bulkNames, runBulk } from '@/app/shared/data-table/bulk-actions/bulk-actions';
import { ColumnDef, ImportParse } from '@/app/shared/data-table/column.model';
import { DataFilter } from '@/app/shared/data-table/data-filter/data-filter';
import { listState } from '@/app/shared/data-table/list-state';
import { resetPageOnChange } from '@/app/shared/data-table/reset-page';
import { TableToolbar } from '@/app/shared/data-table/table-toolbar/table-toolbar';
import { apiErrorMessage } from '@/app/shared/http/api-error';
import { readableApiText } from '@/app/shared/http/readable-api-text';
import { ImportConfig } from '@/app/shared/import/import.model';
import { ContentSubtopbar, SubtopbarAction } from '@/app/shared/ui/content-subtopbar/content-subtopbar';
import { copyCode } from '@/app/shared/utils/copy-code';
import { Level, LevelRequest } from '../../../models/level.model';
import { AcademicPermission } from '../../../permissions/permission.model';
import { AcademicCatalogService } from '../../../services/academic-catalog.service';
import { LevelService } from '../../../services/level.service';

/** Ordre d'un niveau à l'import : un entier ≥ 1, comme dans le formulaire. */
const orderParse: ImportParse = (text) => {
    const order = Number(text);
    return Number.isInteger(order) && order >= 1 ? { value: order } : { error: `Ordre : un entier ≥ 1 est attendu (« ${text} »).` };
};

/** Les colonnes des niveaux, déclarées une fois : affichage, recherche, filtres, export et import. */
export const LEVEL_COLUMNS: ColumnDef<Level>[] = [
    { key: 'code', label: 'Code', type: 'text', value: (row) => row.code, searchable: true, hideable: false, import: { required: true, example: 'L1' } },
    { key: 'name', label: 'Nom', type: 'text', value: (row) => row.name, searchable: true, exportWidth: 2, import: { required: true, example: 'Licence 1' } },
    { key: 'order', label: 'Ordre', type: 'number', value: (row) => row.level_order, import: { required: true, example: '1', parse: orderParse } }
];

/** Le corps de `POST` et `PUT /levels`, construit au même endroit pour le formulaire, l'import et la duplication. */
export function toLevelPayload(source: { code: string; name: string; order: number }): LevelRequest {
    return { code: source.code.trim(), name: source.name.trim(), order: source.order };
}

/**
 * Les niveaux — onglet des Paramètres académiques : une seule page qui porte la liste, le dialogue
 * de création/modification, la duplication (directe, code et nom suivis de « -COPIE ») et la
 * suppression, unitaire ou groupée. Pas de page de détail : pas de clic sur la ligne. Les cases
 * servent aussi à choisir les lignes à imprimer et exporter.
 */
@Component({
    selector: 'app-levels',
    standalone: true,
    imports: [ReactiveFormsModule, TableModule, ButtonModule, ToastModule, ConfirmDialogModule, DialogModule, InputTextModule, InputNumber, ContentSubtopbar, BulkActions, DataFilter, TableToolbar],
    templateUrl: './levels.html',
    styleUrl: './levels.scss',
    providers: [ConfirmationService, MessageService],
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class LevelsPage implements OnInit {
    private readonly levelService = inject(LevelService);
    private readonly academicCatalog = inject(AcademicCatalogService);
    private readonly confirmationService = inject(ConfirmationService);
    private readonly messageService = inject(MessageService);
    private readonly permissionService = inject(PermissionService);
    private readonly fb = inject(FormBuilder);

    readonly levels = signal<Level[]>([]);
    /** Recherche, filtres et colonnes affichées, filtrés dans le navigateur. */
    readonly list = listState(LEVEL_COLUMNS, this.levels);
    private readonly table = viewChild(Table);
    readonly loading = signal(false);
    readonly saving = signal(false);
    readonly dialogVisible = signal(false);
    readonly editingId = signal<string | null>(null);

    /** Niveaux cochés ; vidé quand la recherche ou les filtres changent, et après chaque rechargement. */
    readonly selected = signal<Level[]>([]);
    readonly deleting = signal(false);
    /** Identifiant du niveau en cours de duplication : son bouton tourne, pas de double envoi. */
    readonly duplicating = signal<string | null>(null);
    /** Lignes imprimées et exportées : les cochées s'il y en a, dans l'ordre affiché (pas celui des clics). */
    readonly printedRows = computed(() => {
        const ids = new Set(this.selected().map((level) => level.id));
        return ids.size ? this.list.rows().filter((level) => ids.has(level.id)) : this.list.rows();
    });
    readonly printSelection = computed(() => (this.selected().length ? { count: this.printedRows().length, total: this.list.rows().length } : null));

    readonly dialogTitle = computed(() => (this.editingId() ? 'Modifier le niveau' : 'Nouveau niveau'));

    readonly canCreate = computed(() => this.permissionService.hasAnyPermission([AcademicPermission.LevelCreateAll]));
    readonly canUpdate = computed(() => this.permissionService.hasAnyPermission([AcademicPermission.LevelUpdateAll]));
    readonly canDelete = computed(() => this.permissionService.hasAnyPermission([AcademicPermission.LevelDeleteAll]));

    readonly bulkActions = computed<BulkAction[]>(() =>
        allowedBulkActions(this.permissionService, [
            { label: 'Supprimer', icon: 'pi pi-trash', severity: 'danger', permissions: [AcademicPermission.LevelDeleteAll], command: () => this.confirmDeleteSelected() }
        ])
    );

    /** Import Excel, pour qui peut créer des niveaux : une ligne = un niveau. */
    readonly importConfig = computed<ImportConfig<Level> | null>(() =>
        this.canCreate()
            ? {
                  title: 'Importer des niveaux',
                  templateName: 'niveaux',
                  columns: LEVEL_COLUMNS,
                  save: async (record) => {
                      const level = await firstValueFrom(
                          this.levelService.create(toLevelPayload({ code: String(record['code']), name: String(record['name']), order: Number(record['order']) }))
                      );
                      this.academicCatalog.invalidateLevels();
                      return level;
                  }
              }
            : null
    );

    readonly form = this.fb.nonNullable.group({
        code: ['', Validators.required],
        name: ['', Validators.required],
        order: [1 as number | null, [Validators.required, Validators.min(1)]]
    });

    readonly actions = computed<SubtopbarAction[]>(() => [
        {
            label: 'Nouveau niveau',
            icon: 'pi pi-plus',
            severity: 'info',
            outlined: false,
            command: () => this.openCreateDialog(),
            permissions: [AcademicPermission.LevelCreateAll],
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
        this.form.reset({ code: '', name: '', order: 1 });
        this.dialogVisible.set(true);
    }

    openEditDialog(level: Level): void {
        this.editingId.set(level.id);
        this.form.reset({ code: level.code, name: level.name, order: level.level_order });
        this.dialogVisible.set(true);
    }

    closeDialog(): void {
        this.dialogVisible.set(false);
        this.editingId.set(null);
    }

    isInvalid(controlName: 'code' | 'name' | 'order'): boolean {
        const control = this.form.controls[controlName];
        return control.invalid && (control.dirty || control.touched);
    }

    submit(): void {
        if (this.form.invalid) {
            this.form.markAllAsTouched();
            return;
        }

        const raw = this.form.getRawValue();
        const payload = toLevelPayload({ code: raw.code, name: raw.name, order: raw.order as number });
        const editingId = this.editingId();
        this.saving.set(true);

        const request$ = editingId ? this.levelService.update(editingId, payload) : this.levelService.create(payload);

        request$.subscribe({
            next: (level) => {
                this.saving.set(false);
                this.dialogVisible.set(false);
                this.editingId.set(null);
                this.academicCatalog.invalidateLevels();
                this.load();
                this.showSuccess(editingId ? `Niveau ${level.code} modifié.` : `Niveau ${level.code} créé.`);
            },
            error: (error: HttpErrorResponse) => {
                this.saving.set(false);
                this.showError(
                    (readableApiText(error.error?.detail ?? '') || null) ?? (error.status === 409 ? 'Ce code de niveau existe déjà.' : 'Impossible d’enregistrer le niveau.')
                );
            }
        });
    }

    /**
     * Copie directe, sans fenêtre : même ordre, code et nom suivis de « -COPIE » (« -COPIE2 »… s'ils
     * sont pris). Les programmes qui utilisent le niveau ne sont pas concernés.
     */
    duplicate(level: Level): void {
        if (this.duplicating()) {
            return;
        }
        const code = copyCode(level.code, this.levels().map((item) => item.code));
        const name = copyCode(level.name, this.levels().map((item) => item.name));
        this.duplicating.set(level.id);
        this.levelService.create(toLevelPayload({ code, name, order: level.level_order })).subscribe({
            next: (copy) => {
                this.duplicating.set(null);
                this.academicCatalog.invalidateLevels();
                this.load();
                this.showSuccess(`${level.code} dupliqué : ${copy.code}.`);
            },
            error: (error: HttpErrorResponse) => {
                this.duplicating.set(null);
                this.showError(apiErrorMessage(error, error.status === 409 ? `Un niveau porte déjà le code ${code} ou le nom ${name}.` : 'Impossible de dupliquer le niveau.'));
            }
        });
    }

    confirmDelete(level: Level): void {
        this.confirmationService.confirm({
            header: 'Supprimer le niveau',
            message: `Supprimer ${level.code} — ${level.name} ?`,
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Supprimer',
            rejectLabel: 'Annuler',
            acceptButtonStyleClass: 'p-button-danger',
            rejectButtonStyleClass: 'p-button-text',
            accept: () => this.delete(level)
        });
    }

    private delete(level: Level): void {
        this.levelService.delete(level.id).subscribe({
            next: () => {
                this.academicCatalog.invalidateLevels();
                this.load();
                this.showSuccess(`Niveau ${level.code} supprimé.`);
            },
            error: (error: HttpErrorResponse) => {
                this.showError(apiErrorMessage(error, 'Impossible de supprimer ce niveau.'));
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
            header: count > 1 ? `Supprimer ${count} niveaux` : 'Supprimer un niveau',
            message: `Supprimer ${count > 1 ? `${count} niveaux` : 'le niveau'} : ${bulkNames(rows.map((row) => row.code))} ?`,
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Supprimer',
            rejectLabel: 'Annuler',
            acceptButtonStyleClass: 'p-button-danger',
            rejectButtonStyleClass: 'p-button-text',
            accept: () => void this.deleteSelected(rows)
        });
    }

    private async deleteSelected(rows: Level[]): Promise<void> {
        this.deleting.set(true);
        const outcome = await runBulk(rows, (row) => firstValueFrom(this.levelService.delete(row.id)));
        this.deleting.set(false);
        if (outcome.succeeded.length) {
            this.academicCatalog.invalidateLevels();
        }
        const done = outcome.succeeded.length;
        const deleted = `${done} supprimé${done > 1 ? 's' : ''}`;
        if (!outcome.failed.length) {
            this.messageService.add({ severity: 'success', summary: 'Suppression', detail: deleted, life: 4000 });
        } else {
            const failures = outcome.failed.length;
            const reason = bulkFailureReason(outcome.failed[0].error, 'Ce niveau est encore utilisé.', 'Impossible de supprimer le niveau.');
            this.messageService.add({
                severity: done ? 'warn' : 'error',
                summary: 'Suppression',
                detail: `${deleted}, ${failures} échec${failures > 1 ? 's' : ''} (${outcome.failed[0].row.code} : ${reason})`,
                life: 8000
            });
        }
        this.load();
    }

    /** Actualiser : recharge les niveaux, triés par ordre puis par code. */
    load(): void {
        this.loading.set(true);

        this.levelService.getAll().subscribe({
            next: (levels) => {
                this.levels.set([...levels].sort((a, b) => a.level_order - b.level_order || a.code.localeCompare(b.code, 'fr')));
                this.selected.set([]);
                this.loading.set(false);
            },
            error: (error: HttpErrorResponse) => {
                this.levels.set([]);
                this.selected.set([]);
                this.loading.set(false);
                this.showError(apiErrorMessage(error, 'Impossible de charger les niveaux.'));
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
