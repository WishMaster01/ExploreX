# Phase 11: Personalization

ExploreX stores editable travel preferences in `personalization_profiles`, keyed one-to-one to the existing Clerk-linked user row. It does not create a second identity or trip-history store. Saved trips and trip plans remain the history source; the existing community feedback and saved discovery records remain intact.

## Preference and feedback contract

The profile includes themes, destination types, budget range/currency, pace, group composition, activity, dietary, accommodation, accessibility, season, dislikes and trip-duration ranges. Only values entered by the user are stored as explicit preferences. The feedback endpoint accepts explicit 1–5 category ratings, a dismissed recommendation, or a user-confirmed completed trip tied to an owned trip. Saving a trip or an approved community discovery adds a weak positive signal; unsaving removes the corresponding saved signal when no matching saved discovery remains. Signal confidence is source-specific; ratings weigh most, dismissals, saves and completion are low-confidence. Signal scores decay with a 180-day half-life, are capped, and only a small number of strong recent categories may prefill future interests. One dismissal cannot establish a preference. The service retains at most 500 recent signals per account and removes signals older than two years; users can remove a category or clear all personalization data.

Planner requests retain the precedence: current trip request > explicit saved profile > qualifying recent inferred signals. Saved values only fill omitted interest/style/food/walking preferences; they never replace current trip budget, dates, destination, group size, evidence checks, opening-hour constraints or optimizer hard limits. A capped `[-0.15, 0.15]` preference tie-break orders evidence within the same trust tier. Positive explanations are concise and do not reveal private behavioral history.

## Embeddings and privacy

The existing OpenRouter embedding abstraction and `RAG_EMBEDDING_MODEL` are used. The current pgvector contract is **1536 dimensions**, matching `text-embedding-3-small`; no new vector database is added. One embedding row per account records provider, model, dimension, SHA-256 content hash, generation time, source entity and `USER_PRIVATE` scope. User IDs are the unique row key and database FK isolation boundary. No vector search across user profiles is exposed or used by planner retrieval.

Only explicitly supplied themes, destination types, activities, seasons and disliked experiences enter the embedding text. Budget, currency, group composition, diet, accessibility, credentials, contact details and conversation text are excluded. Editing a profile deletes a stale embedding before refreshing it; a provider/model/content mismatch triggers regeneration. Removing all embeddable interests deletes the vector. Account deletion cascades profile, signals and embedding rows; account export includes profile and signal metadata, never vectors.

Apply `prisma/migrations/20261219000000_phase11_personalization/migration.sql` through the normal migration deploy. Existing accounts receive no inferred defaults. To check current vector versions, run `npm run personalization:reembed` (dry-run); to regenerate, run `npm run personalization:reembed -- --apply` with database and embedding credentials. Embeddings can be deleted and regenerated from the explicit profile.

## Ranking

Hard filters and trust-tier rank remain authoritative. Within a trust tier, the deterministic preference tie-break is `0.05 × matched unique preferred terms − 0.05 × matched unique disliked terms`, clamped to `[-0.15, 0.15]`; existing retrieval score breaks remaining ties. This changes order only and cannot create a candidate or make evidence valid.

`OPENROUTER_API_KEY`, `RAG_EMBEDDING_MODEL` and the existing 1536 dimension setting are reused. When the provider is unavailable, profile saves still succeed and the embedding remains pending; it is never represented as current. There are no campaign or Travel Pulse jobs in this phase.
