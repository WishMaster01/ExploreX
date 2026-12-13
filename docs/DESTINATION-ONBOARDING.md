# Destination onboarding workflow

Every destination uses the same canonical pack under `data/destinations/<destinationId>/` and the shared schemas in `lib/domain/travel-data-schemas.ts`.

1. Register the destination identity in `data/catalogs/destinations.json` and create its manifest.
2. Collect source-backed records in the canonical destination files. Store unknown optional information as `UNAVAILABLE`; do not infer it.
3. Normalize records to the canonical destination, place, hotel, restaurant, experience, event, guide, seasonal, image, and source-reference schemas.
4. Run `npm run destination:validate -- <destinationId>` and resolve structural issues.
5. Resolve duplicate stable IDs and normalized names; keep source and field provenance attached.
6. Confirm every cited source exists in the registry and its current-use policy permits storage and indexing.
7. Run `npm run destination:ingest -- <destinationId>` for a dry run. It generates only trusted, indexable RAG documents for that destination.
8. Apply ingestion explicitly with `npm run destination:ingest -- <destinationId> --apply` after database migrations, credentials, and source policy are ready. Destination-scoped cleanup cannot remove another destination's rows.
9. Inspect `npm run destination:validate -- <destinationId>` for RAG and planner readiness. A structurally valid pack can remain `PARTIAL` or `NOT_READY`.
10. Run the generic destination readiness tests and a deterministic golden itinerary with source-backed fixtures. A destination is not enabled for successful planning unless its existing evidence gate passes.

Compare the reference packs with `npm run destination:compare`. This report uses the same validation and readiness code for each destination. Adding a destination must not add city-specific planner, optimizer, RAG, evidence, routing, weather, map, or itinerary-schema branches.

The current Varanasi pack is a contract-shaped placeholder with explicitly unavailable categories and an unverified legacy identity/coordinate. It is not a verified destination guide and must not be described as planner-ready.
