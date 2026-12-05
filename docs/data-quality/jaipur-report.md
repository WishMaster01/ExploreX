# Jaipur travel data quality report

Generated: 2026-12-05T17:00:10.891Z

Manifest: NOT_READY
RAG readiness: partial
Planner readiness: not_ready
Record validity score: 100/100 (100 * (record count - distinct record IDs with validation issues) / record count; does not measure factual completeness).

## Counts

- Places: 6
- Hotels: 2
- Restaurants: 2
- Experiences: 1
- Events: 2
- Images: 2
- Seasonal record valid: true
- Verified records: 1
- Provider-sourced records: 16
- Estimated records: 0
- Records with source references: 17/17
- Source coverage: 100%
- Duplicate records: 0
- Invalid record IDs: 0; validation issues: 0

## Readiness dimensions

- identity: pass
- coordinates: pass
- attractions: pass
- accommodation: partial
- restaurants: pass
- experiences: pass
- events: pass
- sources: pass
- images: pass
- rag: partial
- planner: not_ready

## Unavailable or incomplete fields

- placeCoordinates: 0/6
- placeAddresses: 0/6
- placeOpeningHours: 0/6
- hotelsCoordinates: 2/2
- hotelsRatings: 2/2
- hotelPriceSourceOrDate: 0/2
- Restaurants without verified menu, price, or coordinates: 2
- Images with checked license and attribution: 2/2
- Travel guide factual claims: 3

## Remaining planner blockers

- Planner-required sourced place address/details and accommodation coordinates, rating, and price evidence are incomplete. No evidence gate was changed.

RTDC tariffs are stored as dated quotes with source and fetched timestamp, not permanent prices. Exact hotel coordinates and ratings are unavailable from the inspected official listings. Exact festival dates remain year-specific and must be refreshed from the official calendar.
