import { Routes } from '@angular/router';
import { permissionGuard } from '@/app/core/permissions/permission.guard';
import { AcademicManage, AcademicPermission } from './permissions/permission.model';
import { AcademicHomeRedirect } from './pages/academic-home-redirect/academic-home-redirect';
import { FacultyListPage } from './pages/faculty-list/faculty-list';
import { FacultyDetailPage } from './pages/faculty-detail/faculty-detail';
import { CourseListPage } from './pages/course-list/course-list';
import { CourseDetailPage } from './pages/course-detail/course-detail';
import { CourseUnitListPage } from './pages/course-unit-list/course-unit-list';
import { CourseUnitDetailPage } from './pages/course-unit-detail/course-unit-detail';
import { ProfessorListPage } from './pages/professor-list/professor-list';
import { ProfessorDetailPage } from './pages/professor-detail/professor-detail';
import { StudentListPage } from './pages/student-list/student-list';
import { StudentDetailPage } from './pages/student-detail/student-detail';
import { MyCoursesPage } from './pages/my-courses/my-courses';
import { StudentCoursesPage } from './pages/student-courses/student-courses';
import { StudentCourseDetailPage } from './pages/student-course-detail/student-course-detail';


/**
 * Écrans de gestion : une écriture sur la ressource à une portée de gestion (promotion, programme,
 * faculté, tout) ou la lecture de tout (`AcademicManage`). Les écrans personnels restent en `:own`.
 */
export default [
    {
        path: 'my-faculty',
        component: FacultyDetailPage,
        canActivate: [permissionGuard],
        data: {
            permissions: [AcademicPermission.FacultyReadOwn],
            ownFaculty: true
        }
    },
    {
        path: 'faculties',
        component: FacultyListPage,
        canActivate: [permissionGuard],
        data: {
            permissions: AcademicManage.Faculty,
            mode: 'any'
        }
    },
    {
        path: 'faculties/:id',
        component: FacultyDetailPage,
        canActivate: [permissionGuard],
        data: {
            permissions: [...AcademicManage.Faculty, AcademicPermission.FacultyReadOwn],
            mode: 'any'
        }
    },
    {
        path: 'course-units',
        component: CourseUnitListPage,
        canActivate: [permissionGuard],
        data: {
            permissions: AcademicManage.CourseUnit,
            mode: 'any'
        }
    },
    {
        path: 'course-units/:id',
        component: CourseUnitDetailPage,
        canActivate: [permissionGuard],
        data: {
            permissions: AcademicManage.CourseUnit,
            mode: 'any'
        }
    },
    {
        path: 'courses',
        component: CourseListPage,
        canActivate: [permissionGuard],
        data: {
            permissions: AcademicManage.Course,
            mode: 'any'
        }
    },
    {
        path: 'courses/:id',
        component: CourseDetailPage,
        canActivate: [permissionGuard],
        data: {
            permissions: [...AcademicManage.Course, AcademicPermission.CourseReadOwn, AcademicPermission.ProfessorReadOwn],
            mode: 'any'
        }
    },
    {
        // Les cours de la promotion de l'étudiant connecté.
        path: 'my-studies',
        component: StudentCoursesPage,
        canActivate: [permissionGuard],
        data: {
            permissions: [AcademicPermission.StudentReadOwn, AcademicPermission.CourseReadPromotion],
            mode: 'all'
        }
    },
    {
        path: 'my-studies/:id',
        component: StudentCourseDetailPage,
        canActivate: [permissionGuard],
        data: {
            permissions: [AcademicPermission.StudentReadOwn, AcademicPermission.CourseReadPromotion],
            mode: 'all'
        }
    },
    {
        path: 'my-courses',
        component: MyCoursesPage,
        canActivate: [permissionGuard],
        data: {
            permissions: [AcademicPermission.CourseReadOwn, AcademicPermission.ProfessorReadOwn],
            mode: 'any'
        }
    },
    {
        path: 'professors',
        component: ProfessorListPage,
        canActivate: [permissionGuard],
        data: {
            permissions: AcademicManage.Professor,
            mode: 'any',
            // Le back refuse les professeurs aux étudiants, malgré leur droit `professor:read:faculty`.
            hiddenWhenPermissions: [AcademicPermission.StudentReadOwn]
        }
    },
    {
        path: 'professors/:id',
        component: ProfessorDetailPage,
        canActivate: [permissionGuard],
        data: {
            permissions: [...AcademicManage.Professor, AcademicPermission.ProfessorReadOwn],
            mode: 'any',
            // Le back refuse les professeurs aux étudiants, malgré leur droit `professor:read:faculty`.
            hiddenWhenPermissions: [AcademicPermission.StudentReadOwn]
        }
    },
    {
        path: 'students',
        component: StudentListPage,
        canActivate: [permissionGuard],
        data: {
            permissions: AcademicManage.Student,
            mode: 'any'
        }
    },
    {
        path: 'students/:id',
        component: StudentDetailPage,
        canActivate: [permissionGuard],
        data: {
            permissions: AcademicManage.Student,
            mode: 'any'
        }
    },
    { path: '', component: AcademicHomeRedirect }
] as Routes;