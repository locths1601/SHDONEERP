-- =========================================================================
-- DEV ONLY - NOT A MIGRATION.
-- Dedicated account for automated UI verification by agents (ticket E02, approved by the owner
-- on 2026-12-05). It lets an agent sign in on localhost without handling a real person's password.
--
-- RUN (the switch must repeat the name of the database you are connected to; that is how you
-- state "this is a developer database"):
--   sqlcmd -S localhost -E -d <DevDb> -b -v ThisIsADevDatabase="<DevDb>" -i database\scripts\seed-dev-agent-account.sql
-- The script REFUSES to change anything when the switch is missing or names another database.
-- Never run it on a shared, staging or production database: the credentials are public.
--
-- WHAT IT CREATES (idempotent - run it again to restore exactly this state):
--   * one user, active, no forced password change, lockout cleared;
--   * membership of ADMINISTRATORS, so sp_Identity_User_GetEffectivePermissions returns every
--     permission (including ones added by later migrations) and every screen opens.
--
-- MARKER - how to find and disable it:
--   * fixed Id DE0A6E17-0000-4000-8000-0000000E0002, username 'dev-agent-ui',
--     e-mail on the reserved domain '@dev.invalid', full name starting with '[DEV ONLY]';
--   * find:    SELECT [Id], [Username], [IsActive] FROM [dbo].[Identity_Users] WHERE [Email] LIKE N'%@dev.invalid';
--   * disable: UPDATE [dbo].[Identity_Users] SET [IsActive] = 0, [UpdatedAtUtc] = SYSUTCDATETIME()
--              WHERE [Id] = 'DE0A6E17-0000-4000-8000-0000000E0002';
--     (or lock it in the account administration screen; running this seed again re-enables it).
--
-- CREDENTIALS: seed-dev-agent-account.env.example, next to this file (public test values).
-- The hash below is produced by the application's own PasswordHasher - never edit it by hand.
-- After changing the example password, rewrite it with the test-project utility
-- DevAgentAccountSeedTests.Regenerate_SeedHash_FromTheExamplePassword (see the example file);
-- DevAgentAccountSeedTests fails the build's test run when the two files disagree.
--
-- Keep this script a single batch (no GO): the refusal below must stop all of it.
-- =========================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;

IF N'$(ThisIsADevDatabase)' <> DB_NAME()
    THROW 51000, N'Refused: pass -v ThisIsADevDatabase="<name of the connected database>" to confirm this is a developer database. Nothing was changed.', 1;

DECLARE @UserId UNIQUEIDENTIFIER = 'DE0A6E17-0000-4000-8000-0000000E0002';
DECLARE @Username NVARCHAR(50) = N'dev-agent-ui';
DECLARE @Email NVARCHAR(100) = N'dev-agent-ui@dev.invalid';
DECLARE @FullName NVARCHAR(150) = N'[DEV ONLY] Agent UI verification';
DECLARE @PasswordHash NVARCHAR(256) = N'10000.fCautghAbRlu5MU5/bm6TA==.rlcIuVOAEBLip5VP35Ufq/LGP9op8uJsw9iBKw+LuVI=';

DECLARE @AdministratorsId UNIQUEIDENTIFIER =
    (SELECT [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = N'ADMINISTRATORS' AND [IsActive] = 1);
IF @AdministratorsId IS NULL
    THROW 51001, N'Refused: active group ADMINISTRATORS not found - replay the migrations first. Nothing was changed.', 1;

IF EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE ([Username] = @Username OR [Email] = @Email) AND [Id] <> @UserId)
    THROW 51002, N'Refused: the reserved username or e-mail already belongs to a different account. Nothing was changed.', 1;

BEGIN TRAN;

IF NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @UserId)
BEGIN
    INSERT [dbo].[Identity_Users] ([Id], [Username], [Email], [PasswordHash], [FullName], [IsActive], [MustChangePassword])
    VALUES (@UserId, @Username, @Email, @PasswordHash, @FullName, 1, 0);
END
ELSE
BEGIN
    UPDATE [dbo].[Identity_Users]
    SET [Username] = @Username,
        [Email] = @Email,
        [FullName] = @FullName,
        [IsActive] = 1,
        [MustChangePassword] = 0,
        [LockedAtUtc] = NULL,
        [LockReason] = NULL,
        [LockSource] = NULL,
        [FailedLoginCount] = 0,
        [LockoutEndUtc] = NULL,
        -- A changed password ends the sessions issued for the old one (UserSessionValidator);
        -- an unchanged one must leave running sessions alone.
        [PasswordChangedAtUtc] = CASE WHEN [PasswordHash] <> @PasswordHash COLLATE Latin1_General_BIN2 THEN SYSUTCDATETIME() ELSE [PasswordChangedAtUtc] END,
        [PasswordHash] = @PasswordHash,
        [UpdatedAtUtc] = SYSUTCDATETIME()
    WHERE [Id] = @UserId;
END;

IF NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupMembers] WHERE [UserId] = @UserId AND [UserGroupId] = @AdministratorsId)
BEGIN
    INSERT [dbo].[Identity_UserGroupMembers] ([Id], [UserId], [UserGroupId])
    VALUES (NEWID(), @UserId, @AdministratorsId);
END;

COMMIT;

PRINT N'Dev agent account ''' + @Username + N''' is ready in database ' + DB_NAME() + N'.';
