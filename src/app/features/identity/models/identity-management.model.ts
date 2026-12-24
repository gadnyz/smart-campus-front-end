export interface PageableQuery {
    page?: number;
    size?: number;
    sort?: string[];
}

export interface PagedResponse<T> {
    content: T[];
    page: number;
    size: number;
    total_elements: number;
    total_pages: number;
}

/** Un rôle de module (`ROLE_ADMIN_ACADEMIC`…) et les noms des privilèges qu'il donne. */
export interface RoleResponse {
    id: string;
    name: string;
    created_at: string | null;
    updated_at: string | null;
    privileges: string[];
}

/** Une autorité `module:ressource:action[:portée]`. */
export interface PrivilegeResponse {
    id: string;
    name: string;
    created_at: string | null;
    updated_at: string | null;
}
