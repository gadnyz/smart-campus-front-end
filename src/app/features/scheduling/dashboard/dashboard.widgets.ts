import { DashboardWidget } from '@/app/core/modules/app-feature.model';
import { AcademicPermission } from '@/app/features/academic/permissions/permission.model';
import { SchedulingPermission } from '../permissions/permission.model';

/**
 * Tableau de bord de l'étudiant : horaire personnel. Les deux droits `:own` ensemble désignent
 * l'étudiant (le professeur a l'horaire personnel, pas la fiche étudiant).
 */
const STUDENT_ONLY = [SchedulingPermission.TimetableEntryReadOwn, AcademicPermission.StudentReadOwn];

export const schedulingDashboardWidgets: DashboardWidget[] = [
    {
        key: 'scheduling-student-today',
        title: 'Aujourd’hui',
        module: 'scheduling',
        loadComponent: () => import('./components/student-today-widget').then((m) => m.StudentTodayWidget),
        permissions: STUDENT_ONLY,
        mode: 'all',
        size: 'md',
        order: 1
    },
    {
        key: 'scheduling-student-week',
        title: 'Ma semaine',
        module: 'scheduling',
        loadComponent: () => import('./components/student-week-widget').then((m) => m.StudentWeekWidget),
        permissions: STUDENT_ONLY,
        mode: 'all',
        size: 'full',
        order: 3
    }
];
