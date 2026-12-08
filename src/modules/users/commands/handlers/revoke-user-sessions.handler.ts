import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { RevokeUserSessionsCommand } from '../revoke-user-sessions.command';
import { TokenRevocationService } from '@common/auth/token-revocation.service';

@CommandHandler(RevokeUserSessionsCommand)
export class RevokeUserSessionsHandler implements ICommandHandler<RevokeUserSessionsCommand> {

  constructor(private readonly tokenRevocation: TokenRevocationService) {}

  async execute(command: RevokeUserSessionsCommand): Promise<void> {
    console.debug(`Revoking all sessions for user ${command.userId}`);
    await this.tokenRevocation.revokeAllSessions(command.userId);
  }
}
