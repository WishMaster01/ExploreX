import type { KnowledgeEvidence } from "@/lib/rag/retrieve";

export type PlannerDiscoveryRow = {
  id: string;
  title: string;
  description: string;
  destinationId: string;
  category: string;
  latitude: number | null;
  longitude: number | null;
  locationLabel: string | null;
  estimatedCostMinor: number | null;
  currencyCode: string | null;
  durationMinutes: number | null;
  sourceUrl: string | null;
  accessRestrictions: string | null;
  sensitiveLocation: boolean;
  sourceCorroborated: boolean;
  moderationStatus: string;
  moderatedAt: Date | null;
  recommendationCount: number;
  visitReportedCount: number;
};

export function isPlannerEligibleDiscovery(row: PlannerDiscoveryRow) {
  return (
    row.moderationStatus === "APPROVED" &&
    Boolean(row.moderatedAt) &&
    row.sourceCorroborated &&
    !row.sensitiveLocation &&
    row.destinationId.length > 0 &&
    row.latitude !== null &&
    row.longitude !== null &&
    row.latitude >= -90 &&
    row.latitude <= 90 &&
    row.longitude >= -180 &&
    row.longitude <= 180 &&
    Boolean(row.locationLabel?.trim()) &&
    Boolean(row.sourceUrl && /^https:\/\//i.test(row.sourceUrl))
  );
}

export function toPlannerDiscoveryEvidence(
  row: PlannerDiscoveryRow,
  retrievedAt = new Date().toISOString(),
): KnowledgeEvidence | null {
  if (!isPlannerEligibleDiscovery(row)) return null;
  const sourceUrl = row.sourceUrl!;
  const content = [
    `Community discovery: ${row.title}`,
    `Description: ${row.description}`,
    `Location: ${row.locationLabel}`,
    row.durationMinutes
      ? `Reported visit duration: ${row.durationMinutes} minutes`
      : "",
    row.estimatedCostMinor !== null && row.currencyCode
      ? `Community estimated cost: ${row.estimatedCostMinor} minor units ${row.currencyCode}`
      : "",
    row.accessRestrictions ? `Access notes: ${row.accessRestrictions}` : "",
  ]
    .filter(Boolean)
    .join(". ");
  return {
    id: `community:${row.id}`,
    documentId: `community:${row.id}`,
    chunkId: `community:${row.id}`,
    sourceDocumentId: `community:${row.id}`,
    contentHash: `community:${row.id}`,
    version: 1,
    title: row.title,
    content,
    destinationId: row.destinationId,
    categoryIds: [row.category],
    factTypes: [
      "place_name",
      "place_details",
      "place_coordinates",
      "community_discovery",
    ],
    verificationStatus: "COMMUNITY_VERIFIED",
    sourceUrl,
    attribution:
      "ExploreX Uncovered community discovery; source corroborated and moderator reviewed.",
    license: "Community submission; source link retained.",
    storagePolicy:
      "Candidate signal only; user supplied details are not authoritative operating facts.",
    lastVerifiedAt: row.moderatedAt!.toISOString().slice(0, 10),
    sourceId: `community:${row.id}`,
    sourceName: "ExploreX Uncovered",
    score: Math.max(
      0,
      Math.min(
        1,
        row.recommendationCount * 0.1 + row.visitReportedCount * 0.05,
      ),
    ),
    retrievalMethods: ["moderated-community"],
    retrievedAt,
    latitude: row.latitude!,
    longitude: row.longitude!,
  };
}

export function rankCommunityEvidence(
  items: KnowledgeEvidence[],
  interests: string[],
) {
  const normalized = interests.map((interest) =>
    interest.toLocaleLowerCase("en"),
  );
  return [...items].sort((a, b) => {
    const aMatch = normalized.some((interest) =>
      `${a.title} ${a.content} ${a.categoryIds.join(" ")}`
        .toLocaleLowerCase("en")
        .includes(interest),
    );
    const bMatch = normalized.some((interest) =>
      `${b.title} ${b.content} ${b.categoryIds.join(" ")}`
        .toLocaleLowerCase("en")
        .includes(interest),
    );
    return (
      Number(bMatch) - Number(aMatch) ||
      b.score - a.score ||
      a.title.localeCompare(b.title)
    );
  });
}
