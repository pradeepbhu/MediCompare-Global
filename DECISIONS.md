# Architecture decisions

1. Use pinned TypeScript workspaces and a modular Nest API. Next apps share a contract and can evolve independently. A single PostgreSQL transaction covers state, audit and event writes.
2. Use a real embedded PostgreSQL cluster on loopback for hosts without Docker. Its generated credentials are private local files. Preserve the database across runs. Docker Compose is an alternate development path.
3. Keep the shared demo limited to the patient fixture. Staff authenticate with a generated password and time-based code. Switching memberships replaces the in-memory token. Both factors remain local to the test host, so a production identity provider and independent enrollment are still required.
4. Market routes are opt-in by origin, destination and service. Provider eligibility further narrows destinations. Same-city requests need no travel, insurance or intermediary. Kenya to India is a seeded example. Bangkok is discovery only.
5. Store nullable indicative prices in minor units. Never infer missing costs, eligibility or clinical quality. Financial commitments require separate immutable provider terms.
6. Use a PostgreSQL polling adapter for local outbox processing before queue integration. No external notifications. Configuration policy and OpenAPI client packages remain independent until their integration gates pass.
7. Dependency audit required updated NestJS and transitive minimums, including a major override for deepmerge-ts. Validate Prisma generation, deployment and tests after dependency updates. Revisit overrides when upstream constraints change.
