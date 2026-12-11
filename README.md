# PlayGo Music

AI-first music streaming and digital distribution network. Free listening and creator publishing, supported by paid advertising; no music generation. One identity and backend for web, Android and iOS, with listener `/`, creator `/studio`, admin `/admin` and proposed advertiser `/ads` interfaces.

## Status
Documentation baseline v1 draft. No application code, deployed infrastructure, approved payouts or distribution contracts. Proposed technologies and commercial rules require review. This public repository must not contain credentials or private commercial/customer records.

## Documentation index
- [01 BUSINESS](docs/01-BUSINESS.md)
- [02 PRODUCT](docs/02-PRODUCT.md)
- [03 ARCHITECTURE](docs/03-ARCHITECTURE.md)
- [04 MONETIZATION](docs/04-MONETIZATION.md)
- [05 DISTRIBUTION](docs/05-DISTRIBUTION.md)
- [06 SECURITY](docs/06-SECURITY.md)
- [07 ROADMAP](docs/07-ROADMAP.md)
- [08 DECISIONS](docs/08-DECISIONS.md)
- [09 DATABASE DESIGN](docs/09-DATABASE-DESIGN.md)
- [10 MEDIA STORAGE](docs/10-MEDIA-STORAGE.md)
- [11 REAL WORLD WORKFLOWS](docs/11-REAL-WORLD-WORKFLOWS.md)
- [12 PLATFORMS AND TECHNOLOGY](docs/12-PLATFORMS-AND-TECHNOLOGY.md)
- [13 CROSS PLATFORM PLAYBACK](docs/13-CROSS-PLATFORM-PLAYBACK.md)
- [14 SOFTWARE REQUIREMENTS](docs/14-SOFTWARE-REQUIREMENTS.md)
- [15 PHYSICAL DATABASE SCHEMA](docs/15-PHYSICAL-DATABASE-SCHEMA.md)
- [16 LISTENER APP](docs/16-LISTENER-APP.md)
- [17 CREATOR STUDIO](docs/17-CREATOR-STUDIO.md)
- [18 ADMIN PORTAL](docs/18-ADMIN-PORTAL.md)
- [19 ADVERTISER PORTAL](docs/19-ADVERTISER-PORTAL.md)
- [20 UI UX DESIGN SYSTEM](docs/20-UI-UX-DESIGN-SYSTEM.md)
- [21 API SPECIFICATION](docs/21-API-SPECIFICATION.md)
- [22 ROYALTY ENGINE](docs/22-ROYALTY-ENGINE.md)
- [23 ADVERTISING ENGINE](docs/23-ADVERTISING-ENGINE.md)
- [24 RECOMMENDATION ENGINE](docs/24-RECOMMENDATION-ENGINE.md)
- [25 TESTING ACCEPTANCE](docs/25-TESTING-ACCEPTANCE.md)
- [26 DEPLOYMENT CICD](docs/26-DEPLOYMENT-CICD.md)
- [27 OPERATING COSTS](docs/27-OPERATING-COSTS.md)
- [28 LEGAL COMPLIANCE](docs/28-LEGAL-COMPLIANCE.md)
- [29 IMPLEMENTATION MASTER PLAN](docs/29-IMPLEMENTATION-MASTER-PLAN.md)

- [30 LAUNCH DECISIONS](docs/30-LAUNCH-DECISIONS.md)
- [31 MARKETING STRATEGY](docs/31-MARKETING-STRATEGY.md)
- [32 SALES AND PARTNERSHIPS](docs/32-SALES-AND-PARTNERSHIPS.md)
- [33 PROMOTIONS AND GROWTH](docs/33-PROMOTIONS-AND-GROWTH.md)
- [34 REVENUE AND LAUNCH OPERATIONS](docs/34-REVENUE-AND-LAUNCH-OPERATIONS.md)

- [35 AI Partner Network](docs/35-AI-PARTNER-NETWORK.md)
- [36 AI Partner Integration and Settlement](docs/36-AI-PARTNER-INTEGRATION-AND-SETTLEMENT.md)

- [37 MEDIA PLAYER ENGINE](docs/37-MEDIA-PLAYER-ENGINE.md)
- [38 AUDIO STREAMING PROTOCOLS](docs/38-AUDIO-STREAMING-PROTOCOLS.md)
- [39 AUDIO PROCESSING PIPELINE](docs/39-AUDIO-PROCESSING-PIPELINE.md)
- [40 CDN AND MEDIA DELIVERY](docs/40-CDN-AND-MEDIA-DELIVERY.md)
- [41 STORAGE LIFECYCLE AND BACKUPS](docs/41-STORAGE-LIFECYCLE-AND-BACKUPS.md)
- [42 STREAM VERIFICATION ENGINE](docs/42-STREAM-VERIFICATION-ENGINE.md)
- [43 FRAUD DETECTION ENGINE](docs/43-FRAUD-DETECTION-ENGINE.md)
- [44 AUDIO FINGERPRINTING AND COPYRIGHT](docs/44-AUDIO-FINGERPRINTING-AND-COPYRIGHT.md)
- [45 PAYMENT GATEWAYS AND PAYOUTS](docs/45-PAYMENT-GATEWAYS-AND-PAYOUTS.md)
- [46 NOTIFICATIONS AND MESSAGING](docs/46-NOTIFICATIONS-AND-MESSAGING.md)
- [47 SEARCH ENGINE AND INDEXING](docs/47-SEARCH-ENGINE-AND-INDEXING.md)
- [48 BACKGROUND JOBS AND QUEUES](docs/48-BACKGROUND-JOBS-AND-QUEUES.md)
- [49 ANALYTICS AND DATA PIPELINE](docs/49-ANALYTICS-AND-DATA-PIPELINE.md)
- [50 SCALABILITY AND PERFORMANCE](docs/50-SCALABILITY-AND-PERFORMANCE.md)
- [51 DISASTER RECOVERY AND MONITORING](docs/51-DISASTER-RECOVERY-AND-MONITORING.md)
- [52 LOCALIZATION AND INTERNATIONALIZATION](docs/52-LOCALIZATION-AND-INTERNATIONALIZATION.md)
- [53 MOBILE APP STORE REQUIREMENTS](docs/53-MOBILE-APP-STORE-REQUIREMENTS.md)
- [54 CUSTOMER SUPPORT AND DISPUTES](docs/54-CUSTOMER-SUPPORT-AND-DISPUTES.md)
- [55 SUBSYSTEM DEPENDENCIES AND INTEGRATION](docs/55-SUBSYSTEM-DEPENDENCIES-AND-INTEGRATION.md)
- [56 DEVELOPER STANDARDS AND IMPLEMENTATION RULES](docs/56-DEVELOPER-STANDARDS-AND-IMPLEMENTATION-RULES.md)

## Start here
Read the business definition, decision register, software requirements and implementation master plan. Resolve open decisions before implementation. Database SQL migrations, executable API contracts, design files and passing tests remain implementation deliverables. No placeholder functionality or fabricated metrics, payments or provider statuses.

## Deploy to Vercel

The web app is static. It is built into `dist/` by `npm run build`, which copies `apps/web` and the `packages/player` and `packages/audio-recognition` modules into the same layout the app imports from.

Create the Vercel project from the repository root, not from `apps/web`. Setting Root Directory to `apps/web` breaks the imports.

- Framework preset: Other
- Root Directory: repository root (leave blank)
- Build command: `npm run build` (set in `vercel.json`)
- Output directory: `dist` (set in `vercel.json`)
- Install: the default `npm install` runs; the only dev dependency is `@playwright/test`, used by tests

The app is then served at `/` (redirected to `/apps/web/`). Check the build locally with `npm run build` and `npm test`.
