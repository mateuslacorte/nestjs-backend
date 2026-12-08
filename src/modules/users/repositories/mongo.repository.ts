import { Injectable, NotFoundException, ConflictException, Optional } from '@nestjs/common';
import { escapeRegExp } from '@common/database/like.util';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model } from 'mongoose';
import { User } from '../schemas/user.schema';
import { CreateUserDto } from '../dtos/create-user.dto';
import { IUser, UserSearchRepoFilter } from '../interfaces/user.interface';
import { v4 as uuidv4 } from 'uuid';
import {EnableCache, CacheTTL, NoCache} from "@common/cache/decorators/cache.decorator";
import {CacheService} from "@common/cache/cache.service";
import { hashPassword, isPasswordHashed } from '@common/crypto/password.util';

@Injectable()
export class UserMongoRepository {

    constructor(
        @InjectModel(User.name) private userModel: Model<User>,
        @Optional()
        private cacheService?: CacheService
    ) {}

    /**
     * Create a new user in the MongoDB database
     * @param createUserDto - User data to create
     * @param includePassword - Whether to return the password hash
     * @returns The created user
     */
    @EnableCache()
    async create(createUserDto: CreateUserDto, includePassword = false): Promise<IUser> {
        const { username, email, password, googleId, facebookId, twitterId, githubId, figmaId, linkedinId, slackId, atlassianId, gitlabId, bitbucketId, discordId, twitchId, steamId, appleId, amazonId, patreonId, dropboxId, metamaskId, activeDirectoryId } = createUserDto;
        
        const existingUser = await this.userModel.findOne({ $or: [{ email }, { username }] });
        if (existingUser) {
            throw new ConflictException('User with this email or username already exists');
        }

        const hashedPassword = password
            ? await hashPassword(password)
            : null;
        const userId = uuidv4();

        const newUser = new this.userModel({
            ...createUserDto,
            _id: userId, 
            id: userId, 
            password: hashedPassword,
            googleId: googleId ?? null,
            facebookId: facebookId ?? null,
            twitterId: twitterId ?? null,
            githubId: githubId ?? null,
            figmaId: figmaId ?? null,
            linkedinId: linkedinId ?? null,
            slackId: slackId ?? null,
            atlassianId: atlassianId ?? null,
            gitlabId: gitlabId ?? null,
            bitbucketId: bitbucketId ?? null,
            discordId: discordId ?? null,
            twitchId: twitchId ?? null,
            steamId: steamId ?? null,
            appleId: appleId ?? null,
            amazonId: amazonId ?? null,
            patreonId: patreonId ?? null,
            dropboxId: dropboxId ?? null,
            metamaskId: metamaskId ?? null,
            activeDirectoryId: activeDirectoryId ?? null,
        });

        await newUser.save();
        this.cacheService?.delPattern("mongoose:users:user:*");
        return includePassword ? newUser.toObject() : this.omitPassword(newUser);
    }

    /**
     * Search users with keyset cursor pagination (standby store)
     */
    @NoCache()
    async search(filter: UserSearchRepoFilter): Promise<IUser[]> {
        const query: Record<string, unknown> = {};

        if (typeof filter.isActive === 'boolean') {
            query.isActive = filter.isActive;
        }

        if (filter.q?.trim()) {
            // Escape metacharacters: user input must match literally (no ReDoS, no wildcards).
            const regex = new RegExp(escapeRegExp(filter.q.trim()), 'i');
            query.$or = [
                { email: regex },
                { username: regex },
                { firstName: regex },
                { lastName: regex },
            ];
        }

        if (filter.cursorCreatedAt && filter.cursorId) {
            query.$and = [
                {
                    $or: [
                        { createdAt: { $lt: filter.cursorCreatedAt } },
                        {
                            createdAt: filter.cursorCreatedAt,
                            id: { $lt: filter.cursorId },
                        },
                    ],
                },
            ];
        }

        const users = await this.userModel
            .find(query)
            .sort({ createdAt: -1, id: -1 })
            .limit(filter.limit);

        return users.map((user) => this.omitPassword(user));
    }

    /**
     * Find a user by their ID
     * @param id - The ID of the user to find
     * @returns The user
     */
    @EnableCache()
    async findById(id: string) {
        const user = await this.userModel.findById(id);
        if (!user) {
            throw new NotFoundException(`User with ID ${id} not found`);
        }
        return this.omitPassword(user);
    }

    /**
     * Update a user in the MongoDB database
     * @param id - The ID of the user to update
     * @param updateUserDto - The user data to update
     * @param shouldOmitPassword - Whether to omit the password from the user data
     * @returns The updated user
     */
    @EnableCache()
    async update(id: string, updateUserDto: Partial<IUser>, shouldOmitPassword: boolean = true): Promise<IUser> {
        if (updateUserDto.password && !isPasswordHashed(updateUserDto.password)) {
            updateUserDto.password = await hashPassword(updateUserDto.password);
        }

        if (updateUserDto.username || updateUserDto.email) {
            const query: FilterQuery<User> = { _id: { $ne: id } };
            if (updateUserDto.username) query.username = updateUserDto.username;
            if (updateUserDto.email) query.email = updateUserDto.email;

            const existingUser = await this.userModel.findOne(query);
            if (existingUser) {
                throw new ConflictException('Username or email already in use');
            }
        }

        const updatedUser = await this.userModel.findByIdAndUpdate(
            id,
            updateUserDto,
            { new: true },
        );

        if (!updatedUser) {
            throw new NotFoundException(`User with ID ${id} not found`);
        }

        this.cacheService?.delPattern("mongoose:users:user:*");
        return shouldOmitPassword ? this.omitPassword(updatedUser) : updatedUser.toObject() as IUser;
    }

    /**
     * Remove a user from the MongoDB database
     * @param id - The ID of the user to remove
     * @returns The removed user
     */
    @EnableCache()
    async remove(id: string): Promise<IUser> {
        const deletedUser = await this.userModel.findByIdAndDelete(id);
        if (!deletedUser) {
            throw new NotFoundException(`User with ID ${id} not found`);
        }
        this.cacheService?.delPattern("mongoose:users:user:*");
        return this.omitPassword(deletedUser);
    }

    private omitPassword(user: User): IUser {
        const { password, ...userWithoutPassword } = user.toObject();
        return {
            ...userWithoutPassword,
        } as IUser;
    }
}
