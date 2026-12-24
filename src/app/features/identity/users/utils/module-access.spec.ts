import { buildModuleAccess, currentModuleRole, moduleAccessChange, parseRoleName } from './module-access';

const ROLES = [
    { name: 'ROLE_ADMIN_SCHEDULING', privileges: ['scheduling:room:read:all', 'scheduling:room:create:all', 'scheduling:timetable:update:all'] },
    { name: 'ROLE_STUDENT_SCHEDULING', privileges: ['scheduling:room:read:all'] },
    { name: 'ROLE_SECRETARY_SCHEDULING', privileges: ['scheduling:room:read:all', 'scheduling:timetable:update:all'] },
    { name: 'ROLE_ADMIN_ACADEMIC', privileges: ['academic:course:update:all'] },
    { name: 'ROLE_ADMIN', privileges: ['anything'] }
];

describe('module-access', () => {
    it('should read the level and the module of a role name', () => {
        expect(parseRoleName('ROLE_ADMIN_ACADEMIC')).toEqual({ level: 'ADMIN', module: 'ACADEMIC' });
        expect(parseRoleName('ROLE_ADMIN')).toBeNull();
    });

    it('should group the roles by module, modules in a fixed order, roles from the narrowest', () => {
        const modules = buildModuleAccess(ROLES);

        expect(modules.map((module) => module.label)).toEqual(['Académique', 'Planification']);
        expect(modules[1].roles.map((role) => role.label)).toEqual(['Étudiant', 'Secrétaire', 'Administrateur']);
    });

    it('should take as current role the widest one whose privileges are all held', () => {
        const scheduling = buildModuleAccess(ROLES)[1];

        expect(currentModuleRole(scheduling, ['scheduling:room:read:all', 'scheduling:timetable:update:all'])?.name).toBe('ROLE_SECRETARY_SCHEDULING');
        expect(currentModuleRole(scheduling, ['scheduling:room:read:all'])?.name).toBe('ROLE_STUDENT_SCHEDULING');
        expect(currentModuleRole(scheduling, ['academic:course:update:all'])).toBeNull();
    });

    it('should grant the privileges of the chosen role and revoke the other ones of the module', () => {
        const scheduling = buildModuleAccess(ROLES)[1];

        expect(moduleAccessChange(scheduling, 'ROLE_STUDENT_SCHEDULING')).toEqual({
            grant: ['scheduling:room:read:all'],
            revoke: ['scheduling:room:create:all', 'scheduling:timetable:update:all']
        });
    });

    it('should revoke every privilege of the module for « Aucun »', () => {
        const scheduling = buildModuleAccess(ROLES)[1];

        expect(moduleAccessChange(scheduling, null)).toEqual({
            grant: [],
            revoke: ['scheduling:room:create:all', 'scheduling:room:read:all', 'scheduling:timetable:update:all']
        });
    });
});
