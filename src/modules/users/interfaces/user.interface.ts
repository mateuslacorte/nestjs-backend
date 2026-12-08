import { Role } from '@modules/auth/enums/role.enum';

export interface IUser {
    id?: string;
    username: string;
    firstName: string;
    lastName: string;
    email: string;
    /** Null for OAuth-only users without a local password */
    password: string | null;
    isActive: boolean;
    roles: Role[];
    googleId?: string | null;
    facebookId?: string | null;
    twitterId?: string | null;
    githubId?: string | null;
    figmaId?: string | null;
    linkedinId?: string | null;
    slackId?: string | null;
    atlassianId?: string | null;
    gitlabId?: string | null;
    bitbucketId?: string | null;
    discordId?: string | null;
    twitchId?: string | null;
    steamId?: string | null;
    appleId?: string | null;
    amazonId?: string | null;
    patreonId?: string | null;
    dropboxId?: string | null;
    metamaskId?: string | null;
    activeDirectoryId?: string | null;
    /** sha256 of the emailed token, never the token itself */
    passwordResetToken?: string | null;
    passwordResetExpires?: Date | null;
    /** sha256 of the emailed token, never the token itself */
    emailVerificationToken?: string | null;
    emailVerificationExpires?: Date | null;
    /** Tokens issued before this instant are rejected */
    passwordChangedAt?: Date | null;
    /** True once the email was confirmed (link or a provider that verifies emails) */
    emailVerified?: boolean;
    /** Set by Postgres CreateDateColumn / Mongo timestamps */
    createdAt?: Date;
}

export interface UserCursorPayload {
    c: string;
    i: string;
}

export interface SearchUsersQuery {
    cursor?: string;
    limit?: number;
    q?: string;
    isActive?: boolean;
}

export interface UsersPage {
    items: IUser[];
    nextCursor: string | null;
}

/**
 * Internal repo search after the service has decoded the cursor and clamped limit.
 */
export interface UserSearchRepoFilter {
    limit: number;
    cursorCreatedAt?: Date;
    cursorId?: string;
    q?: string;
    isActive?: boolean;
}
