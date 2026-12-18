import { requiredDocuments } from '../components/candidate-dossier/candidate-dossier.model';
import { CandidateResponse } from '../models/candidate.model';

export type ProgressStepState = 'done' | 'current' | 'todo' | 'failed';

export interface ProgressStep {
    label: string;
    state: ProgressStepState;
}

export interface CandidateProgress {
    steps: ProgressStep[];
    provided: number;
    required: number;
    missing: string[];
    /** Le candidat peut encore modifier son dossier et déposer des pièces. */
    editable: boolean;
    /** Ce qu'il doit savoir ou faire maintenant. */
    message: string;
}

/**
 * Avancement d'une candidature, du point de vue du candidat :
 * Envoyée → Pièces déposées → En examen → Décision.
 */
export function candidateProgress(candidate: CandidateResponse): CandidateProgress {
    const documents = requiredDocuments(candidate);
    const missing = documents.filter((item) => !item.document).map((item) => item.label);
    const provided = documents.length - missing.length;
    const status = candidate.candidature.status;
    const editable = status === 'DRAFT' || status === 'PENDING';
    const complete = missing.length === 0;
    const decided = status === 'VALIDATED' || status === 'REJECTED' || status === 'CANCELLED';

    const steps: ProgressStep[] = [
        { label: 'Envoyée', state: 'done' },
        { label: 'Pièces déposées', state: complete || decided ? 'done' : 'current' },
        { label: 'En examen', state: decided ? 'done' : status === 'PENDING' && complete ? 'current' : 'todo' },
        {
            label: status === 'VALIDATED' ? 'Admis' : status === 'REJECTED' ? 'Non retenue' : status === 'CANCELLED' ? 'Annulée' : 'Décision',
            state: status === 'VALIDATED' ? 'done' : status === 'REJECTED' || status === 'CANCELLED' ? 'failed' : 'todo'
        }
    ];

    const missingText = `Il manque ${missing.length} pièce${missing.length > 1 ? 's' : ''} : ${missing.join(', ')}.`;
    const message = {
        DRAFT: complete
            ? 'Votre dossier est complet. Il sera examiné par le service des admissions.'
            : `Votre dossier n’est pas encore complet. ${missingText}`,
        PENDING: complete
            ? 'Votre dossier est en cours d’examen par le service des admissions. Vous recevrez un e-mail dès la décision.'
            : `Votre dossier est en cours d’examen. ${missingText}`,
        VALIDATED: 'Félicitations, votre admission est confirmée.',
        REJECTED: 'Votre candidature n’a pas été retenue. Le motif vous a été envoyé par e-mail.',
        CANCELLED: 'Votre candidature a été annulée. Contactez le service des admissions pour toute question.'
    }[status];

    return { steps, provided, required: documents.length, missing, editable, message };
}
