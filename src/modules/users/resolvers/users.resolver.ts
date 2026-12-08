import { Resolver, Query, Args, Mutation, Int } from '@nestjs/graphql';
import { normalizeSearchQuery } from '@common/database/like.util';
import { UseGuards } from '@nestjs/common';
import { UserModel, UsersPageModel, OperationResultModel } from '../models/users.model';
import { UsersService } from '../users.service';
import { CreateUserDto } from '../dtos/create-user.dto';
import { UpdateUserDto } from '../dtos/update-user.dto';
import { JwtAuthGuard } from '../../auth/guards/jwtauth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/decorators/roles.decorator';
import { CurrentUserId } from '../../auth/decorators/current-user-id.decorator';
import { Role } from '../../auth/enums/role.enum';
import { Audit } from '@common/audit/decorators/audit.decorator';

@Resolver(() => UserModel)
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersResolver {
    constructor(private readonly usersService: UsersService) {}

    @Query(() => UsersPageModel)
    @Roles(Role.SUPER)
    async users(
        @Args('cursor', { nullable: true }) cursor?: string,
        @Args('limit', { type: () => Int, nullable: true }) limit?: number,
        @Args('q', { nullable: true }) q?: string,
        @Args('isActive', { nullable: true }) isActive?: boolean,
    ): Promise<UsersPageModel> {
        return this.usersService.search({ cursor, limit, q: normalizeSearchQuery(q), isActive });
    }

    @Query(() => UserModel, { nullable: true })
    @Roles(Role.SUPER)
    async user(@Args('id') id: string): Promise<UserModel | null> {
        return this.usersService.findById(id);
    }

    @Query(() => UserModel, { nullable: true })
    @Roles(Role.SUPER)
    async userByEmail(@Args('email') email: string): Promise<UserModel | null> {
        return this.usersService.findByEmail(email);
    }

    @Mutation(() => OperationResultModel)
    @Roles(Role.SUPER)
    @Audit({
        action: 'user.create',
        category: 'user',
        description: 'Create user (admin, GraphQL)',
        identifierFrom: 'email',
        userIdFrom: 'id',
    })
    async createUser(
        @Args('userData') userData: CreateUserDto,
        @CurrentUserId() actorId?: string,
    ): Promise<OperationResultModel> {
        return this.usersService.create(userData, actorId);
    }

    @Mutation(() => OperationResultModel)
    @Roles(Role.SUPER)
    @Audit({
        action: 'user.update',
        category: 'user',
        description: 'Update user (admin, GraphQL)',
        userIdFrom: 'id',
        userIdParam: 'id',
    })
    async updateUser(
        @Args('id') id: string,
        @Args('userData') userData: UpdateUserDto,
        @CurrentUserId() actorId?: string,
    ): Promise<OperationResultModel> {
        return this.usersService.update(id, userData, actorId);
    }

    @Mutation(() => OperationResultModel)
    @Roles(Role.SUPER)
    @Audit({
        action: 'user.delete',
        category: 'user',
        description: 'Delete user (admin, GraphQL)',
        userIdFrom: 'id',
        userIdParam: 'id',
    })
    async removeUser(
        @Args('id') id: string,
        @CurrentUserId() actorId?: string,
    ): Promise<OperationResultModel> {
        return this.usersService.remove(id, actorId);
    }
}
