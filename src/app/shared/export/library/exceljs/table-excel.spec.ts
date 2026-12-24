import type { Workbook } from 'exceljs';
import { TableExportDocument } from '../../export-document.model';
import { fillTableWorkbook } from './table-excel';

const document: TableExportDocument = {
    kind: 'table',
    title: 'Liste des salles',
    subtitle: 'Faculté des Sciences Informatiques',
    filters: ['Sélection : 2 éléments sur 12', 'Recherche : « a »'],
    columns: [{ label: 'N°', role: 'number', numeric: true }, { label: 'Code' }, { label: 'Capacité', numeric: true }],
    rows: [
        ['1', 'A101', '60'],
        ['2', 'B201', '']
    ],
    fileName: 'liste-des-salles'
};

describe('fillTableWorkbook', () => {
    let workbook: Workbook;

    beforeAll(async () => {
        const module = await import('exceljs');
        const ExcelJS = ((module as unknown as { default?: typeof module }).default ?? module) as typeof module;
        workbook = new ExcelJS.Workbook();
        fillTableWorkbook(workbook, document, { logoBase64: null, appName: 'Smart-campus' });
    });

    it('should put the column labels on row 1 and the data from row 2, with no title rows', () => {
        const sheet = workbook.worksheets[0];
        expect(sheet.getRow(1).values).toEqual([undefined, 'N°', 'Code', 'Capacité'] as never);
        expect(sheet.getRow(2).values).toEqual([undefined, 1, 'A101', 60] as never);
        expect(sheet.getRow(3).getCell(1).value).toBe(2);
        expect(sheet.getRow(3).getCell(3).value).toBeNull();
        expect(sheet.rowCount).toBe(3);
        const everything = JSON.stringify(sheet.getSheetValues());
        expect(everything).not.toContain('Liste des salles');
        expect(everything).not.toContain('Sélection');
        expect(everything).not.toContain('Recherche');
    });

    it('should leave every cell unstyled, with no frozen pane nor auto filter', () => {
        const sheet = workbook.worksheets[0];
        sheet.getRow(1).eachCell((cell) => {
            expect(cell.font).toBeUndefined();
            expect(cell.fill).toBeUndefined();
            expect(cell.border).toBeUndefined();
        });
        expect(sheet.views.some((view) => view.state === 'frozen')).toBeFalse();
        expect(sheet.autoFilter).toBeFalsy();
    });
});
