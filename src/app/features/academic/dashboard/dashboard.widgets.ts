import { DashboardWidget } from '@/app/core/modules/app-feature.model';
import { AcademicManage, AcademicPermission } from '../permissions/permission.model';
import { FacultyStatsWidget } from './components/faculty-stats-widget';
import { ProfessorStatsWidget } from './components/professor-stats-widget';

export const academicDashboardWidgets: DashboardWidget[] = [
    {
        key: 'academic-faculty-stats',
        title: 'Facultés',
        module: 'academic',
        component: FacultyStatsWidget,
        permissions: AcademicManage.Faculty,
        mode: 'any',
        size: 'sm',
        order: 15
    },
    {
        key: 'academic-professor-stats',
        title: 'Professeurs',
        module: 'academic',
        component: ProfessorStatsWidget,
        permissions: AcademicManage.Professor,
        mode: 'any',
        hiddenWhenPermissions: [AcademicPermission.StudentReadOwn],
        size: 'sm',
        order: 16
    },
    // Étudiant : fiche personnelle (le droit `student:read:own` n'est donné qu'au profil Étudiant).
    {
        key: 'academic-student-enrollment',
        title: 'Mon inscription',
        module: 'academic',
        loadComponent: () => import('./components/student-enrollment-widget').then((m) => m.StudentEnrollmentWidget),
        permissions: [AcademicPermission.StudentReadOwn],
        size: 'md',
        order: 2
    }
];
