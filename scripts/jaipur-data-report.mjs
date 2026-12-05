import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { validateDestinationBundle } from "../lib/domain/destination-validation.ts";
import { travelSeasonalSchema } from "../lib/domain/travel-data-schemas.ts";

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
const invalidIds = new Set(
  result.issues.map((issue) => issue.id).filter(Boolean),
);
const score = records.length
  ? Math.round(((records.length - invalidIds.size) / records.length) * 100)
  : 0;
const missing = {
  placeCoordinates: places.filter((record) => !record.coordinates).length,
  placeAddresses: places.filter((record) => !record.address).length,
  placeOpeningHours: places.filter(
    (record) => !Object.keys(record.openingHours ?? {}).length,
  ).length,
  hotelsCoordinates: hotels.filter((record) => !record.coordinates).length,
  hotelsRatings: hotels.filter((record) => record.rating == null).length,
  hotelPriceSourceOrDate: hotels.filter(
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
  `- Source coverage: ${Math.round((sourced / Math.max(records.length, 1)) * 100)}%`,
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
  ...Object.entries(missing).map(
    ([key, value]) =>
      `- ${key}: ${value}/${key.startsWith("place") ? places.length : hotels.length}`,
  ),
  `- Restaurants without verified menu, price, or coordinates: ${restaurants.length}`,
  `- Images with checked license and attribution: ${images.filter((image) => image.license.includes("CC BY-SA 4.0") && image.attribution).length}/${images.length}`,
  `- Travel guide factual claims: ${guide.factualClaims.length}`,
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
          "- Planner-required sourced place address/details and accommodation coordinates, rating, and price evidence are incomplete. No evidence gate was changed.",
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
      readiness: manifest.readiness,
      validationIssues: result.issues.length,
    },
    null,
    2,
  ),
);
