import { ColumnDef } from './column.model';
import { toTableDocument } from './table-export';

interface Room {
    id: string;
    code: string;
    capacity: number;
    note: string;
}

const COLUMNS: ColumnDef<Room>[] = [
    { key: 'code', label: 'Code', type: 'text', value: (room) => room.code },
    { key: 'capacity', label: 'Capacité', type: 'number', value: (room) => room.capacity },
    { key: 'note', label: 'Note', type: 'text', value: (room) => room.note, exportable: false }
];

describe('toTableDocument', () => {
    const rows: Room[] = [
        { id: 'r-9', code: 'B201', capacity: 40, note: '' },
        { id: 'r-1', code: 'A101', capacity: 60, note: '' }
    ];

    it('should number the rows from 1 to n in the displayed order, as the first column', () => {
        const document = toTableDocument({ title: 'Salles', columns: COLUMNS, rows, today: new Date(2026, 11, 22) });

        expect(document.columns).toEqual([{ label: 'N°', role: 'number', numeric: true }, { label: 'Code', width: undefined }, { label: 'Capacité', width: undefined, numeric: true }]);
        expect(document.rows).toEqual([
            ['1', 'B201', '40'],
            ['2', 'A101', '60']
        ]);
        expect(document.fileName).toBe('salles-2026-12-22');
    });

    it('should number only the ticked rows and say how many were picked', () => {
        const document = toTableDocument({ title: 'Salles', columns: COLUMNS, rows: [rows[1]], selection: { count: 1, total: 42 } });
        expect(document.rows).toEqual([['1', 'A101', '60']]);
        expect(document.filters).toEqual(['Sélection : 1 élément sur 42']);
    });

    it('should keep only the « N° » header when there is no row', () => {
        const document = toTableDocument({ title: 'Salles', columns: COLUMNS, rows: [] });
        expect(document.columns[0].label).toBe('N°');
        expect(document.rows).toEqual([]);
    });
});
