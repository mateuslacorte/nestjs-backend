import { WebsocketService } from './websocket.service';
import { AbstractWebsocketService } from './abstract-websocket.service';
import { RedisPubSubService } from '@common/pubsub/redis-pubsub.service';
import { Server } from 'socket.io';

function mockPubSub(): RedisPubSubService {
  return { subscribe: jest.fn().mockResolvedValue(undefined), publish: jest.fn() } as unknown as RedisPubSubService;
}

function makeServer(): { server: Server; close: jest.Mock } {
  const close = jest.fn((cb?: () => void) => { cb?.(); });
  return { server: { close } as unknown as Server, close };
}

describe('WebsocketService', () => {
  it('extends AbstractWebsocketService', () => {
    const service = new WebsocketService(mockPubSub());
    expect(service).toBeInstanceOf(AbstractWebsocketService);
    expect(service).toBeInstanceOf(WebsocketService);
  });

  it('inherits client registry behavior from the abstract base', () => {
    const service = new WebsocketService(mockPubSub());
    const client = {
      id: 'sock-1',
      emit: jest.fn(),
    } as never;

    service.addClient(client);
    expect(service.getClient('sock-1')).toBe(client);
    expect(service.sendToClient('sock-1', 'evt', { ok: true })).toBe(true);
  });

  it('disconnects a user when a session-revoked event arrives', async () => {
    const pubSub = mockPubSub();
    const service = new WebsocketService(pubSub);
    const disconnect = jest.spyOn(service, 'disconnectUser').mockReturnValue(1);
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'debug').mockImplementation(() => undefined);

    await service.onModuleInit();
    const calls = (pubSub.subscribe as jest.Mock).mock.calls;
    const onRevoked = calls.find(([channel]) => channel === 'pubsub:events:session-revoked')[1];
    onRevoked({ event: 'session.revoked', operationId: 'x', payload: { userId: 'u1' } });
    onRevoked({ event: 'session.revoked', operationId: 'y', payload: {} });

    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalledWith('u1');
    jest.restoreAllMocks();
  });

  describe('onApplicationShutdown', () => {
    it('broadcasts server:shutdown to all connected clients', async () => {
      const service = new WebsocketService(mockPubSub());
      const emit = jest.fn();
      service.addClient({ id: 'c1', emit } as never);

      await service.onApplicationShutdown();

      expect(emit).toHaveBeenCalledWith('server:shutdown', {});
    });

    it('calls server.close() when server is set', async () => {
      const service = new WebsocketService(mockPubSub());
      const { server, close } = makeServer();
      service.setServer(server);

      await service.onApplicationShutdown();

      expect(close).toHaveBeenCalledTimes(1);
    });

    it('does not throw when no server is set', async () => {
      const service = new WebsocketService(mockPubSub());
      await expect(service.onApplicationShutdown()).resolves.toBeUndefined();
    });
  });
});
