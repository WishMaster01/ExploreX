# Data sources, freshness, and coverage

Audit snapshot: 2026-11-25. This file describes checked-in data and provider wiring in this repository. A configured adapter or mocked provider test is not evidence that a live account, contract, quota, or endpoint works.

## Curated destination data

`data/catalogs/destinations.json` contains **41 destination IDs**, including **15 India destinations** and 26 destinations elsewhere. These IDs primarily support search/planning options; they do not mean the destination has reviewed content. The validator reports **41 destination records as `NEEDS_REVIEW`**. There are **four source-backed Jaipur place-name records** (Amber Palace, City Palace, Jantar Mantar, Hawa Mahal) and one Jaipur destination identity record. No checked-in restaurant, hotel, experience, event, or route inventory is available. The remaining **40 destination guides are explicitly `UNAVAILABLE`**. Do not turn catalog counts into tourism popularity, visitor statistics, or review claims.

`npm run travel-data:validate` and `npm run travel-data:report` passed on this snapshot: 41 destinations; one Jaipur set with four places; no duplicate IDs or schema/reference issues. Their output also records 5 `VERIFIED`, 41 `NEEDS_REVIEW`, and 40 `UNAVAILABLE` status assignments across record types. That is a structural validation result, not independent source verification. The four Jaipur records provide names only, not precise attraction coordinates, hours, access, current prices, or quality ratings. The city-center coordinate source has unclear reuse terms and is excluded from the RAG corpus.

`npm run data:validate` passed in dry-run mode: 6 accepted records (one destination, four places, one guide), zero rejected records, zero duplicates, and zero warnings. It made no database changes.

The legacy Saved Cities page returns saved destination names only and marks old guide details unverified. Production creation of new city bookmarks is paused until reviewed guide records are available; the page no longer fills with static sample recommendations.

## Source registry and reuse notes

The registry is `data/catalogs/source-registry.json` (15 entries at this audit). Five entries are used as curated-source records, two are integrations marked ephemeral, and eight are candidates marked unused. Frankfurter is recorded as a candidate because its adapter has no user-facing consumer. The individual record is the source of truth for `currentUse`, attribution, storage, license status, and the last recorded review date. The registry dates shown are **not** a freshness check performed during this audit.

| Source/capability | Repository use | Content/storage boundary | Freshness and beta check |
|---|---|---|---|
| Rajasthan Tourism Jaipur, Amber Palace, Hawa Mahal pages | Source of the four Jaipur names and destination identity | Names and factual identity only; visible destination pages link attribution. The registry says acknowledgement is required and third-party assets are excluded. | Source URLs were not fetched on this audit date. Recheck the specific reuse policy and attribution before expanding content. |
| Jaipur Municipal Corporation Heritage Cell city profile | Source registry records a city-center coordinate | Reuse terms are unclear. Do not add more JMC-derived content until permission/terms are established. Coordinate is not included in the public RAG evidence. | Requires owner review; not independently reverified. |
| Google Places API (New) | Optional legacy itinerary candidate checks; exact-name results only | Narrow field mask requests place ID and display name. Responses are not persisted; allowed place IDs may be retained under applicable Google terms. Do not treat a name match as confirmation of hours, price, coordinates, rating, photos, availability, or quality. | Adapter tests use mocked responses only. Account billing, enabled APIs, quota, attribution in all consuming views, and live behavior remain unverified. |
| Google Geocoding and Routes | Adapters exist in `lib/travel-data/adapters/google-maps.ts` but no reviewed user-facing flow currently calls these ports | Fixed Google endpoints; response data is not stored. Routes return distance/duration only. | Not a verified active product integration; keep disabled until a consuming flow and account terms are reviewed. |
| Open-Meteo | Weather route uses the adapter | Free public endpoint is used only outside production; production adapter returns unavailable without a customer key. Weather requires attribution; paid/customer subscription eligibility and use terms must be confirmed for commercial production. | Mocked adapter tests only; no live customer endpoint/attribution verification. |
| Frankfurter | Registered as candidate-only. Currency adapter is implemented and composed, but no user-facing route currently consumes its port | Dated reference rates only; not a cash/card/transaction quote. Upstream data provider terms also apply. | No live call or source-specific rate verification in this audit. Treat as not yet an active product feature. |
| OpenStreetMap / Geofabrik, Amadeus, Incredible India, Ministry of Tourism data, data.gov.in | Candidate-only; no imported content | Registry records restrictions or dataset-specific terms; availability does not establish reuse permission. | Keep unenabled until source-specific terms, attribution, retention, and commercial rights are reviewed. |

Official provider references recorded by the adapter documentation: [Google Places policies](https://developers.google.com/maps/documentation/places/web-service/policies), [Google Routes policies](https://developers.google.com/maps/documentation/routes/policies), [Open-Meteo terms](https://open-meteo.com/en/terms), [Open-Meteo license/attribution](https://open-meteo.com/en/license), and [Frankfurter license](https://frankfurter.dev/license/). These public pages do not verify account-specific contracts or legal eligibility.

## Live integrations: verified vs pending

| Integration | Code status | Live verification status |
|---|---|---|
| Clerk authentication | Integrated for page/API auth and user linking | **Pending.** The production validator reports required Clerk variables absent in this workspace. No authenticated browser journey ran because disposable E2E credentials/auth state are not configured. |
| PostgreSQL/Prisma | Integrated; ten committed migrations; application build and Prisma schema validation pass | **Pending for this audit.** DB integration tests refused to run without `TEST_DATABASE_URL`. A prior read-only preflight may be recorded in older notes, but this is not a current staged migration or restore verification. |
| OpenRouter / Gemini | AI and planner clients have provider adapters, schemas, limits and mock tests | **Pending.** No live prompt/model request was made; API key/account behavior, retention settings, quotas, and AI spend alerts are not verified. |
| Arcjet | Production rate-limit boundary is implemented; absent production key fails closed | **Pending.** No live Arcjet decision/quota/alert was exercised. |
| Google Places | Adapter and legacy verifier are integrated; tests mock HTTP | **Pending.** No live Places request. |
| Open-Meteo | Weather endpoint wired to adapter; production requires configured customer endpoint/key | **Pending.** No live weather request. |
| Frankfurter, Google Geocoding/Routes | Adapter implementations exist | **Not currently verified as user-facing integrations.** No live request, and these ports have no known production UI consumer. |
| Accommodation, transport, events | Explicit unavailable providers | **Not implemented.** No inventory or availability is claimed. |

## RAG corpus and evidence semantics

The checked-in corpus has **five documents**: one Jaipur destination identity and four place names. `npm run rag:validate` passed in dry-run mode with five source documents, zero errors/quarantine records, and no embeddings written. The offline set has eight queries; keyword Recall@5 and MRR are each 1.00 on five queries with known relevant names, and three unsupported queries are expected to abstain. These figures describe this small lexical Jaipur test only; semantic/vector retrieval quality is not measured by that command.

RAG evidence includes source identity, URL, attribution, license/storage policy, verification state, document version, and time of retrieval. The planner's evidence gate currently rejects incomplete destination evidence and must remain closed rather than generating missing facts. Community submissions are not verified RAG evidence. No source freshness crawler or scheduled review job is configured; the registry's `lastCheckedAt` and dataset `lastVerifiedAt` fields are editorial records, not proof of current facts.

## Safe update procedure

1. Review the source's current terms and account product terms for the specific facts, storage, display, attribution, and commercial use planned.
2. Update the source registry and source references. Keep unknown or candidate terms blocked; do not scrape content merely because it is publicly reachable.
3. Add minimal facts with evidence and freshness metadata. Do not infer opening hours, prices, coordinates, ratings, popularity, or visitor counts from a name.
4. Run `npm run travel-data:validate`, `npm run travel-data:report`, `npm run rag:validate`, and `npm run rag:evaluate` before any import.
5. If writes are approved, use a disposable/staging database first; the `--apply` commands write to the configured database. Never import production user trips or profiles as demonstration fixtures.
6. Update this file, `TRAVEL_DATA_COVERAGE.md`, provider docs, public attribution, and the launch checklist with verified results.
