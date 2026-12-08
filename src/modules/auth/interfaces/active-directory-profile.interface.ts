export interface ActiveDirectoryProfilePayload {
    activeDirectoryId: string;
    email: string;
    /** True when the address comes from the directory's admin-managed `mail` attribute. */
    emailVerified: boolean;
    firstName: string;
    lastName: string;
    samAccountName?: string;
    /** AD `memberOf` group DNs (security groups from AD / GPO membership). */
    groups: string[];
}
