# MediCompare native development

The patient and partner companions use Expo 58.1.4, React Native 0.88.2 and React 19.3.0 on Android and iOS. Both use the generated API schema and the shared MediCompare design tokens.

## Local setup

From the repository root, follow the main README to initialize the synthetic database and start the loopback API at port 4000. Install with the workspace's pinned pnpm 10.20.0. No accounts or services outside the local environment are required.

```sh
pnpm install --frozen-lockfile # fresh checkout only
pnpm --filter './apps/*-mobile' typecheck
pnpm --filter './apps/*-mobile' test
pnpm --filter './apps/*-mobile' build
```

The build command exports production-mode Hermes JavaScript bundles for Android and iOS to each app's ignored `dist/` directory. Native compilation and simulator interaction are separate verification gates.

## Metro

Run each development server in its own terminal after starting the API.

```sh
pnpm --filter @medicompare/patient-mobile mobile:start
pnpm --filter @medicompare/partner-mobile mobile:start
```

The patient Metro server binds to loopback port 8081 and the partner Metro server binds to loopback port 8082. Scripts disable Expo telemetry and online server discovery. Use local Expo development builds. The iOS simulator can reach the API at `http://127.0.0.1:4000`.

For a connected Android emulator, forward the API and Metro ports over ADB. The application continues to address the API at loopback port 4000.

```sh
adb reverse tcp:4000 tcp:4000
adb reverse tcp:8081 tcp:8081
adb reverse tcp:8082 tcp:8082
```

Generate each native project with Expo's prebuild command, then use the local platform toolchain to build a development client. Native directories are generated locally and ignored by Git. No Expo Go, external build service or store account is required.

```sh
pnpm --filter @medicompare/patient-mobile exec expo prebuild --platform android --no-install
pnpm --filter @medicompare/partner-mobile exec expo prebuild --platform android --no-install
```

For an arm64 Android development build, run the following inside each generated `android/` directory. The build requires a compatible JDK, installed Android SDK and Gradle dependencies. Disable the development network inspector when testing patient or staff credentials.

```sh
./gradlew :app:assembleDebug --no-daemon --max-workers=2 -PreactNativeArchitectures=arm64-v8a -PEX_DEV_CLIENT_NETWORK_INSPECTOR=false
```

For iOS, generate the native projects with `expo prebuild --platform ios --no-install` from each mobile workspace, install their CocoaPods dependencies using the local Xcode toolchain, and compile the development clients. Set `EX_DEV_CLIENT_NETWORK_INSPECTOR=false` in the environment during authenticated development build setup.

## Patient discovery

- Browse the live synthetic catalog anonymously. Search by service, provider, specialty and city. Select origin and destination independently, and switch between local, anywhere and medical travel discovery.
- Review route availability, estimated prices in the original currency, known inclusions and exclusions, language availability and insurance confirmation status.
- Compare up to four like-service offerings with horizontal scrolling. Save choices for the current app session.
- Open My care and sign in using an individual synthetic patient account, password and current authenticator code. View and paginate private care history. Create or recover the account in the local marketplace web portal.
- Sign out on this device or confirm sign-out on all devices. Tokens are memory-only. Leaving My care or making the app inactive clears the visible profile and history and cancels pending reads. Returning revalidates the session and retrieves history. Guest selections remain available.

## Partner companion

- Enter an existing synthetic staff account, its local password and current MFA code. See the main README for the staff fixture and code command.
- Select among memberships returned by the authenticated API. Refresh, filter and paginate the read-only scoped request queue.
- Sign out to clear credentials and request server session revocation. Session tokens are memory-only. The queue clears when the app goes inactive and is retrieved again on return. Memberships without case access are denied the queue.

## Remaining mobile gates

The current mobile slice covers anonymous discovery, comparison, individual patient sign-in with read-only care history and scoped staff queue access. Mobile signup, recovery, consented request creation, clinical document handling, tasks, messaging, offline persistence, push, localization and native authenticated UI end-to-end verification remain pending. All catalog records and prices are synthetic. See the root PROGRESS.md for recorded build and verification status.
