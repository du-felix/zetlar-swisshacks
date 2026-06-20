# Zetlar — Mobile (Android) build

The web app is wrapped as a native Android app using **[Capacitor](https://capacitorjs.com)**.
Capacitor reuses ~100% of the existing React/Vite code — it just adds a native
Android shell (the `android/` folder) around the built web assets.

- **App name:** Zetlar
- **Package ID:** `com.zetlar.app`
- **Platform:** Android (the `.apk` format is Android-only)

---

## From zero to APK (no prior setup) — start here

If you've never built a mobile app before, follow these five steps in order.
Steps 1–2 are one-time installs.

### 1. Install the two tools you need

- **Node.js (LTS)** — https://nodejs.org → download the "LTS" installer, run it.
  Verify in a terminal: `node -v` (should print v18 or higher).
- **Android Studio** — https://developer.android.com/studio → install with the
  default options. On first launch it downloads the **Android SDK** for you and
  asks you to accept the SDK licenses — say yes. (This is exactly the piece the
  cloud session couldn't download.) Android Studio also bundles a compatible JDK,
  so you don't need to install Java separately.

### 2. Get the code onto your machine

Open a terminal and run (replace the URL only if you use SSH):

```bash
git clone https://github.com/du-felix/swisshacks.git
cd swisshacks
git checkout feat/mobile-app      # the branch with the mobile app
```

### 3. Build the web app

```bash
cd frontend
npm install
npm run build
npx cap sync android
```

### 4. Open in Android Studio and build the APK

```bash
npx cap open android              # opens the android/ project in Android Studio
```

Wait for Android Studio to finish "Gradle sync" (bottom status bar). Then in the
top menu: **Build ▸ Build Bundle(s) / APK(s) ▸ Build APK(s)**. A notification
appears when it's done — click **locate** to reveal `app-debug.apk`.

The file is at:
`frontend/android/app/build/outputs/apk/debug/app-debug.apk`

### 5. Put it on your phone

See [Install on a phone](#install-on-a-phone) below. In short: copy the `.apk`
to the phone, allow "install unknown apps", tap it.

That's the whole journey. The rest of this document is reference detail.

---

## How it fits together

```
npm run build           → builds the web app into  dist/
npx cap sync android    → copies dist/ into the native Android project (android/)
gradle assembleDebug    → compiles the APK:  android/app/build/outputs/apk/debug/app-debug.apk
```

Always run `npm run build && npx cap sync android` after changing any web code,
so the native project picks up the latest UI.

---

## Prerequisites (one-time, on your machine)

| Tool | Why | Notes |
| ---- | --- | ----- |
| **JDK 21** | compile the app | `java -version` should print 21 |
| **Android SDK** | Android build tools | easiest via **Android Studio** (bundles the SDK) |
| **Node 18+** | build the web app | already used for the web frontend |

The simplest route is to install **[Android Studio](https://developer.android.com/studio)** —
it ships the SDK, the build tools and an emulator, and it accepts the SDK
licenses for you.

> **Why this isn't built in the cloud session:** the remote environment's network
> policy blocks `dl.google.com` and `maven.google.com`, which Android needs for the
> SDK and the Android Gradle Plugin. Building locally (or allowlisting those two
> hosts in the environment's egress settings) resolves this.

---

## Build the debug APK

A **debug APK** is signed with an automatic test key — perfect for installing on a
phone to try the app. (A *release* APK for the Play Store needs your own signing
keystore; see the last section.)

### Option A — Android Studio (GUI, recommended for first time)

```bash
cd frontend
npm install
npm run build
npx cap sync android
npx cap open android          # opens the android/ project in Android Studio
```

In Android Studio: **Build ▸ Build Bundle(s) / APK(s) ▸ Build APK(s)**.
When it finishes, click **locate** to find `app-debug.apk`.

### Option B — command line

```bash
cd frontend
npm install
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

The APK lands at:

```
frontend/android/app/build/outputs/apk/debug/app-debug.apk
```

---

## Install on a phone

1. Transfer `app-debug.apk` to the phone (USB, email, or a download link).
2. On the phone: **Settings ▸ Security**, allow *"Install unknown apps"* for the app
   you'll open the file with (e.g. your browser or file manager).
3. Tap the `.apk` and confirm the install. The Zetlar app appears in your launcher.

Or, with the phone connected via USB (developer mode on):

```bash
cd frontend/android
./gradlew installDebug      # builds + installs straight onto the connected device
```

---

## Backend connection

The app's API base URL is baked in **at build time** from `VITE_API_BASE_URL`
(see `frontend/.env.local`). `localhost` will **not** work on a physical phone —
point it at a reachable backend before building:

```bash
# frontend/.env.local
VITE_API_BASE_URL=https://your-deployed-backend.example.com/api
```

For testing on a phone on the same Wi-Fi as your dev machine, you can use your
computer's LAN IP, e.g. `http://192.168.1.20:8000/api`. Without a reachable
backend the UI still renders; it just won't load live data.

---

## Release APK (Play Store) — later

A release build needs your own signing key:

```bash
keytool -genkey -v -keystore zetlar-release.keystore \
  -alias zetlar -keyalg RSA -keysize 2048 -validity 10000
```

Then wire the keystore into `android/app/build.gradle` (`signingConfigs`) and run
`./gradlew assembleRelease`. Keep the keystore safe and **never commit it** — the
Package ID + key together are your app's permanent identity on the Play Store.
