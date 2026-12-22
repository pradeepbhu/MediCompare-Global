# MediCompare Global design system

The interface supports calm, accessible discovery and operational tasks. The public marketplace uses a warm neutral background, deep green text, teal actions and concise descriptions. The package `@medicompare/design-tokens` exports the shared palette, font families, spacing and radii in TypeScript and CSS.

## Foundations

| Token | Value | Purpose |
| --- | --- | --- |
| Ink | `#19383e` | Primary text |
| Muted | `#52696d` | Secondary text |
| Teal | `#126b63` | Interactive elements and primary buttons |
| Teal dark | `#08564f` | Primary button hover |
| Teal light | `#e4f1ed` | Accent backgrounds |
| Cream | `#f7f6f1` | Warm background |
| Surface | `#ffffff` | Cards and forms |
| Border | `#dbe5e1` | Surface separation |
| Gold | `#a26124` | Secondary emphasis |
| Error | `#9e3131` | Error text |

The default sans-serif body typeface uses local system fonts. Georgia is the serif display face. This avoids runtime font downloads. Spacing follows 4, 8, 16, 24, 32 and 48 pixel steps. Common radii are 8, 14 and 24 pixels.

## Public marketplace components

- Navigation with a mobile menu and patient journey access.
- Responsive discovery form with independently selected origin and destination.
- Catalog cards, accessible filters and explicit save / compare controls.
- Native modal dialogs with keyboard dismissal, labeled inputs, and scrolling comparison tables.
- Loading skeletons, retriable catalog error states and actionable empty states.
- Currency-aware price labels and budget calculations. Unavailable price estimates display as Unknown.
- Patient request consent and capability-based route availability are explicitly visible.

Typography is responsive, focus outlines are visible, and reduced-motion preferences are respected. The public site uses the English language and locale-aware currency and date formatting. RTL and WCAG conformance require their own validation before release.

## Imagery

The original hero photograph is AI-generated for illustration using the imagegen built-in tool, stored at `apps/marketplace-web/public/care-hero.jpg`. Prompt requested a natural editorial photograph of a physician in a teal blouse and white coat consulting with an older patient in a sage-toned room, without text, identifiable provider branding, or medical records. The image depicts fictional subjects and is not a provider credential.

## Captured browser views

- [Desktop marketplace](docs/screenshots/marketplace-desktop.png)
- [Phone-width marketplace](docs/screenshots/marketplace-mobile.png)
- [Staff dashboard](docs/screenshots/desk.png)

These captures use synthetic data and Google Chrome. Native devices and automated pixel-diff baselines remain pending.

## Local onboarding checkpoint · 2026-12-20

The staff workspace separates administrator invitations from case navigation. Native discovery and partner queue share workspace design tokens. Check large text, contrast, safe areas and screen reader focus on devices before release.

## Identity views

The review desk displays accepted grants with the last decision time, and places confirmation next to the selected account. The patient dialog distinguishes individual sign-in from shared demo access and shows loading, unavailable, expired and empty states. See [native captures](docs/screenshots/2026-12-21) for device rendering.
