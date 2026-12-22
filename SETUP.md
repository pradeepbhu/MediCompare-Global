# Local development

This workspace is synthetic. Keep credentials, screenshots containing sign-in values, database state and mobile signing files outside source control. Never enter real medical information. The Docker-free setup below preserves an existing embedded database.

## Resume an existing checkout

Use Node 24 or 26 and pnpm 10.20.0. Substitute `npx --offline pnpm@10.20.0` when the pinned tool is cached but absent from PATH. On a new machine use `npx -y pnpm@10.20.0` once. Do not run dependency installation on a working checkout merely to restart it.

1. Check `git status -sb`, the [checkpoint](PROGRESS.md) and `pnpm healthcheck`. Do not start duplicate services.
2. On this Apple Silicon Mac use `pnpm infra:up` for the stopped database, Redis and private object store. Existing managed services are reused. `pnpm infra:check` validates service access and migration state.
3. For a pending migration or new machine run `pnpm setup:local`. This prepares Prisma, applies pending migrations and provisions the dedicated administrator only when absent. It does not run the full seed on an existing embedded cluster. If existing state is incomplete, stop and inspect the reported missing files.
4. Run `pnpm demo:accounts` after initial provisioning to prepare the observer and negative fixtures for regression. Run `pnpm dev` in one terminal and `pnpm mobile` in a second. Verify `pnpm healthcheck` from a third. For web work alone use `pnpm healthcheck:web`. Metro serves development clients and does not install a native application.
5. Use the [marketplace](http://127.0.0.1:3000) or [workspace](http://127.0.0.1:3001). Run `pnpm staff:code delhi-admin` privately for invitation management, `pnpm staff:code delhi` for the coordinator and `pnpm staff:code regional` for membership switching. Run `pnpm patient:code` privately to use the separate synthetic patient in My care. The demo button still opens shared history.

## Fresh checkout only

With no installed workspace dependencies, run `pnpm install --frozen-lockfile`, then `pnpm setup:local`. The fresh path initializes the embedded cluster, runs migrations, provisions synthetic accounts and applies runtime grants. Never copy another developer's local credentials. The service installer is for macOS arm64. Other systems may run the web workflow on embedded PostgreSQL with direct transactional delivery or use the [separate Compose environment](infra/CONTAINERS.md).

## Tests and shutdown

Stop the web, worker and API dev processes with Ctrl+C before production builds. Keep PostgreSQL running. Use `pnpm contract`, `pnpm check`, `pnpm audit --prod` and, with local services active, `node --test scripts/services.test.mjs`. Chrome is used locally. Tests append synthetic activity. The invitation browser test revokes its own pending invitation and leaves existing pending invitations untouched.

Stop the mobile terminal with Ctrl+C. `pnpm infra:down` stops managed development infrastructure and preserves files. Use it only when this checkout's services can safely stop. See [troubleshooting](TROUBLESHOOTING.md) and [recovery](DEPLOYMENT.md).

## Reproduce native compile checks on Apple Silicon

Follow the [mobile guide](apps/patient-mobile/README.md) for Metro and emulator routing. Use the toolchains in [environment](ENVIRONMENT.md). The following runs from the repository root. It generates missing projects only. The first dependency fetch may need network access. The targets are unsigned iOS simulator builds and debug Android arm64 APKs. No device is installed or launched.

```sh
(
  set -eu
  export EXPO_NO_TELEMETRY=1 EXPO_OFFLINE=1 CI=1 COCOAPODS_DISABLE_STATS=true RCT_NO_LAUNCH_PACKAGER=1
  export JAVA_HOME="$(/usr/libexec/java_home -v 17)"
  export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
  for app in patient partner; do
    root="$PWD/apps/$app-mobile"
    scheme=MediCompare
    if [ "$app" = partner ]; then scheme=MediComparePartner; fi
    for platform in ios android; do
      if [ ! -d "$root/$platform" ]; then
        (cd "$root" && node_modules/.bin/expo prebuild --platform "$platform" --no-install)
      fi
    done
    (cd "$root/ios" && pod install --no-repo-update)
    xcodebuild -workspace "$root/ios/$scheme.xcworkspace" -scheme "$scheme" \
      -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
      -derivedDataPath "$PWD/.local/ios-build-$app" -jobs 3 CODE_SIGNING_ALLOWED=NO ARCHS=arm64 ONLY_ACTIVE_ARCH=YES build
    (cd "$root/android" && ./gradlew :app:assembleDebug -PreactNativeArchitectures=arm64-v8a --max-workers=2)
  done
)
```

Once all four builds finish, run `JAVA_HOME=$(/usr/libexec/java_home -v 17) sh scripts/verify-native.sh`. This checks package and bundle identifiers, architecture, Android debug signatures and backup settings, and the iOS local networking flag. If the native configuration changes, synchronize the generated project before rebuilding. Preserve any local native edits.


## Local identity and directory checkpoint · 2026-12-21

In My care choose Create account or a sandbox method. Use a unique lowercase @example.test address or a fictional number in +12025550100–0199 or +447700900000–999. Run `pnpm otp:read <challengeId>` privately from the host checkout. Enter the result in the same dialog, pair a test authenticator and store the recovery codes privately. In Compose use the API container's `node scripts/otp-read.mjs <challengeId>` from /workspace. Each database has separate identities.

For future staging, register a confidential client per provider with an exact HTTPS callback under the application's control. Supply GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI and the corresponding APPLE_ variables to the API process only. Use a current Apple client secret. ProviderFlow.configured reads these values. Environment settings alone do not activate live sign-in. First implement server-side transaction storage bound to the initiating browser, route the Google GET and Apple form POST callbacks through ProviderFlow.callback, isolate real subjects from sandbox records and test with authorized credentials. No public callback is currently mounted.


## Invited staff enrollment · 2026-12-21

Use the same environment for the administrator and recipient. In ERP choose Invitations, select the intended branch role and invite a unique synthetic handle such as `new-demo-team07`. The suffix must contain 3–48 lowercase letters, digits or hyphens. In a private browser window choose Activate invitation and enter the handle. Run the command displayed on the verification page in a private terminal from the project root.

- Host ERP on port 3001 uses `pnpm otp:read <challenge-id>`.
- Docker ERP on port 13001 in this checkout uses `.local/dc exec -w /workspace api node scripts/otp-read.mjs <challenge-id>`. For a fresh checkout use the Compose prefix in [container setup](infra/CONTAINERS.md) in place of `.local/dc`.

Enter the code and a unique 12–128 character test password. Confirm the organization and add the private setup key to a test authenticator with a 30-second period and six digits. Enter its current code, accept and save all eight backup codes privately. Sign in with the next authenticator code. A code used for pairing cannot sign in again.

Recover staff access requires one unused backup code, a replacement password and fresh pairing. Confirmation invalidates all sessions and the entire previous recovery set. If no recovery codes remain, independent recovery is unavailable. Existing seeded accounts continue to use the fixture commands.


## Branch role permissions and retirement · 2026-12-21

Sign in as a team administrator, open Invitations and expand Create a branch role. Choose the branch and optionally enable status review. Select the saved role under Access on acceptance. To remove it from future use, choose Retire selected role and confirm. To terminate access, revoke each pending invitation or accepted membership separately.

## Run both Android clients on a booted emulator

From the root with the local API running, use `pnpm android` or `npm run android`. From either apps/patient-mobile or apps/partner-mobile run `npm run android` for one app. Select a specific booted emulator with ANDROID_SERIAL if multiple are running. The shared launcher uses adb reverse for ports 4000 and 8081 (patient) or 8082 (partner), reuses installed debug clients and starts missing Metro servers on loopback. Keep the host API running for sign-in and discovery. Use REBUILD_ANDROID=1 for native changes with the generated Android project and cached Gradle dependencies. Switch apps through Android Recents.
