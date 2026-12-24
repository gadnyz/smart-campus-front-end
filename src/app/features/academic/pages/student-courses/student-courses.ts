import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ContentSubtopbar } from '@/app/shared/ui/content-subtopbar/content-subtopbar';
import { Course } from '../../models/course.model';
import { CourseService } from '../../services/course.service';

/**
 * « Mes cours » de l'étudiant : la liste des cours de sa promotion, en lecture seule. L'API
 * limite `GET /courses` à sa promotion (`course:read:promotion`) ; chaque cours ouvre sa fiche.
 */
@Component({
    selector: 'app-student-courses',
    standalone: true,
    imports: [ContentSubtopbar, RouterLink],
    templateUrl: './student-courses.html',
    styleUrl: './student-courses.scss',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class StudentCoursesPage implements OnInit {
    private readonly courseService = inject(CourseService);
    private readonly destroyRef = inject(DestroyRef);

    readonly loading = signal(true);
    readonly failed = signal(false);
    readonly courses = signal<Course[]>([]);

    ngOnInit(): void {
        this.courseService
            .getAll()
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: (courses) => {
                    this.courses.set([...courses].sort((a, b) => a.name.localeCompare(b.name, 'fr')));
                    this.loading.set(false);
                },
                error: () => {
                    this.failed.set(true);
                    this.loading.set(false);
                }
            });
    }
}
