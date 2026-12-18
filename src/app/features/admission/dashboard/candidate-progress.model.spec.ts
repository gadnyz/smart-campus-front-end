import { CandidateDocumentType, CandidateResponse, CandidatureStatus } from '../models/candidate.model';
import { candidateProgress } from './candidate-progress.model';

function candidate(status: CandidatureStatus, types: CandidateDocumentType[]): CandidateResponse {
    return {
        candidature: { type: 'NEW', status, submitted_at: '2026-10-02T09:00:00Z' },
        documents: types.map((type, index) => ({ id: `d${index}`, document_type: type, file_url: '', file_name: '', content_type: '', uploaded_at: '' }))
    } as unknown as CandidateResponse;
}

const ALL: CandidateDocumentType[] = ['ID_CARD', 'DIPLOMA', 'TRANSCRIPT', 'PAYMENT_SLIP'];

describe('candidateProgress', () => {
    it('met en avant les pièces manquantes d’un brouillon', () => {
        const progress = candidateProgress(candidate('DRAFT', ['ID_CARD', 'PHOTO']));
        expect(progress.steps.map((step) => step.state)).toEqual(['done', 'current', 'todo', 'todo']);
        expect(progress.provided).toBe(1);
        expect(progress.missing).toEqual(['Diplôme', 'Bulletins / Relevés de notes', 'Preuve de paiement']);
        expect(progress.editable).toBeTrue();
        expect(progress.message).toContain('Il manque 3 pièces');
    });

    it('place un dossier complet en examen', () => {
        const progress = candidateProgress(candidate('PENDING', ALL));
        expect(progress.steps.map((step) => step.state)).toEqual(['done', 'done', 'current', 'todo']);
        expect(progress.message).toContain('en cours d’examen');
    });

    it('termine la frise à l’admission, sans modification possible', () => {
        const progress = candidateProgress(candidate('VALIDATED', ALL));
        expect(progress.steps.map((step) => step.state)).toEqual(['done', 'done', 'done', 'done']);
        expect(progress.steps[3].label).toBe('Admis');
        expect(progress.editable).toBeFalse();
    });

    it('signale un rejet sur la dernière étape', () => {
        const progress = candidateProgress(candidate('REJECTED', ['ID_CARD']));
        expect(progress.steps[3]).toEqual({ label: 'Non retenue', state: 'failed' });
        expect(progress.steps[1].state).toBe('done');
        expect(progress.editable).toBeFalse();
        expect(progress.message).toContain('e-mail');
    });
});
