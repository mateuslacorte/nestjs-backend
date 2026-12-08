import {
    WebSocketServer,
    OnGatewayConnection,
    OnGatewayDisconnect,
    OnGatewayInit,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { ConfigService } from '@nestjs/config';
import { AbstractWebsocketService } from './abstract-websocket.service';
import { Role } from '@modules/auth/enums/role.enum';
import { isOriginAllowed } from '@config/cors-origins.util';
import { UsersService } from '@modules/users/users.service';
import * as jwt from 'jsonwebtoken';
import { TokenRevocationService } from '@common/auth/token-revocation.service';
import { jwtSecret, jwtVerifyOptions } from '@common/auth/jwt-options';

export type WebsocketUser = {
    id: string;
    email?: string;
    roles: Role[];
};

export type AuthenticatedSocket = Socket & {
    userId?: string;
    user?: WebsocketUser;
    data: Socket['data'] & { user?: WebsocketUser };
};

export abstract class AbstractWebsocketGateway
    implements OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit
{
    @WebSocketServer()
    server!: Server;


    constructor(
        protected readonly websocketService: AbstractWebsocketService,
        protected readonly configService: ConfigService,
        protected readonly usersService: UsersService,
        protected readonly tokenRevocation: TokenRevocationService,
    ) {}

    afterInit(server: Server): void {
        server.use(async (socket: Socket, next) => {
            try {
                const allowed =
                    this.configService.get<string[]>('cors.origins') || [];
                const handshakeOrigin =
                    typeof socket.handshake.headers?.origin === 'string'
                        ? socket.handshake.headers.origin
                        : undefined;

                if (!isOriginAllowed(handshakeOrigin, allowed)) {
                    console.warn(
                        `Connection rejected: Origin not allowed (${handshakeOrigin || 'none'}) for ${socket.id}`,
                    );
                    return next(new Error('Origin not allowed by CORS'));
                }

                const rawAuth = socket.handshake.headers?.authorization;
                const token =
                    socket.handshake.auth?.token ||
                    (typeof rawAuth === 'string'
                        ? rawAuth.replace(/^Bearer\s+/i, '')
                        : undefined);

                if (!token) {
                    console.warn(
                        `Connection rejected: No token provided for ${socket.id}`,
                    );
                    return next(new Error('Authentication token required'));
                }

                const decoded = jwt.verify(
                    token,
                    jwtSecret(this.configService, 'access'),
                    jwtVerifyOptions(this.configService, 'access'),
                ) as { id?: string; jti?: string; iat?: number };

                if (!decoded?.id) {
                    console.warn(
                        `Connection rejected: Invalid token for ${socket.id}`,
                    );
                    return next(new Error('Invalid token'));
                }

                const dbUser = await this.usersService.findById(decoded.id);
                if (!dbUser?.isActive) {
                    console.warn(
                        `Connection rejected: User missing or inactive for ${socket.id}`,
                    );
                    return next(new Error('User not found or inactive'));
                }

                if (
                    await this.tokenRevocation.isAccessTokenRevoked(
                        { id: decoded.id, jti: decoded.jti, iat: decoded.iat },
                        dbUser.passwordChangedAt,
                    )
                ) {
                    console.warn(
                        `Connection rejected: Session revoked for ${socket.id}`,
                    );
                    return next(new Error('Session revoked'));
                }

                const user: WebsocketUser = {
                    id: dbUser.id!,
                    email: dbUser.email,
                    roles: Array.isArray(dbUser.roles) ? dbUser.roles : [],
                };

                const authSocket = socket as AuthenticatedSocket;
                authSocket.userId = user.id;
                authSocket.user = user;
                authSocket.data.user = user;

                console.log(
                    `Client authenticated: ${socket.id} (userId: ${user.id})`,
                );
                next();
            } catch (error: any) {
                console.error(
                    `Authentication error for ${socket.id}: ${error.message}`,
                );
                next(new Error('Authentication failed'));
            }
        });
    }

    handleConnection(client: Socket): void {
        const authSocket = client as AuthenticatedSocket;
        const userId = authSocket.userId ?? authSocket.data?.user?.id;
        if (!userId) {
            console.warn(`Connection rejected: No userId for ${client.id}`);
            client.disconnect();
            return;
        }

        console.log(`Client connected: ${client.id} (userId: ${userId})`);
        this.websocketService.addClient(client);
        this.afterConnection(client);
    }

    handleDisconnect(client: Socket): void {
        const authSocket = client as AuthenticatedSocket;
        const userId = authSocket.userId ?? authSocket.data?.user?.id;
        console.log(
            `Client disconnected: ${client.id} (userId: ${userId || 'unknown'})`,
        );
        this.websocketService.removeClient(client.id);
        this.afterDisconnection(client);
    }

    protected afterConnection(client: Socket): void {}
    protected afterDisconnection(client: Socket): void {}
}
