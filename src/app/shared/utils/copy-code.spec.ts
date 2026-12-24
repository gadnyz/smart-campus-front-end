import { copyCode } from './copy-code';

describe('copyCode', () => {
    it('should add « -COPIE », then a number when the code is taken, ignoring case', () => {
        expect(copyCode('FSI', [])).toBe('FSI-COPIE');
        expect(copyCode('FSI', ['fsi-copie'])).toBe('FSI-COPIE2');
        expect(copyCode('FSI', ['FSI-COPIE', 'FSI-COPIE2'])).toBe('FSI-COPIE3');
    });

    it('should shorten the original code to fit the maximum length', () => {
        expect(copyCode('ABCDEFGHIJKLMNOPQRST', [], 20)).toBe('ABCDEFGHIJKLMN-COPIE');
    });
});
