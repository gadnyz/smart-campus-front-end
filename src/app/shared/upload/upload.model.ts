/** Règles d'un envoi de fichier : formats admis, réduction des images et taille maximale. */
export interface UploadPolicy {
    /** Côté le plus long d'une image après réduction, en pixels. */
    readonly maxImageDimension: number;
    /** Qualité JPEG des images réduites, entre 0 et 1. */
    readonly imageQuality: number;
    /** Taille maximale du fichier envoyé (après compression pour une image), en octets. */
    readonly maxBytes: number;
    readonly acceptPdf: boolean;
}

export const MEGABYTE = 1024 * 1024;

/** Pièces d'un dossier : un scan reste lisible à 2000 px ; les PDF ne peuvent pas être compressés. */
export const DOCUMENT_UPLOAD_POLICY: UploadPolicy = {
    maxImageDimension: 2000,
    imageQuality: 0.82,
    maxBytes: 5 * MEGABYTE,
    acceptPdf: true
};

/** Avatar : affiché au plus en 128 px, 512 px suffisent même sur un écran haute densité. */
export const AVATAR_UPLOAD_POLICY: UploadPolicy = {
    maxImageDimension: 512,
    imageQuality: 0.85,
    maxBytes: 5 * MEGABYTE,
    acceptPdf: false
};

/** Au-delà, une image n'est même pas ouverte : le navigateur risquerait de saturer sa mémoire. */
export const MAX_SOURCE_IMAGE_BYTES = 30 * MEGABYTE;

/** Étape d'un envoi, pour afficher une progression par fichier. */
export type UploadPhase = 'preparing' | 'uploading' | 'confirming' | 'done' | 'failed';

export interface UploadState {
    readonly phase: UploadPhase;
    /** Avancement de l'envoi, de 0 à 100. */
    readonly percent: number;
    /** Motif lisible d'un échec. */
    readonly message?: string;
}

/** Fichier refusé avant l'envoi, avec un message à montrer tel quel. */
export class UploadRejection extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'UploadRejection';
    }
}
