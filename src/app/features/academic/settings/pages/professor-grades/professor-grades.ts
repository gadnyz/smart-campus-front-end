import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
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
import { ProfessorGrade, ProfessorGradeRequest } from '../../../models/professor-grade.model';
import { AcademicPermission } from '../../../permissions/permission.model';
import { ProfessorGradeService } from '../../../services/professor-grade.service';

/** Les colonnes des grades, déclarées une fois : affichage, recherche, filtres, export et import. */
export const PROFESSOR_GRADE_COLUMNS: ColumnDef<ProfessorGrade>[] = [
    { key: 'code', label: 'Code', type: 'text', value: (row) => row.code, searchable: true, hideable: false, import: { required: true, example: 'ASS' } },
    { key: 'name', label: 'Nom', type: 'text', value: (row) => row.name, searchable: true, exportWidth: 2, import: { required: true, example: 'Assistant' } }
];

/** Le corps de `POST` et `PUT /professor-grades`, construit au même endroit pour le formulaire, l'import et la duplication. */
export function toProfessorGradePayload(source: { code: string; name: string }): ProfessorGradeRequest {
    return { code: source.code.trim(), name: source.name.trim() };
}

/**
 * Les grades des professeurs — onglet des Paramètres académiques : une seule page qui porte la
 * liste, le dialogue de création/modification, l'import Excel, la duplication (directe, code et nom
 * suivis de « -COPIE ») et la suppression, unitaire ou groupée. Pas de page de détail : pas de clic
 * sur la ligne. Les cases servent aussi à choisir les lignes à imprimer et exporter.
 */
@Component({
    selector: 'app-professor-grades',
    standalone: true,
    imports: [ReactiveFormsModule, TableModule, ButtonModule, ToastModule, ConfirmDialogModule, DialogModule, InputTextModule, ContentSubtopbar, BulkActions, DataFilter, TableToolbar],
    templateUrl: './professor-grades.html',
    styleUrl: './professor-grades.scss',
    providers: [ConfirmationService, MessageService],
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProfessorGradesPage implements OnInit {
    private readonly professorGradeService = inject(ProfessorGradeService);
    private readonly confirmationService = inject(ConfirmationService);
    private readonly messageService = inject(MessageService);
    private readonly permissionService = inject(PermissionService);
    private readonly fb = inject(FormBuilder);

    readonly grades = signal<ProfessorGrade[]>([]);
    /** Recherche, filtres et colonnes affichées, filtrés dans le navigateur. */
    readonly list = listState(PROFESSOR_GRADE_COLUMNS, this.grades);
    private readonly table = viewChild(Table);
    readonly loading = signal(false);
    readonly saving = signal(false);
    readonly dialogVisible = signal(false);
    readonly editingId = signal<string | null>(null);

    /** Grades cochés ; vidé quand la recherche ou les filtres changent, et après chaque rechargement. */
    readonly selected = signal<ProfessorGrade[]>([]);
    readonly deleting = signal(false);
    /** Identifiant du grade en cours de duplication : son bouton tourne, pas de double envoi. */
    readonly duplicating = signal<string | null>(null);
    /** Lignes imprimées et exportées : les cochées s'il y en a, dans l'ordre affiché (pas celui des clics). */
    readonly printedRows = computed(() => {
        const ids = new Set(this.selected().map((grade) => grade.id));
        return ids.size ? this.list.rows().filter((grade) => ids.has(grade.id)) : this.list.rows();
    });
    readonly printSelection = computed(() => (this.selected().length ? { count: this.printedRows().length, total: this.list.rows().length } : null));

    readonly dialogTitle = computed(() => (this.editingId() ? 'Modifier le grade' : 'Nouveau grade'));

    readonly canCreate = computed(() => this.permissionService.hasAnyPermission([AcademicPermission.ProfessorGradeCreateAll]));
    readonly canUpdate = computed(() => this.permissionService.hasAnyPermission([AcademicPermission.ProfessorGradeUpdateAll]));
    readonly canDelete = computed(() => this.permissionService.hasAnyPermission([AcademicPermission.ProfessorGradeDeleteAll]));

    readonly bulkActions = computed<BulkAction[]>(() =>
        allowedBulkActions(this.permissionService, [
            { label: 'Supprimer', icon: 'pi pi-trash', severity: 'danger', permissions: [AcademicPermission.ProfessorGradeDeleteAll], command: () => this.confirmDeleteSelected() }
        ])
    );

    /** Import Excel, pour qui peut créer des grades : une ligne = un grade. */
    readonly importConfig = computed<ImportConfig<ProfessorGrade> | null>(() =>
        this.canCreate()
            ? {
                  title: 'Importer des grades',
                  templateName: 'grades-professeurs',
                  columns: PROFESSOR_GRADE_COLUMNS,
                  save: (record) => firstValueFrom(this.professorGradeService.create(toProfessorGradePayload({ code: String(record['code']), name: String(record['name']) })))
              }
            : null
    );

    readonly form = this.fb.nonNullable.group({
        code: ['', Validators.required],
        name: ['', Validators.required]
    });

    readonly actions = computed<SubtopbarAction[]>(() => [
        {
            label: 'Nouveau grade',
            icon: 'pi pi-plus',
            severity: 'info',
            outlined: false,
            command: () => this.openCreateDialog(),
            permissions: [AcademicPermission.ProfessorGradeCreateAll],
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
        this.form.reset({ code: '', name: '' });
        this.dialogVisible.set(true);
    }

    openEditDialog(grade: ProfessorGrade): void {
        this.editingId.set(grade.id);
        this.form.reset({ code: grade.code, name: grade.name });
        this.dialogVisible.set(true);
    }

    closeDialog(): void {
        this.dialogVisible.set(false);
        this.editingId.set(null);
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

        const payload = toProfessorGradePayload(this.form.getRawValue());
        const editingId = this.editingId();
        this.saving.set(true);

        const request$ = editingId ? this.professorGradeService.update(editingId, payload) : this.professorGradeService.create(payload);

        request$.subscribe({
            next: (grade) => {
                this.saving.set(false);
                this.dialogVisible.set(false);
                this.editingId.set(null);
                this.load();
                this.showSuccess(editingId ? `Grade ${grade.code} modifié.` : `Grade ${grade.code} créé.`);
            },
            error: (error: HttpErrorResponse) => {
                this.saving.set(false);
                this.showError(
                    (readableApiText(error.error?.detail ?? '') || null) ?? (error.status === 409 ? 'Ce code de grade existe déjà.' : 'Impossible d’enregistrer le grade.')
                );
            }
        });
    }

    /** Copie directe, sans fenêtre : code et nom suivis de « -COPIE » (« -COPIE2 »… s'ils sont pris). */
    duplicate(grade: ProfessorGrade): void {
        if (this.duplicating()) {
            return;
        }
        const code = copyCode(grade.code, this.grades().map((item) => item.code));
        const name = copyCode(grade.name, this.grades().map((item) => item.name));
        this.duplicating.set(grade.id);
        this.professorGradeService.create(toProfessorGradePayload({ code, name })).subscribe({
            next: (copy) => {
                this.duplicating.set(null);
                this.load();
                this.showSuccess(`${grade.code} dupliqué : ${copy.code}.`);
            },
            error: (error: HttpErrorResponse) => {
                this.duplicating.set(null);
                this.showError(apiErrorMessage(error, error.status === 409 ? `Un grade porte déjà le code ${code}.` : 'Impossible de dupliquer le grade.'));
            }
        });
    }

    confirmDelete(grade: ProfessorGrade): void {
        this.confirmationService.confirm({
            header: 'Supprimer le grade',
            message: `Supprimer ${grade.code} — ${grade.name} ?`,
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Supprimer',
            rejectLabel: 'Annuler',
            acceptButtonStyleClass: 'p-button-danger',
            rejectButtonStyleClass: 'p-button-text',
            accept: () => this.delete(grade)
        });
    }

    private delete(grade: ProfessorGrade): void {
        this.professorGradeService.delete(grade.id).subscribe({
            next: () => {
                this.load();
                this.showSuccess(`Grade ${grade.code} supprimé.`);
            },
            error: (error: HttpErrorResponse) => {
                this.showError(apiErrorMessage(error, 'Impossible de supprimer ce grade.'));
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
            header: count > 1 ? `Supprimer ${count} grades` : 'Supprimer un grade',
            message: `Supprimer ${count > 1 ? `${count} grades` : 'le grade'} : ${bulkNames(rows.map((row) => row.code))} ?`,
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Supprimer',
            rejectLabel: 'Annuler',
            acceptButtonStyleClass: 'p-button-danger',
            rejectButtonStyleClass: 'p-button-text',
            accept: () => void this.deleteSelected(rows)
        });
    }

    private async deleteSelected(rows: ProfessorGrade[]): Promise<void> {
        this.deleting.set(true);
        const outcome = await runBulk(rows, (row) => firstValueFrom(this.professorGradeService.delete(row.id)));
        this.deleting.set(false);
        const done = outcome.succeeded.length;
        const deleted = `${done} supprimé${done > 1 ? 's' : ''}`;
        if (!outcome.failed.length) {
            this.messageService.add({ severity: 'success', summary: 'Suppression', detail: deleted, life: 4000 });
        } else {
            const failures = outcome.failed.length;
            const reason = bulkFailureReason(outcome.failed[0].error, 'Ce grade est encore porté par des professeurs.', 'Impossible de supprimer le grade.');
            this.messageService.add({
                severity: done ? 'warn' : 'error',
                summary: 'Suppression',
                detail: `${deleted}, ${failures} échec${failures > 1 ? 's' : ''} (${outcome.failed[0].row.code} : ${reason})`,
                life: 8000
            });
        }
        this.load();
    }

    /** Actualiser : recharge les grades, triés par code. */
    load(): void {
        this.loading.set(true);

        this.professorGradeService.getAll().subscribe({
            next: (grades) => {
                this.grades.set([...grades].sort((a, b) => a.code.localeCompare(b.code, 'fr')));
                this.selected.set([]);
                this.loading.set(false);
            },
            error: (error: HttpErrorResponse) => {
                this.grades.set([]);
                this.selected.set([]);
                this.loading.set(false);
                this.showError(apiErrorMessage(error, 'Impossible de charger les grades.'));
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
