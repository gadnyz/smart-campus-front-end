import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { MEGABYTE, UploadState } from '@/app/shared/upload';
import { CandidateDocumentType, ConfirmDocumentResponse } from '../models/candidate.model';
import { CandidateService } from './candidate.service';

function fakePdf(name: string, size: number): File {
    const file = new File(['%PDF'], name, { type: 'application/pdf' });
    Object.defineProperty(file, 'size', { value: size });
    return file;
}

describe('CandidateService.uploadDocuments', () => {
    let service: CandidateService;
    let http: HttpTestingController;
    let states: Array<[CandidateDocumentType, UploadState]>;

    beforeEach(() => {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
        service = TestBed.inject(CandidateService);
        http = TestBed.inject(HttpTestingController);
        states = [];
    });

    afterEach(() => http.verify());

    /** Laisse la préparation (promesse) se terminer avant de répondre aux requêtes. */
    const settle = () => new Promise((resolve) => setTimeout(resolve));

    it('prépare, envoie avec progression puis confirme chaque pièce', async () => {
        let result: Array<ConfirmDocumentResponse | null> | undefined;
        service
            .uploadDocuments('c1', [{ type: 'DIPLOMA', file: fakePdf('diplome.pdf', 1000) }], (type, state) => states.push([type, state]))
            .subscribe((value) => (result = value));
        await settle();

        const urlRequest = http.expectOne((r) => r.url.endsWith('/candidates/c1/documents/upload-url'));
        expect(urlRequest.request.params.get('extension')).toBe('.pdf');
        expect(urlRequest.request.params.get('type')).toBe('DIPLOMA');
        urlRequest.flush({ upload_url: 'https://minio/put?sig', object_path: 'candidates/c1/diplome.pdf' });

        const put = http.expectOne('https://minio/put?sig');
        expect(put.request.headers.get('Content-Type')).toBe('application/pdf');
        put.flush('');

        const confirm = http.expectOne((r) => r.url.endsWith('/candidates/c1/documents/confirm'));
        expect(confirm.request.body).toEqual({ object_path: 'candidates/c1/diplome.pdf', type: 'DIPLOMA' });
        confirm.flush({ file_url: 'https://minio/get', type: 'DIPLOMA' });

        expect(result).toEqual([{ file_url: 'https://minio/get', type: 'DIPLOMA' }]);
        expect(states.map(([, state]) => state.phase)).toEqual(['preparing', 'uploading', 'confirming', 'done']);
    });

    it('refuse un PDF trop lourd sans rien envoyer, avec son motif', async () => {
        let result: Array<ConfirmDocumentResponse | null> | undefined;
        service
            .uploadDocuments('c1', [{ type: 'TRANSCRIPT', file: fakePdf('releve.pdf', 8 * MEGABYTE) }], (type, state) => states.push([type, state]))
            .subscribe((value) => (result = value));
        await settle();

        http.expectNone((r) => r.url.includes('/documents/'));
        expect(result).toEqual([null]);
        const [type, last] = states[states.length - 1];
        expect(type).toBe('TRANSCRIPT');
        expect(last.phase).toBe('failed');
        expect(last.message).toContain('5,0 Mo');
    });
});
