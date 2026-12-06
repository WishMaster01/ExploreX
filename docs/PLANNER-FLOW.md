# Planner and evidence flow

This note describes the existing request path and the evidence checks in the LangGraph planner.

1. `ChatBox` gathers the conversation and posts it to `/api/aimodel`. The final action sets `isFinal` and schema version `1.0`; intermediate chat turns use the conversational response path.
2. `/api/aimodel` requires an authenticated Clerk user, validates and bounds the chat history, applies the final-planning rate limit, then calls `runAgentTripPlanner`.
3. `runAgentTripPlanner` resolves the local user, creates an `AgentRun`, establishes its timeout and dependencies, and invokes the compiled LangGraph.
4. `requestValidation` checks the version and message presence. `preferenceExtraction` asks the configured model for schema-validated preferences, passing user messages as untrusted content.
5. `evidenceRetrieval` resolves the requested destination against the canonical destination catalog. It runs four bounded hybrid searches (user intent, accommodation, restaurants, and attractions). Each search is constrained in SQL by the canonical `destinationId`; results are deduplicated and filtered again before entering planner state.
6. Each search can combine pgvector semantic ranking with PostgreSQL full-text candidate search and BM25 reranking, then RRF. Retrieval only exposes current, active, source-approved records. Evidence trust is retained and higher trust ranks first. AI-generated, estimated, and user-provided facts do not satisfy the trusted evidence gate.
7. `assessPlannerEvidence` checks for destination identity, enough places, usable place facts, accommodation facts, and restaurant facts. Missing types are returned as `missingFactTypes`, with readable details in `missingEvidence`. A failed assessment routes directly to `finalResponse`; candidate generation does not run.
8. `candidateGeneration` runs only after the gate. The model is instructed to choose and order evidence-backed entities. In `initialPlan`, factual descriptions, addresses, coordinates, and prices are overwritten from matching evidence when available; source IDs, trust status, provider, and retrieval time are attached as metadata.
9. The existing deterministic `optimizeTripPlan` performs route and budget optimization. `constraintValidation` checks itinerary entity membership, evidence-backed coordinates and costs, provenance, requested day count, and implausible geographic jumps. Failures route to a bounded final response; invalid structured candidate output can be repaired once.
10. `explanation` combines deterministic optimizer reasons and warnings. `finalResponse` validates the versioned response, records graph path and model metrics, then updates `AgentRun`. The API response is consumed by `ChatBox`; a ready response renders the itinerary, and an insufficient-evidence response shows the specific missing evidence.

## Current Jaipur limit

The checked-in Jaipur corpus does not meet the stricter gate. It has no indexable hotel or restaurant evidence documents, no permitted hotel coordinate/rating evidence, and no place opening-hours fact documents. Therefore the critical three-day request should abstain with missing fact types. A ready itinerary cannot be claimed until those fields have allowable, source-backed records and the RAG migration/corpus are applied to the active database.
