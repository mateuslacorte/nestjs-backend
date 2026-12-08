import { OperationsController } from './operations.controller';
import { OperationStatusService } from './operation-status.service';
import { AppRequest } from '@common/http/app-http';
import { Role } from '@modules/auth/enums/role.enum';

describe('OperationsController', () => {
  const opStatus = { get: jest.fn() };
  const controller = new OperationsController(opStatus as unknown as OperationStatusService);

  beforeEach(() => opStatus.get.mockReset());

  it('passes the authenticated user so the service can check ownership', async () => {
    opStatus.get.mockResolvedValue({ operationId: 'op-1', status: 'pending' });
    const user = { id: 'u1', roles: [Role.USER] };

    await controller.get('op-1', { user } as unknown as AppRequest);

    expect(opStatus.get).toHaveBeenCalledWith('op-1', user);
  });

  it('passes an empty caller when there is no user', async () => {
    await controller.get('op-1', {} as AppRequest);
    expect(opStatus.get).toHaveBeenCalledWith('op-1', {});
  });
});
