import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { Table, TableModule } from 'primeng/table';
import { ToastModule } from 'primeng/toast';
import { firstValueFrom } from 'rxjs';
import { writeAuthorities } from '@/app/core/permissions/permission-scope';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { BulkAction, BulkActions, allowedBulkActions, bulkFailureReason, bulkNames, runBulk } from '@/app/shared/data-table/bulk-actions/bulk-actions';
import { ColumnDef } from '@/app/shared/data-table/column.model';
import { DataFilter } from '@/app/shared/data-table/data-filter/data-filter';
import { listState } from '@/app/shared/data-table/list-state';
import { resetPageOnChange } from '@/app/shared/data-table/reset-page';
import { TableToolbar } from '@/app/shared/data-table/table-toolbar/table-toolbar';
import { apiErrorMessage } from '@/app/shared/http/api-error';
import { copyCode } from '@/app/shared/utils/copy-code';
import { ImportConfig } from '@/app/shared/import/import.model';
import { DetailNavigationService } from '@/app/shared/navigation/detail-navigation.service';
import { ContentSubtopbar, SubtopbarAction } from '@/app/shared/ui/content-subtopbar/content-subtopbar';
import { AcademicPermission } from '../../permissions/permission.model';
import { Faculty, FacultyRequest } from '../../models/faculty.model';
import { AcademicCatalogService } from '../../services/academic-catalog.service';
import { FacultyService } from '../../services/faculty.service';

/** Les colonnes des facultés : affichage, recherche, filtres, impression, export et import. */
export const FACULTY_COLUMNS: ColumnDef<Faculty>[] = [
    { key: 'code', label: 'Code', type: 'text', value: (row) => row.code, searchable: true, import: { required: true, example: 'FSI' } },
    { key: 'name', label: 'Nom', type: 'text', value: (row) => row.name, searchable: true, hideable: false, exportWidth: 3, import: { required: true, example: 'Faculté des Sciences Informatiques' } }
];

/** Le corps de `POST /faculties`, construit au même endroit pour le formulaire, l'import et la duplication. */
export function toFacultyPayload(source: { code: string; name: string }): FacultyRequest {
    return { code: source.code.trim(), name: source.name.trim() };
}

/**
 * Les facultés, toutes chargées puis filtrées dans le navigateur. Un clic sur la ligne ouvre la
 * fiche (programmes, responsables, modification). La liste crée (dialogue ou import Excel),
 * duplique directement (code et nom suivis de « -COPIE ») et supprime par lot les facultés cochées ;
 * les cases servent aussi à choisir les lignes à imprimer et exporter.
 */
@Component({
    selector: 'app-faculty-list',
    standalone: true,
    imports: [ReactiveFormsModule, TableModule, ButtonModule, ConfirmDialogModule, ToastModule, DialogModule, InputTextModule, ContentSubtopbar, BulkActions, DataFilter, TableToolbar],
    templateUrl: './faculty-list.html',
    styleUrl: './faculty-list.scss',
    providers: [MessageService, ConfirmationService],
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class FacultyListPage implements OnInit {
    private readonly facultyService = inject(FacultyService);
    private readonly academicCatalog = inject(AcademicCatalogService);
    private readonly router = inject(Router);
    private readonly messageService = inject(MessageService);
    private readonly confirmationService = inject(ConfirmationService);
    private readonly permissionService = inject(PermissionService);
    private readonly fb = inject(FormBuilder);
    private readonly detailNavigation = inject(DetailNavigationService);
    private readonly navigationScope = 'academic.faculties';

    readonly faculties = signal<Faculty[]>([]);
    /** Recherche, filtres et colonnes affichées. */
    readonly list = listState(FACULTY_COLUMNS, this.faculties);
    private readonly table = viewChild(Table);
    readonly loading = signal(false);
    readonly saving = signal(false);
    readonly dialogVisible = signal(false);

    /** Facultés cochées ; vidé quand la recherche ou les filtres changent, et après chaque rechargement. */
    readonly selected = signal<Faculty[]>([]);
    readonly deleting = signal(false);
    /** Identifiant de la faculté en cours de duplication : son bouton tourne, pas de double envoi. */
    readonly duplicating = signal<string | null>(null);
    /** Lignes imprimées et exportées : les cochées s'il y en a, dans l'ordre affiché (pas celui des clics). */
    readonly printedRows = computed(() => {
        const ids = new Set(this.selected().map((faculty) => faculty.id));
        return ids.size ? this.list.rows().filter((faculty) => ids.has(faculty.id)) : this.list.rows();
    });
    readonly printSelection = computed(() => (this.selected().length ? { count: this.printedRows().length, total: this.list.rows().length } : null));

    readonly canCreate = computed(() => this.permissionService.hasAnyPermission(writeAuthorities('academic:faculty:create')));

    readonly bulkActions = computed<BulkAction[]>(() =>
        allowedBulkActions(this.permissionService, [
            { label: 'Supprimer', icon: 'pi pi-trash', severity: 'danger', permissions: [AcademicPermission.FacultyDeleteAll], command: () => this.confirmDeleteSelected() }
        ])
    );

    /** Import Excel, pour qui peut créer des facultés : une ligne = une faculté. */
    readonly importConfig = computed<ImportConfig<Faculty> | null>(() =>
        this.canCreate()
            ? {
                  title: 'Importer des facultés',
                  templateName: 'facultes',
                  columns: FACULTY_COLUMNS,
                  save: async (record) => {
                      const faculty = await firstValueFrom(this.facultyService.create(toFacultyPayload({ code: String(record['code']), name: String(record['name']) })));
                      this.academicCatalog.invalidateFaculties();
                      return faculty;
                  }
              }
            : null
    );

    readonly form = this.fb.nonNullable.group({
        code: ['', Validators.required],
        name: ['', Validators.required]
    });

    readonly actions = computed<SubtopbarAction[]>(() => [
        {
            label: 'Nouvelle faculté',
            icon: 'pi pi-plus',
            severity: 'info',
            outlined: false,
            command: () => this.openCreateDialog(),
            permissions: writeAuthorities('academic:faculty:create'),
            mode: 'any'
        }
    ]);

    constructor() {
        resetPageOnChange(this.list.query, this.table);
        // Précédent / Suivant de la fiche : dans l'ordre affiché, recherche et filtres compris.
        effect(() => {
            const rows = this.list.rows();
            untracked(() =>
                this.detailNavigation.setContext({
                    scope: this.navigationScope,
                    listRoute: ['/academic/faculties'],
                    page: 0,
                    size: rows.length,
                    totalElements: rows.length,
                    totalPages: 1,
                    items: rows.map((faculty) => ({ id: faculty.id, label: `${faculty.code} — ${faculty.name}` }))
                })
            );
        });
        // Une ligne cochée ne doit jamais être cachée par un filtre.
        effect(() => {
            this.list.query();
            untracked(() => this.selected.set([]));
        });
    }

    ngOnInit(): void {
        this.load();
    }

    openDetail(faculty: Faculty): void {
        void this.router.navigate(['/academic/faculties', faculty.id]);
    }

    openCreateDialog(): void {
        this.form.reset({ code: '', name: '' });
        this.dialogVisible.set(true);
    }

    /**
     * Copie directe, sans fenêtre : code et nom suivis de « -COPIE » (« -COPIE2 »… s'il est pris).
     * Les programmes et le staff de direction ne sont pas copiés.
     */
    duplicate(faculty: Faculty): void {
        if (this.duplicating()) {
            return;
        }
        const code = copyCode(faculty.code, this.faculties().map((item) => item.code));
        const name = copyCode(faculty.name, this.faculties().map((item) => item.name));
        this.duplicating.set(faculty.id);
        this.facultyService.create(toFacultyPayload({ code, name })).subscribe({
            next: (copy) => {
                this.duplicating.set(null);
                this.academicCatalog.invalidateFaculties();
                this.load();
                this.showSuccess(`${faculty.code} dupliquée : ${copy.code}.`);
            },
            error: (error: HttpErrorResponse) => {
                this.duplicating.set(null);
                this.showError(apiErrorMessage(error, error.status === 409 ? `Une faculté porte déjà le code ${code}.` : 'Impossible de dupliquer la faculté.'));
            }
        });
    }

    closeDialog(): void {
        this.dialogVisible.set(false);
    }

    isInvalid(controlName: 'code' | 'name'): boolean {
        const control = this.form.controls[controlName];
        return control.invalid && (control.dirty || control.touched);
    }

    submit(): void {
        if (this.form.invalid) {
            this.form.markAllAsTouched();
            return;
        }

        const payload = toFacultyPayload(this.form.getRawValue());
        this.saving.set(true);

        this.facultyService.create(payload).subscribe({
            next: (faculty) => {
                this.saving.set(false);
                this.dialogVisible.set(false);
                this.academicCatalog.invalidateFaculties();
                this.load();
                this.showSuccess(`Faculté ${faculty.code} créée.`);
            },
            error: (error: HttpErrorResponse) => {
                this.saving.set(false);
                this.showError(apiErrorMessage(error, error.status === 409 ? `Une faculté porte déjà le code ${payload.code}.` : 'Impossible d’enregistrer la faculté.'));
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
            header: count > 1 ? `Supprimer ${count} facultés` : 'Supprimer une faculté',
            message: `Supprimer ${count > 1 ? `${count} facultés` : 'la faculté'} : ${bulkNames(rows.map((row) => row.code))} ?`,
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Supprimer',
            rejectLabel: 'Annuler',
            acceptButtonStyleClass: 'p-button-danger',
            rejectButtonStyleClass: 'p-button-text',
            accept: () => void this.deleteSelected(rows)
        });
    }

    private async deleteSelected(rows: Faculty[]): Promise<void> {
        this.deleting.set(true);
        const outcome = await runBulk(rows, (row) => firstValueFrom(this.facultyService.delete(row.id)));
        this.deleting.set(false);
        if (outcome.succeeded.length) {
            this.academicCatalog.invalidateFaculties();
        }
        const done = outcome.succeeded.length;
        const deleted = `${done} supprimée${done > 1 ? 's' : ''}`;
        if (!outcome.failed.length) {
            this.messageService.add({ severity: 'success', summary: 'Suppression', detail: deleted, life: 4000 });
        } else {
            const failures = outcome.failed.length;
            const reason = bulkFailureReason(outcome.failed[0].error, 'Cette faculté est encore utilisée.', 'Impossible de supprimer la faculté.');
            this.messageService.add({
                severity: done ? 'warn' : 'error',
                summary: 'Suppression',
                detail: `${deleted}, ${failures} échec${failures > 1 ? 's' : ''} (${outcome.failed[0].row.code} : ${reason})`,
                life: 8000
            });
        }
        this.load();
    }

    /** Actualiser : recharge les facultés. */
    load(): void {
        this.loading.set(true);

        this.facultyService.getAll().subscribe({
            next: (faculties) => {
                this.faculties.set([...faculties].sort((a, b) => a.name.localeCompare(b.name, 'fr')));
                this.selected.set([]);
                this.loading.set(false);
            },
            error: (error: HttpErrorResponse) => {
                this.faculties.set([]);
                this.selected.set([]);
                this.loading.set(false);
                this.showError(apiErrorMessage(error, 'Impossible de charger les facultés.'));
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
