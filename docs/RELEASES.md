# Releases: one app, four steps

Inverna is one App Store Connect app (`com.oooflabs.inverna`, app
6839721977). A change moves through four steps. The first two are their own
builds with their own app IDs, so they install next to Inverna with their own
data: testing never touches your real nights, settings and scores.

| # | Step | App on the phone | App ID | `APP_VARIANT` | Build profile | Who | How |
|---|---|---|---|---|---|---|---|
| 1 | Dev | **Inverna Dev** | `com.oooflabs.inverna.dev` | `development` | `development-device` (`development` for the Simulator) | you | ad hoc; loads live code from Metro |
| 2 | Internal | **Inverna Internal** | `com.oooflabs.inverna.internal` | `internal` | `internal` | you | ad hoc; a release build, no Metro |
| 3 | External beta | **Inverna** | `com.oooflabs.inverna` | `production` | `production` | Night testers (public link) | TestFlight |
| 4 | Release | **Inverna** | `com.oooflabs.inverna` | `production` | (the same build as step 3) | everyone | App Review, then the App Store |

Steps 3 and 4 are the same build, so what testers had is what ships. They're
also the same app ID, so on one phone the TestFlight and App Store versions
replace each other and share data.

Dev and Internal aren't on App Store Connect, so they have no product to buy:
they skip the paywall, and Settings has a "Preview free tier" switch to see
the locks. Inverna sells `com.oooflabs.inverna.unlock` (a free test purchase in
TestFlight).

`app.config.ts` maps each variant to its name, app ID, link scheme
(`inverna-dev`, `inverna-internal`, `inverna`) and icons. On iOS each app has
an Icon Composer bundle (`assets/images/Inverna*.icon`): the white mark as one
glass layer over a solid fill, which iOS 26 renders as default, dark, clear
(Liquid Glass) and tinted by itself. Dev is blue with a DEV band, Internal
green with an INTERNAL band, Inverna indigo with no band. Android and the web
use matching PNGs. All of it comes from one file,
`assets/brand/inverna-mark.svg`:

```bash
node scripts/brand-assets.cjs                             # .icon bundles, icon, splash, favicon, Android
uv run --with pillow python scripts/variant-icons.py      # Dev/Internal bands and PNGs
```

With `APP_VARIANT` unset the config is production, so the web export and
anything unconfigured get the real app.

## Moving a change along

1. **Dev:** day-to-day work against Metro (`make build-ios-dev` once, then
   `make expo-dev`).
2. **Internal:** when a commit is good, `make build-ios-internal` and install
   it from the build page.
3. **External beta:** the same commit, `make build-ios-release`, then
   `make submit-release BUILD=<id>`. It reaches internal testers once
   processed. Add it to Night testers; Apple reviews the first build of each
   version for external testers. See `docs/store/TESTFLIGHT.md`.
4. **Release:** when the beta holds up, send that same build to App Review
   from App Store Connect.

When the listing is public, replace the App Store placeholders on the [site
homepage](../site/public/index.html) with the [production
listing](https://apps.apple.com/app/id6839721977) and deploy the site.

## Commands

```bash
make build-ios-dev              # Inverna Dev for your iPhone
make build-ios-internal         # Inverna Internal for your iPhone
make build-ios-release          # Inverna, for TestFlight and the App Store
make submit-release BUILD=<id>  # upload the selected Inverna build to App Store Connect
```

If `submit-release` can't read the downloaded build (it arrives as a zip of
the IPA), unzip it and pass the `.ipa` to
`rnd submit -p ios -e production --path <file>.ipa`.

## Build numbers

`appVersionSource` is `local`: build numbers live in `VARIANTS` in
`app.config.ts`. Raise Inverna's `buildNumber` before every upload; a repeated
number is rejected. Dev and Internal aren't uploaded, so theirs don't matter.

## Signing

Cloud builds (`.github/workflows/eas-build.yml`) sign with the distribution
certificate in the `EAS_IOS_DIST_P12` secret. Provisioning profiles are made
per app ID at build time with the App Store Connect API key secrets:

- ad hoc (Dev, Internal): `rnd ad-hoc <app id>`, listing the registered devices;
- App Store (Inverna): `rnd app-store <app id>`.

Each app ID is registered on the team with the Push Notifications capability,
which `expo-notifications` asks for.

## Retired: Inverna Beta

Until 2026-12-06 TestFlight used a separate App Store Connect app, Inverna Beta
(`com.oooflabs.inverna.beta`, app 6839721993). No more builds go there; its
testers move to Inverna's Night testers group once that has an approved build.
