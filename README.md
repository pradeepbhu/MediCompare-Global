# MediCompare Global

Local synthetic healthcare marketplace and provider workflow. No real records, clinical advice, live inventory, transactions or external messaging. Shared patient history is read only. Individual accounts can submit requests. Staff use locally provisioned synthetic credentials. Keep all processes on loopback.

## Start on a development machine

Use Node 24 or 26, pnpm 10.20.0 and a non-root OS account. Tested locally on macOS arm64 with Node 26.12.0. When pnpm is absent, substitute `npx -y pnpm@10.20.0` for the leading `pnpm` in each command.

```sh
pnpm install --frozen-lockfile # fresh checkout only
pnpm setup:local
pnpm demo:accounts
pnpm dev
```

For an existing installation follow [resume instructions](SETUP.md). Start both Metro servers with `pnpm mobile` in another terminal and verify with `pnpm healthcheck`. See [environment](ENVIRONMENT.md), [local services](INFRASTRUCTURE.md) and [troubleshooting](TROUBLESHOOTING.md).

Fresh bootstrap writes an ignored apps/api/.env with a random local migration password and stores the embedded database under .local. Existing environment files are preserved. The database listens on 127.0.0.1 port 55432. Prisma generates its client, deploys migrations and seeds synthetic records. Stop dev with Ctrl+C and use `pnpm db:stop` to stop the database. Restart with `pnpm db:start`. For deliberate replacement of this disposable database only, stop all app processes, keep the database running and use `RESET_LOCAL_DEMO=yes pnpm db:reset`. Do not run reset on valuable data.

## Local staff sign-in

Run `pnpm staff:code delhi` in a private interactive terminal. Without a global pnpm installation, use `npx -y pnpm@10.20.0 staff:code delhi`. Enter the account, generated password and current code in the staff workspace. Use each code once. If a code has already been used, wait for the next 30-second interval and run the command again.

Available accounts are `delhi`, `lucknow`, `dubai`, `delhi-reviewer` and `regional`. The separate `delhi-admin` account manages invitations. Invitations go to provisioned staff inside the workspace. Before acceptance use cancellation. After acceptance open Access reviews to retain or revoke that coordinator. Revocation ends sessions for this organization. Reinstatement is unavailable. The regional account can switch between Indigo Grove Health and Asterwind Care. The reviewer has branding privileges only. Both factors come from the same local fixture for testing. Keep the terminal output, key and generated files private. Never use these fixtures for real users.

## Individual patient sign-in

Guests can open a provider name on any result to compare public profiles. Choose My care for [local signup and recovery](SETUP.md) or use the [demo roster](DEMO_ACCOUNTS.md). Live social sign-in is disabled.

Run `pnpm patient:code` in a private terminal and use the displayed local account, password and current single-use code in My care. Only synthetic data is permitted. Sign in before requesting care to keep the request separate from the shared demo. Sign out after use. Sign out on all devices revokes active sessions for this individual account. Neither fixture verifies a real person.

## Try the workflow

1. Open [marketplace](http://127.0.0.1:3000). Select local care, Delhi and Cardiology. Compare the two Indigo Grove branches. Prices are illustrative. Unknown amounts stay unknown.
2. Request an appointment, read the recipient consent, and submit using the synthetic patient. There is no confirmed slot.
3. In [staff workspace](http://127.0.0.1:3001), enter the Delhi desk. Open the latest request, start review and confirm the status change. Refresh My care in the first tab. Withdraw the request and refresh the desk to verify removal.
4. Try Azamgarh to Lucknow for a surgery quotation request, Nairobi to Delhi for international discovery and Dubai for local care. Bangkok is discovery only. Staff can review requests. Sending priced quotations and booking slots remain pending.

## Verify

Stop app processes first. Keep the database running. Local browser tests use installed Google Chrome. CI uses Playwright Chromium.

```sh
pnpm contract
pnpm check
pnpm audit --prod
```

Individual commands include `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` and `pnpm e2e`. E2E starts built apps and leaves synthetic request history. See [testing](TESTING.md), [API](API_DOCUMENTATION.md), [architecture](ARCHITECTURE.md), [deployment](DEPLOYMENT.md) and [checkpoint](PROGRESS.md). The source of truth is [the V2 master](MediCompare_Codex_Master_v2_Global_Healthcare.md).

## Review a brand change

Enter the Delhi staff workspace, open Brand settings, edit the name and save a draft. Sign out, sign in as `delhi-reviewer`, then approve and publish the latest version. The reviewer cannot read cases. Sign back in as Delhi staff to see the published name. Restoring a published version creates a draft with the same review requirement. A later draft supersedes an earlier pending change. This workflow currently covers the staff display name only.
