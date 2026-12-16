import { HttpClient, HttpEventType } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, defer, filter, map, tap } from 'rxjs';

import { prepareUploadFile, uploadContentType } from './prepare-upload-file';
import { UploadPolicy } from './upload.model';

/**
 * Envoi direct d'un fichier vers le stockage (URL signée en PUT), commun au dossier
 * candidat et à l'avatar : préparation (compression des images, limites) puis envoi
 * avec l'avancement octet par octet.
 */
@Injectable({ providedIn: 'root' })
export class FileUploadService {
    private readonly http = inject(HttpClient);

    /** Fichier prêt à l'envoi ; échoue avec une `UploadRejection` au message lisible. */
    prepare(file: File, policy: UploadPolicy): Observable<File> {
        return defer(() => prepareUploadFile(file, policy));
    }

    /**
     * Envoie le fichier vers l'URL signée. Le `Content-Type` suit l'extension, comme l'attend
     * la signature. `onProgress` reçoit l'avancement de 0 à 100.
     */
    put(uploadUrl: string, file: File, onProgress?: (percent: number) => void): Observable<void> {
        return this.http
            .put(uploadUrl, file, {
                headers: { 'Content-Type': uploadContentType(file) },
                reportProgress: true,
                observe: 'events',
                responseType: 'text'
            })
            .pipe(
                tap((event) => {
                    if (event.type === HttpEventType.UploadProgress) {
                        const total = event.total || file.size;
                        onProgress?.(total ? Math.min(100, Math.round((100 * event.loaded) / total)) : 0);
                    }
                }),
                filter((event) => event.type === HttpEventType.Response),
                tap(() => onProgress?.(100)),
                map(() => undefined)
            );
    }
}
