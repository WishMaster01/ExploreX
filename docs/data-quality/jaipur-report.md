# Jaipur travel data quality report

Generated: 2026-12-11T12:46:06.427Z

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
- Record-level source reference coverage: 100% (does not establish field-level provenance)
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

These counts describe fields present in the canonical records. Record-level source references do not certify every field; the RAG coverage section below counts only facts currently admitted by its source policy.

- Places missing coordinates: 0/6
- Places missing addresses: 0/6
- Places missing opening hours: 0/6
- Hotels missing coordinates: 2/2
- Hotels missing ratings: 2/2
- Hotels missing price source or fetch date: 0/2
- Restaurants missing coordinates: 1/2
- Restaurants missing a price range: 1/2
- Restaurants missing cuisine tags: 0/2
- Restaurants missing meal types: 1/2
- Images with checked license and attribution: 2/2
- Travel guide factual claims: 3
- Jaipur RAG documents (dry-run source corpus): 27
- RAG entities for destination_identity: 1
- RAG entities for place_name: 6
- RAG entities for place_coordinates: 2
- RAG entities for place_address: 1
- RAG entities for place_details: 6
- RAG entities for place_opening_hours: 0
- RAG entities for accommodation: 0
- RAG entities for accommodation_price: 0
- RAG entities for accommodation_coordinates: 0
- RAG entities for accommodation_rating: 0
- RAG entities for restaurant: 0
- RAG entities for restaurant_price: 0
- RAG entities for restaurant_coordinates: 0
- RAG entities for restaurant_cuisine: 0
- RAG entities for restaurant_meal_type: 0

## Remaining planner blockers

- Checked-in RAG coverage: coordinates 2/6, addresses 1/6, opening hours 0/6. The evidence gate requires at least three sourced entities for each of these place fact categories.
- No hotel or restaurant entities are currently indexable into the RAG corpus (hotel facts: 0; restaurant facts: 0). Hotels also lack coordinates and ratings in the canonical pack (2 and 2 of 2); their dated price records are present (0 missing source/date).
- Some contributing RTDC sources remain terms_unclear and are excluded by the RAG source policy. Do not ingest those records as trusted evidence until source use is reviewed.
- The planner evidence gate remains unchanged.

RTDC tariffs are stored as dated quotes with source and fetched timestamp, not permanent prices. Exact hotel coordinates and ratings are unavailable from the inspected official listings. Exact festival dates remain year-specific and must be refreshed from the official calendar.
