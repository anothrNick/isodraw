# Move the Cognito user pool to us-east-2

**Why:** Cognito sends sign-up and reset codes from its own sender, capped at 50 a day. To send them through SES instead, the pool and the SES identity must be in regions Cognito allows together. The pool is in us-east-1. SES is set up, verified and out of the sandbox in us-east-2, where the API already sends invites and welcome emails. A us-east-1 pool can't use a us-east-2 identity, so we move the pool next to SES rather than set SES up a second time in us-east-1.

**Why it's cheap now:** the pool has 12 users, people sign in on IsoDraw's own pages (`AUTH_MODE=cognito`), and the API reaches the pool only through `OIDC_ISSUER`, `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET`. Sessions, API tokens and MCP connections are IsoDraw's own, so nobody is signed out by the move.

**What can't move:** passwords. Cognito doesn't export them. Moved users get a "needs reset" flag in our database, and their next sign-in takes them to the reset form with a fresh code.

## 1. Code: the "needs reset" flag (ship first)

It does nothing until a flag is set, so it can be deployed ahead of the move.

- **Migration** `00014_password_reset_required.sql`: `alter table users add column password_reset_required boolean not null default false`.
- **Store:**
  - `NeedsPasswordReset(ctx, issuer, email) (bool, error)`: whether that user is flagged.
  - `ClearPasswordReset(ctx, issuer, email)`.
  - `UpsertUser` also sets the flag to false, since a successful sign-in means the person has a working password.
- **Auth** (`api/internal/auth/pages.go`):
  - A new `ErrResetRequired` maps to `403 reset_required`: "We've moved sign-in to a new system. We've emailed you a code to set a new password."
  - `SignIn`: when Cognito answers `ErrBadCredentials` and the user (current issuer and email) is flagged, call `password.Forgot` and fail with `ErrResetRequired`. This mirrors what `ErrNotConfirmed` already does with `Resend`.
  - `Reset`: after a successful reset, clear the flag.
- **Web** (`web/src/AuthPages.tsx`): on `reset_required`, go to the reset page with the email filled in and the message shown. The verify redirect on `unverified` already works this way.
- **Tests:** a flagged user who signs in gets `reset_required` and a code is sent. An unflagged user with a wrong password still gets `bad_credentials`. Resetting clears the flag.

**Trade-off:** for a flagged email, the sign-in response reveals that the account exists. That applies only to the 12 moved accounts, each until it resets, and it's behind the existing sign-in rate limit.

## 2. The new pool (Terraform)

- A separate Terraform workspace, `us-east-2`, with its own tfvars (`region = "us-east-2"`, `cognito_email_via_ses = true`). The us-east-1 state is never touched. Just changing `region` in the current setup would destroy the old pool.
- Import what was made by hand in us-east-2 rather than create duplicates: the `isodraw.app` identity, its MAIL FROM, and the `isodraw-api-mailer` user. Leave the API's current SES access key as it is.
- Cognito sends from `IsoDraw <hello@isodraw.app>` through the us-east-2 identity.
- Customize the code email templates while we're there.

## 3. Test before switching

Run a local API in `AUTH_MODE=cognito` against the new pool and a local database:

- A sign-up arrives from hello@isodraw.app through SES.
- Sign-in works.
- A flagged user is redirected to reset, and can then sign in.

## 4. Copy the users

For each of the 12 users:

1. `admin-create-user` with `email_verified=true`, their name, and `MessageAction=SUPPRESS`, so no email is sent.
2. `admin-set-user-password --permanent` with a random password nobody keeps. This makes "Forgot password" work for them.

Then re-add the admin group's members. Sign-in sets the platform admin flag from the groups, so a missing group would remove admin access.

The mapping from old to new Cognito IDs goes in a scratch file, not the repo, because it contains emails.

## 5. Switch (needs approvals)

1. **Back up** the 12 `users` rows.
2. **Switch the API** (you run it): set the three `OIDC_*` Fly secrets from the new workspace's outputs, without printing the client secret. The API restarts.
3. **Re-key the accounts** right after, in one transaction: for each user, `update users set issuer = <new>, subject = <new sub>, password_reset_required = true where issuer = <old> and subject = <old sub>`.

This order is deliberate. If the API switched second, anyone signing in to the old pool after the update would get a new, empty account. Switching the API first leaves only a short window where a moved user who tries to sign in gets "Incorrect email or password", and no account is created.

## 6. Check

- Sign in as yourself: you're sent to the reset form, a code arrives from hello@isodraw.app, and after the reset your workspaces and diagrams are there.
- Admin access still works.
- A new sign-up works, with its code sent through SES.

## 7. Clean up

- **Now:** delete the us-east-1 SES identity created on 2026-11-30. It's not needed on this route.
- **After a week or two** (you run it): turn off the old pool's deletion protection and delete it.
- Make us-east-2 the default region in Terraform.
- Update DEPLOY.md's Cognito and email sections and `features/launch.md`'s email items.
- Remove the flag column once nobody is flagged, or keep it for future moves.
