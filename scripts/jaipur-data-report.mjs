import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { validateDestinationBundle } from "../lib/domain/destination-validation.ts";
import { travelSeasonalSchema } from "../lib/domain/travel-data-schemas.ts";
import { curatedKnowledgeDocuments } from "../lib/rag/curated-corpus.ts";

const root = path.resolve(import.meta.dirname, "..");
const read = async (file) =>
  JSON.parse(await readFile(path.join(root, file), "utf8"));
const folder = "data/destinations/jaipur-in";
const [
  catalog,
  destination,
  places,
  hotels,
  restaurants,
  experiences,
  events,
  routes,
  images,
  guide,
  taxonomy,
  sources,
  manifest,
  rawSeasonal,
] = await Promise.all([
  read("data/catalogs/destinations.json"),
  read(`${folder}/destination.json`),
  read(`${folder}/places.json`),
  read(`${folder}/hotels.json`),
  read(`${folder}/restaurants.json`),
  read(`${folder}/experiences.json`),
  read(`${folder}/events.json`),
  read(`${folder}/routes.json`),
  read(`${folder}/images.json`),
  read(`${folder}/travel-guide.json`),
  read("data/catalogs/travel-taxonomy.json"),
  read("data/catalogs/source-registry.json"),
  read(`${folder}/manifest.json`),
  read(`${folder}/seasonal.json`),
]);
const result = validateDestinationBundle({
  destinationId: "jaipur-in",
  destination,
  places,
  hotels,
  restaurants,
  experiences,
  events,
  routes,
  images,
  travelGuide: guide,
  taxonomy,
  sources,
  knownDestinationIds: new Set(catalog.destinations.map(({ id }) => id)),
});
const seasonal = travelSeasonalSchema.safeParse(rawSeasonal);
const records = [
  destination,
  ...places,
  ...hotels,
  ...restaurants,
  ...experiences,
  ...events,
  ...images,
  guide,
];
const statusCount = (status) =>
  records.filter(
    (record) => (record.verificationStatus ?? record.status) === status,
  ).length;
const sourced = records.filter((record) => record.sourceRefs?.length).length;
const jaipurRagDocuments = curatedKnowledgeDocuments.filter(
  (document) => document.destinationId === "jaipur-in",
);
const ragFactCoverage = Object.fromEntries(
  [
    "destination_identity",
    "place_name",
    "place_coordinates",
    "place_address",
    "place_details",
    "place_opening_hours",
    "accommodation",
    "accommodation_price",
    "accommodation_coordinates",
    "accommodation_rating",
    "restaurant",
    "restaurant_price",
    "restaurant_coordinates",
    "restaurant_cuisine",
    "restaurant_meal_type",
  ].map((factType) => [
    factType,
    new Set(
      jaipurRagDocuments
        .filter((document) => document.factTypes.includes(factType))
        .map((document) => document.title),
    ).size,
  ]),
);
const invalidIds = new Set(
  result.issues.map((issue) => issue.id).filter(Boolean),
);
const missingLabels = {
  placesMissingCoordinates: "Places missing coordinates",
  placesMissingAddresses: "Places missing addresses",
  placesMissingOpeningHours: "Places missing opening hours",
  hotelsMissingCoordinates: "Hotels missing coordinates",
  hotelsMissingRatings: "Hotels missing ratings",
  hotelsMissingPriceSourceOrDate: "Hotels missing price source or fetch date",
};
const score = records.length
  ? Math.round(((records.length - invalidIds.size) / records.length) * 100)
  : 0;
const missing = {
  placesMissingCoordinates: places.filter((record) => !record.coordinates)
    .length,
  placesMissingAddresses: places.filter((record) => !record.address).length,
  placesMissingOpeningHours: places.filter(
    (record) => !Object.keys(record.openingHours ?? {}).length,
  ).length,
  hotelsMissingCoordinates: hotels.filter((record) => !record.coordinates)
    .length,
  hotelsMissingRatings: hotels.filter((record) => record.rating == null).length,
  hotelsMissingPriceSourceOrDate: hotels.filter(
    (record) => !record.priceSource || !record.priceFetchedAt,
  ).length,
};
const lines = [
  "# Jaipur travel data quality report",
  "",
  `Generated: ${new Date().toISOString()}`,
  "",
  `Manifest: ${manifest.readiness.planner === "planner_ready" ? "PLANNER_READY" : "NOT_READY"}`,
  `RAG readiness: ${manifest.readiness.rag}`,
  `Planner readiness: ${manifest.readiness.planner}`,
  `Record validity score: ${score}/100 (100 * (record count - distinct record IDs with validation issues) / record count; does not measure factual completeness).`,
  "",
  "## Counts",
  "",
  `- Places: ${places.length}`,
  `- Hotels: ${hotels.length}`,
  `- Restaurants: ${restaurants.length}`,
  `- Experiences: ${experiences.length}`,
  `- Events: ${events.length}`,
  `- Images: ${images.length}`,
  `- Seasonal record valid: ${seasonal.success}`,
  `- Verified records: ${statusCount("VERIFIED")}`,
  `- Provider-sourced records: ${statusCount("PROVIDER_SOURCED")}`,
  `- Estimated records: ${statusCount("ESTIMATED")}`,
  `- Records with source references: ${sourced}/${records.length}`,
  `- Record-level source reference coverage: ${Math.round((sourced / Math.max(records.length, 1)) * 100)}% (does not establish field-level provenance)`,
  `- Duplicate records: ${result.duplicates.length}`,
  `- Invalid record IDs: ${invalidIds.size}; validation issues: ${result.issues.length}`,
  "",
  "## Readiness dimensions",
  "",
  ...Object.entries(manifest.readiness).map(
    ([key, value]) => `- ${key}: ${value}`,
  ),
  "",
  "## Unavailable or incomplete fields",
  "",
  "These counts describe fields present in the canonical records. Record-level source references do not certify every field; the RAG coverage section below counts only facts currently admitted by its source policy.",
  "",
  ...Object.entries(missing).map(
    ([key, value]) =>
      `- ${missingLabels[key] ?? key}: ${value}/${key.startsWith("place") ? places.length : hotels.length}`,
  ),
  `- Restaurants missing coordinates: ${restaurants.filter((record) => !record.coordinates).length}/${restaurants.length}`,
  `- Restaurants missing a price range: ${restaurants.filter((record) => !record.priceRange || record.priceRange.status === "unavailable").length}/${restaurants.length}`,
  `- Restaurants missing cuisine tags: ${restaurants.filter((record) => !record.cuisineTags.length).length}/${restaurants.length}`,
  `- Restaurants missing meal types: ${restaurants.filter((record) => !record.mealTypes?.length).length}/${restaurants.length}`,
  `- Images with checked license and attribution: ${images.filter((image) => image.license.includes("CC BY-SA 4.0") && image.attribution).length}/${images.length}`,
  `- Travel guide factual claims: ${guide.factualClaims.length}`,
  `- Jaipur RAG documents (dry-run source corpus): ${jaipurRagDocuments.length}`,
  ...Object.entries(ragFactCoverage).map(
    ([factType, count]) => `- RAG entities for ${factType}: ${count}`,
  ),
  "",
  "## Remaining planner blockers",
  "",
  ...(result.readiness.planner === "planner_ready"
    ? ["- None reported by the destination validator."]
    : result.issues.length
      ? result.issues.map(
          (issue) =>
            `- ${issue.id ?? issue.file}: ${issue.path} ${issue.message}`,
        )
      : [
          `- Checked-in RAG coverage: coordinates ${ragFactCoverage.place_coordinates}/${places.length}, addresses ${ragFactCoverage.place_address}/${places.length}, opening hours ${ragFactCoverage.place_opening_hours}/${places.length}. The evidence gate requires at least three sourced entities for each of these place fact categories.`,
          `- No hotel or restaurant entities are currently indexable into the RAG corpus (hotel facts: ${ragFactCoverage.accommodation}; restaurant facts: ${ragFactCoverage.restaurant}). Hotels also lack coordinates and ratings in the canonical pack (${missing.hotelsMissingCoordinates} and ${missing.hotelsMissingRatings} of ${hotels.length}); their dated price records are present (${missing.hotelsMissingPriceSourceOrDate} missing source/date).`,
          "- Some contributing RTDC sources remain terms_unclear and are excluded by the RAG source policy. Do not ingest those records as trusted evidence until source use is reviewed.",
          "- The planner evidence gate remains unchanged.",
        ]),
  "",
  "RTDC tariffs are stored as dated quotes with source and fetched timestamp, not permanent prices. Exact hotel coordinates and ratings are unavailable from the inspected official listings. Exact festival dates remain year-specific and must be refreshed from the official calendar.",
  "",
];
await mkdir(path.join(root, "docs/data-quality"), { recursive: true });
await writeFile(
  path.join(root, "docs/data-quality/jaipur-report.md"),
  lines.join("\n"),
);
console.log(
  JSON.stringify(
    {
      file: "docs/data-quality/jaipur-report.md",
      counts: {
        places: places.length,
        hotels: hotels.length,
        restaurants: restaurants.length,
        experiences: experiences.length,
        events: events.length,
      },
      ragDocumentCount: jaipurRagDocuments.length,
      ragFactCoverage,
      readiness: manifest.readiness,
      validationIssues: result.issues.length,
    },
    null,
    2,
  ),
);
