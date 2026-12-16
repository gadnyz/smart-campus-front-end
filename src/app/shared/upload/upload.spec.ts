import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { FileUploadService } from './file-upload.service';
import { ImageCodec, checkUploadFile, prepareUploadFile, uploadContentType, uploadExtension } from './prepare-upload-file';
import { AVATAR_UPLOAD_POLICY, DOCUMENT_UPLOAD_POLICY, MEGABYTE, UploadRejection } from './upload.model';

/** Fichier de la taille voulue sans allouer son contenu réel. */
function fakeFile(name: string, type: string, size: number): File {
    const file = new File(['x'], name, { type });
    Object.defineProperty(file, 'size', { value: size });
    return file;
}

/** Codec simulé : dimensions de l'image décodée, taille du JPEG produit, appels relevés. */
function fakeCodec(width: number, height: number, encodedBytes: number) {
    const calls: Array<{ width: number; height: number; quality: number }> = [];
    let closed = false;
    const codec: ImageCodec = {
        decode: async () => ({ width, height, source: {} as CanvasImageSource, close: () => (closed = true) }),
        encode: async (_source, w, h, quality) => {
            calls.push({ width: w, height: h, quality });
            return new Blob([new Uint8Array(encodedBytes)], { type: 'image/jpeg' });
        }
    };
    return { codec, calls, closed: () => closed };
}

describe('upload : contrôle et préparation des fichiers', () => {
    it('déduit l’extension et le type attendus par l’URL signée', () => {
        expect(uploadExtension(fakeFile('Scan.JPEG', 'image/jpeg', 10))).toBe('.jpeg');
        expect(uploadContentType(fakeFile('diplome.pdf', '', 10))).toBe('application/pdf');
        expect(uploadExtension(fakeFile('photo', 'image/png', 10))).toBe('.png');
    });

    it('refuse un PDF de plus de 5 Mo, un format inconnu et un PDF comme avatar', () => {
        expect(checkUploadFile(fakeFile('a.pdf', 'application/pdf', 5 * MEGABYTE), DOCUMENT_UPLOAD_POLICY)).toBeNull();
        expect(checkUploadFile(fakeFile('a.pdf', 'application/pdf', 6 * MEGABYTE), DOCUMENT_UPLOAD_POLICY)).toContain('la limite est de 5,0 Mo');
        expect(checkUploadFile(fakeFile('a.heic', 'image/heic', 1000), DOCUMENT_UPLOAD_POLICY)).toContain('Format non pris en charge');
        expect(checkUploadFile(fakeFile('a.pdf', 'application/pdf', 1000), AVATAR_UPLOAD_POLICY)).toContain('Format non pris en charge');
    });

    it('accepte une image lourde, puisqu’elle sera réduite', () => {
        expect(checkUploadFile(fakeFile('scan.jpg', 'image/jpeg', 12 * MEGABYTE), DOCUMENT_UPLOAD_POLICY)).toBeNull();
    });

    it('laisse un PDF intact', async () => {
        const pdf = fakeFile('releve.pdf', 'application/pdf', 2 * MEGABYTE);
        expect(await prepareUploadFile(pdf, DOCUMENT_UPLOAD_POLICY, fakeCodec(1, 1, 1).codec)).toBe(pdf);
    });

    it('réduit une photo au côté maximal et la réencode en JPEG', async () => {
        const fake = fakeCodec(4000, 3000, 400_000);
        const prepared = await prepareUploadFile(fakeFile('carte.png', 'image/png', 9 * MEGABYTE), DOCUMENT_UPLOAD_POLICY, fake.codec);

        expect(fake.calls).toEqual([{ width: 2000, height: 1500, quality: DOCUMENT_UPLOAD_POLICY.imageQuality }]);
        expect(prepared.name).toBe('carte.jpg');
        expect(prepared.type).toBe('image/jpeg');
        expect(prepared.size).toBe(400_000);
        expect(fake.closed()).toBeTrue();
    });

    it('réduit un avatar à 512 px', async () => {
        const fake = fakeCodec(1200, 1600, 60_000);
        await prepareUploadFile(fakeFile('moi.jpg', 'image/jpeg', 3 * MEGABYTE), AVATAR_UPLOAD_POLICY, fake.codec);
        expect(fake.calls[0]).toEqual(jasmine.objectContaining({ width: 384, height: 512 }));
    });

    it('garde l’original d’une petite image déjà plus légère', async () => {
        const original = fakeFile('photo.jpg', 'image/jpeg', 50_000);
        expect(await prepareUploadFile(original, DOCUMENT_UPLOAD_POLICY, fakeCodec(800, 600, 90_000).codec)).toBe(original);
    });

    it('signale une image illisible par un message clair', async () => {
        const codec: ImageCodec = { decode: () => Promise.reject(new Error('decode')), encode: () => Promise.reject(new Error()) };
        await expectAsync(prepareUploadFile(fakeFile('casse.jpg', 'image/jpeg', 1000), DOCUMENT_UPLOAD_POLICY, codec)).toBeRejectedWith(
            jasmine.any(UploadRejection)
        );
    });

    it('refuse une image qui reste au-dessus de la limite après compression', async () => {
        const fake = fakeCodec(2000, 2000, 6 * MEGABYTE);
        await expectAsync(prepareUploadFile(fakeFile('enorme.png', 'image/png', 20 * MEGABYTE), DOCUMENT_UPLOAD_POLICY, fake.codec)).toBeRejectedWithError(
            UploadRejection,
            /reste trop lourde/
        );
    });
});

describe('FileUploadService', () => {
    let service: FileUploadService;
    let http: HttpTestingController;

    beforeEach(() => {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
        service = TestBed.inject(FileUploadService);
        http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => http.verify());

    it('envoie en PUT avec le type de l’extension et rapporte la progression', () => {
        const progress: number[] = [];
        let done = false;
        const file = fakeFile('scan.jpg', 'image/jpeg', 1000);

        service.put('https://minio/upload?sig=1', file, (percent) => progress.push(percent)).subscribe(() => (done = true));

        const request = http.expectOne('https://minio/upload?sig=1');
        expect(request.request.method).toBe('PUT');
        expect(request.request.headers.get('Content-Type')).toBe('image/jpeg');
        expect(request.request.reportProgress).toBeTrue();

        request.event({ type: HttpEventType.UploadProgress, loaded: 250, total: 1000 });
        request.event({ type: HttpEventType.UploadProgress, loaded: 1000, total: 1000 });
        request.flush('');

        expect(progress).toEqual([25, 100, 100]);
        expect(done).toBeTrue();
    });
});
