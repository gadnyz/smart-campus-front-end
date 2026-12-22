import { TableExportDocument } from '../export/export-document.model';
import { exportSlug } from '../export/export.service';
import { ColumnDef, cellText } from './column.model';
import { TableQuery, describeQuery } from './table-query';

/** Libellé de la colonne qui numérote les lignes imprimées et exportées. */
export const ROW_NUMBER_LABEL = 'N°';

/** Lignes cochées imprimées, parmi toutes les lignes filtrées. */
export interface TableSelection {
    count: number;
    total: number;
}

/** « Sélection : 3 éléments sur 42 », écrit en tête du document à côté des filtres. */
export function selectionText(selection: TableSelection): string {
    return `Sélection : ${selection.count} élément${selection.count > 1 ? 's' : ''} sur ${selection.total}`;
}

/**
 * Le document d'export d'un tableau : on exporte ce que l'on voit (lignes filtrées et triées),
 * avec les colonnes exportables et, en tête, les filtres actifs. La première colonne « N° »
 * numérote les lignes de 1 à n dans l'ordre affiché, pour s'y retrouver (« voir ligne 12 ») ;
 * elle vaut pour toutes les listes, aucune page ne la déclare dans ses colonnes. Avec une
 * sélection, la page ne passe que les lignes cochées (dans l'ordre affiché) : elles sont
 * numérotées de 1 à n, et l'en-tête le dit (« Sélection : 3 éléments sur 42 »).
 */
export function toTableDocument<T>(options: {
    title: string;
    subtitle?: string;
    /** Les colonnes affichées : les seules imprimées et exportées. */
    columns: readonly ColumnDef<T>[];
    /** Toutes les colonnes du tableau, pour nommer un filtre posé sur une colonne masquée. */
    allColumns?: readonly ColumnDef<T>[];
    rows: readonly T[];
    query?: TableQuery;
    /** Présente quand on imprime les seules lignes cochées : `rows` ne contient alors qu'elles. */
    selection?: TableSelection | null;
    today?: Date;
}): TableExportDocument {
    const columns = options.columns.filter((column) => column.exportable !== false);
    const today = options.today ?? new Date();
    const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    return {
        kind: 'table',
        title: options.title,
        subtitle: options.subtitle,
        filters: [
            ...(options.selection ? [selectionText(options.selection)] : []),
            ...(options.query ? describeQuery(options.query, options.allColumns ?? options.columns) : [])
        ],
        columns: [
            { label: ROW_NUMBER_LABEL, role: 'number', numeric: true },
            ...columns.map((column) => ({ label: column.label, width: column.exportWidth, ...(column.type === 'number' && !column.format ? { numeric: true } : {}) }))
        ],
        rows: options.rows.map((row, index) => [String(index + 1), ...columns.map((column) => cellText(column, row))]),
        fileName: exportSlug(options.title, options.subtitle ?? '', day)
    };
}
