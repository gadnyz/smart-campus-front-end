import { MAX_SOURCE_IMAGE_BYTES, MEGABYTE, UploadPolicy, UploadRejection } from './upload.model';

/** Type MIME imposé par l'URL signée : le back le déduit de l'extension. */
const CONTENT_TYPES: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp'
};

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

/** Extension en minuscules, `.jpg` par défaut pour une image sans extension. */
export function uploadExtension(file: File): string {
    const name = file.name.toLowerCase();
    const dot = name.lastIndexOf('.');
    if (dot > 0 && dot < name.length - 1) return name.slice(dot);
    if (file.type === 'application/pdf') return '.pdf';
    if (file.type === 'image/png') return '.png';
    if (file.type === 'image/webp') return '.webp';
    return '.jpg';
}

export function uploadContentType(file: File): string {
    return CONTENT_TYPES[uploadExtension(file)] ?? (file.type || 'application/octet-stream');
}

export function formatFileSize(bytes: number): string {
    return bytes >= MEGABYTE ? `${(bytes / MEGABYTE).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(bytes / 1024))} Ko`;
}

function isPdf(file: File): boolean {
    return uploadExtension(file) === '.pdf';
}

function isImage(file: File): boolean {
    return IMAGE_EXTENSIONS.includes(uploadExtension(file));
}

/**
 * Contrôle immédiat, au choix du fichier : format admis et taille d'un PDF.
 * Renvoie le motif du refus, ou `null` si le fichier peut être préparé.
 */
export function checkUploadFile(file: File, policy: UploadPolicy): string | null {
    if (isPdf(file)) {
        if (!policy.acceptPdf) return 'Format non pris en charge : choisissez une image JPG, PNG ou WebP.';
        if (file.size > policy.maxBytes) {
            return `Le PDF « ${file.name} » pèse ${formatFileSize(file.size)} ; la limite est de ${formatFileSize(policy.maxBytes)}. Réduisez-le ou scannez-le en résolution plus basse.`;
        }
        return null;
    }
    if (!isImage(file)) {
        return policy.acceptPdf
            ? 'Format non pris en charge : choisissez un PDF ou une image JPG, PNG ou WebP.'
            : 'Format non pris en charge : choisissez une image JPG, PNG ou WebP.';
    }
    if (file.size > MAX_SOURCE_IMAGE_BYTES) {
        return `L'image « ${file.name} » pèse ${formatFileSize(file.size)} ; la limite est de ${formatFileSize(MAX_SOURCE_IMAGE_BYTES)}.`;
    }
    return null;
}

/** Les outils du navigateur sont injectables pour les tests. */
export interface ImageCodec {
    decode(file: File): Promise<{ width: number; height: number; source: CanvasImageSource; close(): void }>;
    encode(source: CanvasImageSource, width: number, height: number, quality: number): Promise<Blob>;
}

export const browserImageCodec: ImageCodec = {
    async decode(file) {
        // L'orientation EXIF des photos de téléphone est appliquée par défaut.
        const bitmap = await createImageBitmap(file);
        return { width: bitmap.width, height: bitmap.height, source: bitmap, close: () => bitmap.close() };
    },
    encode(source, width, height, quality) {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) return Promise.reject(new Error('canvas 2d indisponible'));
        // Fond blanc : la transparence d'un PNG deviendrait noire en JPEG.
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, width, height);
        context.imageSmoothingQuality = 'high';
        context.drawImage(source, 0, 0, width, height);
        return new Promise((resolve, reject) =>
            canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('encodage impossible'))), 'image/jpeg', quality)
        );
    }
};

function withExtension(name: string, extension: string): string {
    const dot = name.lastIndexOf('.');
    return `${dot > 0 ? name.slice(0, dot) : name || 'image'}${extension}`;
}

/**
 * Prépare un fichier pour l'envoi : un PDF part tel quel ; une image est réduite au côté
 * maximal de la règle et réencodée en JPEG. L'original est gardé s'il est déjà plus léger
 * sans réduction. Rejette avec une `UploadRejection` au message lisible.
 */
export async function prepareUploadFile(file: File, policy: UploadPolicy, codec: ImageCodec = browserImageCodec): Promise<File> {
    const refusal = checkUploadFile(file, policy);
    if (refusal) throw new UploadRejection(refusal);
    if (isPdf(file)) return file;

    let image: Awaited<ReturnType<ImageCodec['decode']>>;
    try {
        image = await codec.decode(file);
    } catch {
        throw new UploadRejection(`L'image « ${file.name} » est illisible. Enregistrez-la en JPG ou PNG puis réessayez.`);
    }

    let prepared: File;
    try {
        const scale = Math.min(1, policy.maxImageDimension / Math.max(image.width, image.height));
        const width = Math.max(1, Math.round(image.width * scale));
        const height = Math.max(1, Math.round(image.height * scale));
        const blob = await codec.encode(image.source, width, height, policy.imageQuality);
        prepared = scale === 1 && blob.size >= file.size ? file : new File([blob], withExtension(file.name, '.jpg'), { type: 'image/jpeg' });
    } catch {
        // Réencodage impossible : l'original part tel quel s'il respecte la limite.
        prepared = file;
    } finally {
        image.close();
    }

    if (prepared.size > policy.maxBytes) {
        throw new UploadRejection(`L'image « ${file.name} » reste trop lourde (${formatFileSize(prepared.size)}) ; la limite est de ${formatFileSize(policy.maxBytes)}.`);
    }
    return prepared;
}
