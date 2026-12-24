import { DashboardWidget } from '@/app/core/modules/app-feature.model';
import { AcademicPermission } from '@/app/features/academic/permissions/permission.model';
import { AdmissionManage, AdmissionPermission } from '../permissions/permission.model';
import { CandidateStatsWidget } from './components/candidate-stats-widget';

/**
 * Tableau de bord du candidat : son propre dossier. Masqué pour le personnel des admissions
 * (le secrétariat a aussi `candidate:read:own`) et pour l'étudiant, qui a son propre tableau de bord.
 */
const CANDIDATE_ONLY = {
    permissions: [AdmissionPermission.AdmissionCandidateReadOwn],
    hiddenWhenPermissions: [...AdmissionManage.Candidate, AcademicPermission.StudentReadOwn],
    hiddenWhenMode: 'any'
} as const;

export const admissionDashboardWidgets: DashboardWidget[] = [
    {
        key: 'admission-candidate-stats',
        title: 'Candidatures',
        module: 'admission',
        component: CandidateStatsWidget,
        permissions: AdmissionManage.Candidate,
        mode: 'any',
        size: 'sm',
        order: 16
    },
    {
        key: 'admission-candidate-progress',
        title: 'Où en est ma candidature',
        module: 'admission',
        loadComponent: () => import('./components/candidate-progress-widget').then((m) => m.CandidateProgressWidget),
        ...CANDIDATE_ONLY,
        size: 'full',
        order: 1
    },
    {
        key: 'admission-candidate-documents',
        title: 'Pièces du dossier',
        module: 'admission',
        loadComponent: () => import('./components/candidate-documents-widget').then((m) => m.CandidateDocumentsWidget),
        ...CANDIDATE_ONLY,
        size: 'md',
        order: 2
    },
    {
        key: 'admission-candidate-choice',
        title: 'Mon choix',
        module: 'admission',
        loadComponent: () => import('./components/candidate-choice-widget').then((m) => m.CandidateChoiceWidget),
        ...CANDIDATE_ONLY,
        size: 'md',
        order: 3
    }
];
