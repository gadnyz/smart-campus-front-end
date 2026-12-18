import {
    HttpClient,
    HttpContext,
    HttpParams
} from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { catchError, finalize, map, shareReplay, switchMap, tap } from 'rxjs/operators';
import { Observable, forkJoin, of } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';

import { PUBLIC_API_REQUEST } from '@/app/core/auth/interceptors/public-api.context';
import { toApiParams } from '@/app/shared/http/api-params';
import { environment } from '@/environments/environment';
import { DOCUMENT_UPLOAD_POLICY, FileUploadService, UploadRejection, UploadState, uploadExtension } from '@/app/shared/upload';

import {
    CandidateDocument,
    CandidateDocumentType,
    CandidateListItem,
    CandidateQuery,
    CandidateResponse,
    CandidatureStatus,
    ConfirmDocumentRequest,
    ConfirmDocumentResponse,
    DocumentDownloadUrlResponse,
    DocumentUploadUrlResponse,
    PagedResponse,
    RejectCandidatureRequest,
    SubmitCandidatureRequest,
    UpdateCandidatureRequest,
    UpdateOwnCandidatureRequest
} from '../models/candidate.model';

type CandidateDocumentApi = Omit<CandidateDocument, 'document_type'> & {
    document_type?: CandidateDocumentType;
    type?: CandidateDocumentType;
};

type CandidateListItemApi = Omit<
    CandidateListItem,
    'status' | 'submitted_at'
> & {
    status?: CandidatureStatus;
    submitted_at?: string;
    candidature?: {
        status?: CandidatureStatus;
        submitted_at?: string;
    };
};

type CandidateResponseApi = Omit<
    CandidateResponse,
    'candidature' | 'documents'
> & {
    status?: CandidatureStatus;
    submitted_at?: string;
    candidature?: Partial<CandidateResponse['candidature']>;
    documents?: CandidateDocumentApi[];
};

@Injectable({ providedIn: 'root' })
export class CandidateService {
    private readonly http = inject(HttpClient);
    private readonly fileUpload = inject(FileUploadService);
    private mineRequest?: Observable<CandidateResponse>;
    private readonly baseUrl =
        `${environment.apiBaseUrl}/api/v1/candidates`;

    private readonly detailCache =
        new Map<string, CandidateResponse>();


    getAll(
        query: CandidateQuery = {}
    ): Observable<PagedResponse<CandidateListItem>> {
        const params = toApiParams({
            status: query.status,
            faculty_id: query.facultyId,
            page: query.page,
            size: query.size,
            sort: query.sort ?? []
        });

        return this.http
            .get<PagedResponse<CandidateListItemApi>>(
                this.baseUrl,
                { params }
            )
            .pipe(
                map((response) => ({
                    ...response,
                    content: response.content.map((candidate) =>
                        this.normalizeListItem(candidate)
                    )
                }))
            );
    }

    getById(
        id: string,
        force = false
    ): Observable<CandidateResponse> {
        const cached = this.detailCache.get(id);

        if (cached && !force) {
            return of(cached);
        }

        return this.http
            .get<CandidateResponseApi>(`${this.baseUrl}/${id}`)
            .pipe(
                map((candidate) =>
                    this.normalizeCandidate(candidate)
                ),
                tap((candidate) =>
                    this.detailCache.set(candidate.id, candidate)
                )
            );
    }

    peekCandidate(id: string): CandidateResponse | null {
        return this.detailCache.get(id) ?? null;
    }

    prefetchCandidate(id?: string): void {
        if (!id || this.detailCache.has(id)) return;

        this.getById(id).subscribe({
            error: () => undefined
        });
    }

    validate(id: string): Observable<CandidateResponse> {
        return this.http
            .post<void>(`${this.baseUrl}/${id}/validate`, {})
            .pipe(
                switchMap(() => this.getById(id, true)),
                map((candidate) =>
                    this.withStatus(candidate, 'VALIDATED')
                )
            );
    }

    reject(id: string, reason: string): Observable<CandidateResponse> {
        const payload: RejectCandidatureRequest = { reason };

        return this.http
            .post<void>(`${this.baseUrl}/${id}/reject`, payload)
            .pipe(
                switchMap(() => this.getById(id, true)),
                map((candidate) =>
                    this.withStatus(candidate, 'REJECTED')
                )
            );
    }

    submit(
        payload: SubmitCandidatureRequest,
        options: { publicRequest?: boolean } = {}
    ): Observable<CandidateResponse> {
        return this.http
            .post<CandidateResponseApi>(
                this.baseUrl,
                payload,
                {
                    context: this.httpContext(
                        options.publicRequest
                    )
                }
            )
            .pipe(
                map((candidate) =>
                    this.normalizeCandidate(candidate)
                ),
                tap((candidate) =>
                    this.detailCache.set(candidate.id, candidate)
                )
            );
    }

    requestDocumentUploadUrl(
        candidateId: string,
        type: CandidateDocumentType,
        extension: string,
        options: { publicRequest?: boolean } = {}
    ): Observable<DocumentUploadUrlResponse> {
        const normalizedExtension = extension.startsWith('.')
            ? extension
            : `.${extension}`;

        const params = new HttpParams()
            .set('type', type)
            .set('extension', normalizedExtension);

        return this.http.post<DocumentUploadUrlResponse>(
            `${this.baseUrl}/${candidateId}/documents/upload-url`,
            null,
            {
                params,
                context: this.httpContext(
                    options.publicRequest
                )
            }
        );
    }

    confirmDocumentUpload(
        candidateId: string,
        payload: ConfirmDocumentRequest,
        options: { publicRequest?: boolean } = {}
    ): Observable<ConfirmDocumentResponse> {
        return this.http.post<ConfirmDocumentResponse>(
            `${this.baseUrl}/${candidateId}/documents/confirm`,
            payload,
            {
                context: this.httpContext(
                    options.publicRequest
                )
            }
        );
    }

    getDocumentDownloadUrl(
        candidateId: string,
        documentId: string
    ): Observable<DocumentDownloadUrlResponse> {
        return this.http.get<DocumentDownloadUrlResponse>(
            `${this.baseUrl}/${candidateId}/documents/${documentId}/download-url`
        );
    }

    /** Presigned read URL for staff document preview (detail page). */
    resolveDocumentViewUrl(
        candidateId: string,
        document: Pick<CandidateDocument, 'id'>
    ): Observable<string> {
        return this.getDocumentDownloadUrl(candidateId, document.id).pipe(
            map((response) => response.file_url)
        );
    }

    clearDetailCache(id?: string): void {
        if (id) {
            this.detailCache.delete(id);
            return;
        }

        this.detailCache.clear();
    }

    private withStatus(
        candidate: CandidateResponse,
        status: CandidatureStatus
    ): CandidateResponse {
        const updated: CandidateResponse = {
            ...candidate,
            candidature: {
                ...candidate.candidature,
                status
            }
        };

        this.detailCache.set(updated.id, updated);
        return updated;
    }

    private httpContext(publicRequest?: boolean): HttpContext {
        return publicRequest
            ? new HttpContext().set(PUBLIC_API_REQUEST, true)
            : new HttpContext();
    }

    private normalizeListItem(
        candidate: CandidateListItemApi
    ): CandidateListItem {
        const status =
            candidate.status ??
            candidate.candidature?.status;

        if (!status) {
            throw new Error(
                `Statut absent pour le candidat ${candidate.id}.`
            );
        }

        return {
            ...candidate,
            status,
            submitted_at:
                candidate.submitted_at ??
                candidate.candidature?.submitted_at ??
                ''
        };
    }

    private normalizeCandidate(
        candidate: CandidateResponseApi
    ): CandidateResponse {
        const status =
            candidate.candidature?.status ??
            candidate.status;

        const candidatureType =
            candidate.candidature?.type;

        const submittedAt =
            candidate.candidature?.submitted_at ??
            candidate.submitted_at ??
            candidate.created_at;

        if (!status) {
            throw new Error(
                `Statut absent pour le candidat ${candidate.id}.`
            );
        }

        if (!candidatureType) {
            throw new Error(
                `Type de candidature absent pour le candidat ${candidate.id}.`
            );
        }

        return {
            ...candidate,
            candidature: {
                type: candidatureType,
                status,
                submitted_at: submittedAt
            },
            documents: (candidate.documents ?? []).map(
                (document) => this.normalizeDocument(document)
            )
        } as CandidateResponse;
    }

    private normalizeDocument(
        document: CandidateDocumentApi
    ): CandidateDocument {
        const documentType =
            document.document_type ?? document.type;

        if (!documentType) {
            throw new Error(
                `Type absent pour le document ${document.id}.`
            );
        }

        return {
            ...document,
            document_type: documentType
        };
    }

    /**
     * Dossier du candidat connecté (`GET /candidates/me`, `admission:candidate:read:own`) :
     * `GET /candidates/{id}` est réservé au personnel.
     */
    getMine(force = false): Observable<CandidateResponse> {
        const cached = this.detailCache.get('me');

        if (cached && !force) {
            return of(cached);
        }

        // Plusieurs widgets du tableau de bord le demandent ensemble : une seule requête à la fois.
        this.mineRequest ??= this.http.get<CandidateResponseApi>(`${this.baseUrl}/me`).pipe(
            map((c) => this.normalizeCandidate(c)),
            tap((c) => {
                this.detailCache.set(c.id, c);
                this.detailCache.set('me', c);
            }),
            finalize(() => (this.mineRequest = undefined)),
            shareReplay({ bufferSize: 1, refCount: true })
        );
        return this.mineRequest;
    }

    /** URL de lecture fraîche d'un document du candidat connecté. */
    resolveOwnDocumentViewUrl(document: Pick<CandidateDocument, 'id'>): Observable<string> {
        return this.http
            .get<DocumentDownloadUrlResponse>(`${this.baseUrl}/me/documents/${document.id}/download-url`)
            .pipe(map((response) => response.file_url));
    }

    /** Éditable tant que le dossier n’est ni validé ni rejeté. */
    canEditOwn(status: CandidatureStatus | null | undefined): boolean {
        return status === 'DRAFT' || status === 'PENDING';
    }

    /** Modification par le personnel (évaluateurs, administrateurs). */
    update(id: string, payload: UpdateCandidatureRequest): Observable<CandidateResponse> {
        return this.http.put<CandidateResponseApi>(`${this.baseUrl}/${id}`, payload).pipe(
            map((c) => this.normalizeCandidate(c)),
            tap((c) => this.detailCache.set(c.id, c))
        );
    }

    // lire / mettre à jour « mon » dossier
    updateMine(payload: UpdateOwnCandidatureRequest): Observable<CandidateResponse> {
        return this.http
            .put<CandidateResponseApi>(`${this.baseUrl}/me`, payload)
            .pipe(
                map((c) => this.normalizeCandidate(c)),
                tap((c) => {
                    this.detailCache.set(c.id, c);
                    this.detailCache.set('me', c);
                })
            );
    }


    /**
     * Envoie les pièces en parallèle : chacune est préparée (image réduite, PDF limité à
     * 5 Mo), envoyée avec sa progression, puis confirmée. Une pièce en échec vaut `null`
     * dans le résultat ; `onState` reçoit chaque étape et le motif d'un échec.
     */
    uploadDocuments(
        candidateId: string,
        files: Array<{ type: CandidateDocumentType; file: File }>,
        onState?: (type: CandidateDocumentType, state: UploadState) => void
    ): Observable<Array<ConfirmDocumentResponse | null>> {
        if (!files.length) {
            return of([]);
        }
        return forkJoin(
            files.map(({ type, file }) => {
                const report = (state: UploadState) => onState?.(type, state);
                report({ phase: 'preparing', percent: 0 });
                return this.fileUpload.prepare(file, DOCUMENT_UPLOAD_POLICY).pipe(
                    switchMap((prepared) => this.uploadDocumentWithUrlRefresh(candidateId, type, prepared, report)),
                    tap(() => report({ phase: 'done', percent: 100 })),
                    catchError((error: unknown) => {
                        report({
                            phase: 'failed',
                            percent: 0,
                            message: error instanceof UploadRejection ? error.message : 'L’envoi a échoué. Réessayez.'
                        });
                        return of(null);
                    })
                );
            })
        );
    }

    /** Un envoi refusé pour une URL expirée (401, 403 ou réseau) est retenté une fois avec une nouvelle URL. */
    private uploadDocumentWithUrlRefresh(
        candidateId: string,
        type: CandidateDocumentType,
        file: File,
        report: (state: UploadState) => void
    ): Observable<ConfirmDocumentResponse> {
        const runOnce = () =>
            this.requestDocumentUploadUrl(candidateId, type, uploadExtension(file)).pipe(
                switchMap((upload) =>
                    this.fileUpload
                        .put(upload.upload_url, file, (percent) => report({ phase: 'uploading', percent }))
                        .pipe(
                            tap(() => report({ phase: 'confirming', percent: 100 })),
                            switchMap(() =>
                                this.confirmDocumentUpload(candidateId, {
                                    object_path: upload.object_path,
                                    type
                                })
                            )
                        )
                )
            );
        return runOnce().pipe(
            catchError((error: unknown) => {
                const status = error instanceof HttpErrorResponse ? error.status : 0;
                if (status !== 403 && status !== 401 && status !== 0) {
                    throw error;
                }
                return runOnce();
            })
        );
    }
}

