import type { Workbook } from 'exceljs';
import { TableExportColumn, TableExportDocument } from '../../export-document.model';
import { ExcelBranding, sheetName } from './weekly-grid-excel';

/**
 * Liste en Excel : un tableau brut, prêt à retravailler (tri, filtres, formules, réimport). La
 * ligne 1 porte les libellés des colonnes (« N° » en premier), les données commencent en ligne 2.
 * Ni titre, ni filtres, ni mention de la sélection (réservés au PDF : le contexte se lit dans le
 * nom du fichier), ni mise en forme, ni volet figé, ni filtre automatique.
 */
export function fillTableWorkbook(workbook: Workbook, document: TableExportDocument, branding: ExcelBranding): void {
    workbook.creator = branding.appName;
    workbook.created = new Date();
    const sheet = workbook.addWorksheet(sheetName(document.title, new Set()));

    sheet.addRow(document.columns.map((column) => column.label));
    document.rows.forEach((values) => sheet.addRow(values.map((value, index) => cellValue(document.columns[index], value))));

    // Largeur selon le contenu, pour que tout se lise à l'ouverture (ce n'est pas un style de cellule).
    document.columns.forEach((column, index) => {
        const longest = Math.max(column.label.length, ...document.rows.map((row) => (row[index] ?? '').length));
        sheet.getColumn(index + 1).width = Math.min(Math.max(longest + 2, 5), 50);
    });
}

/** Les colonnes numériques restent des nombres ; une valeur vide ou illisible reste du texte. */
function cellValue(column: TableExportColumn | undefined, value: string): string | number | null {
    if (value === '' || value === null || value === undefined) {
        return null;
    }
    if (column?.numeric) {
        const number = Number(value);
        return Number.isFinite(number) ? number : value;
    }
    return value;
}
