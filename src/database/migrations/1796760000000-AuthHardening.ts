import { MigrationInterface, QueryRunner } from "typeorm";

export class AuthHardening1796760000000 implements MigrationInterface {
    name = 'AuthHardening1796760000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" ADD "passwordChangedAt" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "users" ADD "emailVerified" boolean NOT NULL DEFAULT false`);
        // Active accounts have either confirmed their email or come from a trusted login path.
        await queryRunner.query(`UPDATE "users" SET "emailVerified" = "isActive"`);
        // Tokens are now stored as sha256 hashes; plaintext ones left behind would never match.
        await queryRunner.query(`UPDATE "users" SET "passwordResetToken" = NULL, "passwordResetExpires" = NULL, "emailVerificationToken" = NULL, "emailVerificationExpires" = NULL`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "emailVerified"`);
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "passwordChangedAt"`);
    }
}
