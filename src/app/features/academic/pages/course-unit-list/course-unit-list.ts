import { CommonModule } from '@angular/common';
import { apiErrorMessage } from '@/app/shared/http/api-error';
import { writeAuthorities } from '@/app/core/permissions/permission-scope';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { Table, TableModule } from 'primeng/table';
import { ToastModule } from 'primeng/toast';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { ContentSubtopbar, SubtopbarAction } from '@/app/shared/ui/content-subtopbar/content-subtopbar';
import { CourseUnit, CourseUnitDetail, KnowledgeSkillsBloc, UE_BLOC_OPTIONS, blocLabel } from '../../models/course-unit.model';
import { Observable, map, of, switchMap } from 'rxjs';
import { Faculty } from '../../models/faculty.model';
import { Program } from '../../models/program.model';
import { CourseUnitService } from '../../services/course-unit.service';
import { FacultyService } from '../../services/faculty.service';
import { ProgramService } from '../../services/program.service';
import { FacultyScopeService } from '@/app/core/auth/services/faculty-scope.service';
import { levelLabel } from '../../utils/promotion-label';

/**
 * Une ligne de la liste : une UE du catalogue de la faculté, ou une UE du curriculum de la
 * promotion choisie (avec alors son bloc, ses cours et leurs crédits dans cette promotion).
 */
export interface CourseUnitRow {
    id: string;
    code: string;
    /** Promotions où l'UE est inscrite, en clair ; mode catalogue. */
    promotions: string;
    /** Mode promotion. */
    bloc: KnowledgeSkillsBloc | null;
    courseCount: number | null;
    credits: number | null;
}

@Component({
    selector: 'app-course-unit-list',
    standalone: true,
    imports: [
        CommonModule,
        FormsModule,
        ReactiveFormsModule,
        TableModule,
        ButtonModule,
        ToastModule,
        DialogModule,
        InputTextModule,
        SelectModule,
        IconFieldModule,
        InputIconModule,
        ContentSubtopbar
    ],
    templateUrl: './course-unit-list.html',
    styleUrl: './course-unit-list.scss',
    providers: [MessageService]
})
export class CourseUnitListPage implements OnInit {
    private readonly courseUnitService = inject(CourseUnitService);
    private readonly facultyService = inject(FacultyService);
    private readonly programService = inject(ProgramService);
    private readonly router = inject(Router);
    private readonly messageService = inject(MessageService);
    private readonly permissionService = inject(PermissionService);
    private readonly fb = inject(FormBuilder);
    private readonly facultyScope = inject(FacultyScopeService);
    readonly facultyLocked = computed(() => this.facultyScope.isScopedFor('academic:course-unit:read'));

    readonly units = signal<CourseUnitRow[]>([]);
    readonly faculties = signal<Faculty[]>([]);
    readonly programs = signal<Program[]>([]);
    readonly selectedFacultyId = signal<string | null>(null);
    readonly selectedProgramId = signal<string | null>(null);
    readonly selectedProgramLevelId = signal<string | null>(null);
    readonly scopedFacultyId = signal<string | null>(null);
    readonly loading = signal(false);
    readonly saving = signal(false);
    readonly dialogVisible = signal(false);
    readonly editingId = signal<string | null>(null);
    /** Bloc de l'UE en cours de modification, pour ne changer le curriculum que s'il a bougé. */
    private editingBloc: KnowledgeSkillsBloc | null = null;

    readonly blocOptions = UE_BLOC_OPTIONS;

    readonly canUpdate = computed(() =>
        this.permissionService.canWrite('academic:course-unit:update')
    );

    readonly dialogTitle = computed(() => (this.editingId() ? 'Modifier l’UE' : 'Nouvelle UE'));

    /** Liste par promotion (bloc, cours, crédits) dès qu'un niveau est choisi ; sinon catalogue. */
    readonly promotionMode = computed(() => !!this.selectedProgramLevelId());

    readonly emptyMessage = computed(() => (this.selectedFacultyId() ? 'Aucune UE.' : 'Choisissez une faculté.'));

    /** En modification, le bloc ne se change que pour la promotion affichée. */
    readonly editingInPromotion = computed(() => !!this.editingId() && this.promotionMode());

    readonly facultyOptions = computed(() =>
        this.faculties().map((faculty) => ({
            label: `${faculty.name}`,
            value: faculty.id
        }))
    );

    readonly programOptions = computed(() =>
        this.programs().map((program) => ({
            label: `${program.name}`,
            value: program.id
        }))
    );

    readonly programLevelOptions = computed(() => this.toLevelOptions(this.selectedProgramId()));

    /**
     * Création : les seuls champs de `POST /course-units` (faculté, code). L'inscription dans une
     * promotion se fait depuis la fiche de l'UE. Modification depuis une promotion : le code et
     * le bloc dans cette promotion.
     */
    readonly form = this.fb.nonNullable.group({
        faculty_id: [null as string | null, Validators.required],
        code: ['', Validators.required],
        knowledge_skills_bloc: [null as KnowledgeSkillsBloc | null]
    });

    readonly actions = computed<SubtopbarAction[]>(() => [
        {
            label: 'Nouvelle UE',
            icon: 'pi pi-plus',
            severity: 'info',
            outlined: false,
            command: () => this.openCreateDialog(),
            permissions: writeAuthorities('academic:course-unit:create')
        }
    ]);

    ngOnInit(): void {
        const locked = this.facultyScope.scopedIdFor('academic:course-unit:read');
        if (locked) {
            this.scopedFacultyId.set(locked);
            this.selectedFacultyId.set(locked);
            this.form.controls.faculty_id.disable({ emitEvent: false });
            this.facultyService.getById(locked).subscribe({
                next: (faculty) => this.faculties.set([faculty]),
                error: () => void this.router.navigate(['/notfound'])
            });
            this.loadPrograms(locked, () => this.load());
            return;
        }

        this.facultyService.getAll().subscribe({
            next: (faculties) =>
                this.faculties.set([...faculties].sort((a, b) => a.name.localeCompare(b.name)))
        });
        const working = this.facultyScope.workingFacultyId();
        if (working) {
            this.onFacultyFilterChange(working);
        }
    }

    private syncBlocValidator(): void {
        const required = this.editingInPromotion();
        this.form.controls.knowledge_skills_bloc.setValidators(required ? Validators.required : null);
        this.form.controls.knowledge_skills_bloc.updateValueAndValidity({ emitEvent: false });
    }

    onGlobalFilter(table: Table, event: Event): void {
        table.filterGlobal((event.target as HTMLInputElement).value, 'contains');
    }

    onFacultyFilterChange(facultyId: string | null): void {
        if (!this.facultyLocked()) {
            this.facultyScope.rememberFaculty(facultyId);
        }
        this.selectedFacultyId.set(facultyId);
        this.selectedProgramId.set(null);
        this.selectedProgramLevelId.set(null);
        this.units.set([]);
        this.loadPrograms(facultyId, () => this.load());
    }

    onProgramFilterChange(programId: string | null): void {
        this.selectedProgramId.set(programId);
        this.selectedProgramLevelId.set(null);
        this.load();
    }

    onProgramLevelFilterChange(programLevelId: string | null): void {
        this.selectedProgramLevelId.set(programLevelId);
        this.load();
    }

    openDetail(unit: CourseUnitRow): void {
        const promotion = this.selectedProgramLevelId();
        void this.router.navigate(['/academic/course-units', unit.id], promotion ? { queryParams: { promotion } } : {});
    }

    openCreateDialog(): void {
        this.editingId.set(null);
        this.editingBloc = null;
        this.enableFaculty();
        this.form.reset(
            { faculty_id: this.scopedFacultyId() ?? this.selectedFacultyId(), code: '', knowledge_skills_bloc: null },
            { emitEvent: false }
        );
        this.syncBlocValidator();
        this.dialogVisible.set(true);
    }

    openEditDialog(unit: CourseUnitRow): void {
        this.editingId.set(unit.id);
        this.editingBloc = unit.bloc;
        this.form.reset(
            { faculty_id: this.selectedFacultyId(), code: unit.code, knowledge_skills_bloc: unit.bloc },
            { emitEvent: false }
        );
        this.syncBlocValidator();
        // La faculté d'une UE ne change pas (`PUT /course-units/{id}` ne prend que le code).
        this.form.controls.faculty_id.disable({ emitEvent: false });
        this.dialogVisible.set(true);
    }

    closeDialog(): void {
        this.dialogVisible.set(false);
        this.editingId.set(null);
        this.enableFaculty();
    }

    submit(): void {
        if (this.form.invalid) {
            this.form.markAllAsTouched();
            return;
        }

        const raw = this.form.getRawValue();
        const code = raw.code.trim();
        const bloc = raw.knowledge_skills_bloc;
        const programLevelId = this.selectedProgramLevelId();
        const facultyId = raw.faculty_id as string;
        const editingId = this.editingId();
        this.saving.set(true);

        const request$: Observable<string> = editingId
            ? this.courseUnitService.update(editingId, { code }).pipe(
                  switchMap((unit) =>
                      !programLevelId || !bloc || bloc === this.editingBloc
                          ? of(unit.code)
                          : this.courseUnitService.changeBloc(editingId, programLevelId, bloc).pipe(map(() => unit.code))
                  )
              )
            : this.courseUnitService.create({ code, faculty_id: facultyId }).pipe(map((unit) => unit.code));

        request$.subscribe({
            next: (savedCode) => {
                this.saving.set(false);
                this.dialogVisible.set(false);
                this.editingId.set(null);
                this.enableFaculty();
                this.load();
                this.showSuccess(editingId ? `UE ${savedCode} modifiée.` : `UE ${savedCode} créée.`);
            },
            error: (error: HttpErrorResponse) => {
                this.saving.set(false);
                this.showError(apiErrorMessage(error, 'Impossible d’enregistrer l’UE.'));
            }
        });
    }

    private enableFaculty(): void {
        if (!this.scopedFacultyId()) {
            this.form.controls.faculty_id.enable({ emitEvent: false });
        }
    }

    blocLabel(bloc: string | null): string {
        return blocLabel(bloc);
    }

    private toLevelOptions(programId: string | null): { label: string; value: string }[] {
        const program = this.programs().find((item) => item.id === programId);

        return (program?.levels ?? []).map((item) => ({
            label: levelLabel(item.level),
            value: item.id
        }));
    }

    private loadPrograms(facultyId: string | null, then?: () => void): void {
        if (!facultyId) {
            this.programs.set([]);
            then?.();
            return;
        }

        this.programService.getByFaculty(facultyId).subscribe({
            next: (programs) => {
                this.programs.set(programs);
                then?.();
            },
            error: () => {
                this.programs.set([]);
                then?.();
            }
        });
    }

    /** « Programme L1 » pour chaque promotion de la faculté. */
    private promotionLabels(): Map<string, string> {
        const labels = new Map<string, string>();
        for (const program of this.programs()) {
            for (const level of program.levels ?? []) {
                labels.set(level.id, `${program.name} ${levelLabel(level.level)}`);
            }
        }
        return labels;
    }

    private toCatalogueRow(unit: CourseUnitDetail, labels: Map<string, string>): CourseUnitRow {
        const promotions = (unit.curriculum ?? []).map((entry) => labels.get(entry.program_level_id) ?? '').filter(Boolean);
        return { id: unit.id, code: unit.code, promotions: promotions.sort().join(', '), bloc: null, courseCount: null, credits: null };
    }

    private toPromotionRow(unit: CourseUnit): CourseUnitRow {
        const courses = unit.courses ?? [];
        return {
            id: unit.id,
            code: unit.code,
            promotions: '',
            bloc: unit.knowledge_skills_bloc,
            courseCount: courses.length,
            credits: courses.reduce((total, course) => total + (course.credits ?? 0), 0)
        };
    }

    private load(): void {
        const programLevelId = this.selectedProgramLevelId();
        const facultyId = this.selectedFacultyId();

        if (!programLevelId && !facultyId) {
            this.units.set([]);
            return;
        }

        const rows$: Observable<CourseUnitRow[]> = programLevelId
            ? this.courseUnitService.getByProgramLevel(programLevelId).pipe(map((units) => units.map((unit) => this.toPromotionRow(unit))))
            : this.courseUnitService.getCatalogue(facultyId as string).pipe(
                  map((units) => {
                      const labels = this.promotionLabels();
                      return units.map((unit) => this.toCatalogueRow(unit, labels));
                  })
              );

        this.loading.set(true);
        rows$.subscribe({
            next: (units) => {
                this.units.set([...units].sort((a, b) => a.code.localeCompare(b.code)));
                this.loading.set(false);
            },
            error: (error: HttpErrorResponse) => {
                this.units.set([]);
                this.loading.set(false);
                this.showError(apiErrorMessage(error, 'Impossible de charger les UE.'));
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
