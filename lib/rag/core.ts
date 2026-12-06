import { createHash } from "node:crypto";

export const RETRIEVABLE_STATUSES = [
  "VERIFIED",
  "PROVIDER_SOURCED",
  "COMMUNITY_VERIFIED",
  // Retain the old label for historical documents; new community records use
  // the canonical COMMUNITY_VERIFIED status.
  "CURATED",
] as const;
const retrievableStatusSet = new Set<string>(RETRIEVABLE_STATUSES);
const trustRank: Record<string, number> = {
  VERIFIED: 6,
  PROVIDER_SOURCED: 5,
  COMMUNITY_VERIFIED: 4,
  CURATED: 3,
  USER_PROVIDED: 2,
  ESTIMATED: 1,
  AI_GENERATED: 0,
};

export type KnowledgeDocumentInput = {
  sourceId: string;
  sourceDocumentId: string;
  title: string;
  content: string;
  destinationId?: string;
  categoryIds: string[];
  factTypes: string[];
  language: string;
  verificationStatus: string;
  sourceUrl: string;
  attribution: string;
  license: string;
  storagePolicy: string;
  lastVerifiedAt?: string;
  latitude?: number;
  longitude?: number;
};

export function duplicateKnowledgeDocumentKeys(
  documents: readonly Pick<
    KnowledgeDocumentInput,
    "sourceId" | "sourceDocumentId"
  >[],
) {
  const counts = new Map<string, number>();
  for (const document of documents) {
    const key = `${document.sourceId}\u0000${document.sourceDocumentId}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return new Set(
    [...counts].filter(([, count]) => count > 1).map(([key]) => key),
  );
}

export type KnowledgeChunkInput = {
  chunkIndex: number;
  content: string;
  contentHash: string;
};

export type RankedKnowledgeDocument = {
  id: string;
  title: string;
  content: string;
  destinationId: string | null;
  categoryIds: string[];
  factTypes: string[];
  verificationStatus: string;
  sourceUrl: string;
  attribution: string;
  license: string;
  storagePolicy: string;
  lastVerifiedAt: string | null;
  sourceId: string;
  sourceName: string;
  score: number;
  retrievalMethods: string[];
};

export type PlannerEvidenceAssessment = {
  sufficient: boolean;
  reasons: string[];
  missingFactTypes: string[];
  supportedPlaceNames: string[];
};

export function normalizeKnowledgeQuery(value: string) {
  return normalizeKnowledgeText(value)
    .toLocaleLowerCase("en")
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function normalizeKnowledgeText(value: string) {
  return value
    .normalize("NFKC")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function hashKnowledgeContent(value: string) {
  return createHash("sha256")
    .update(normalizeKnowledgeText(value))
    .digest("hex");
}

export function chunkKnowledgeText(
  value: string,
  options: { maxWords?: number; overlapWords?: number } = {},
): KnowledgeChunkInput[] {
  const maxWords = options.maxWords ?? 220;
  const overlapWords = options.overlapWords ?? 32;
  if (
    !Number.isInteger(maxWords) ||
    maxWords < 16 ||
    !Number.isInteger(overlapWords) ||
    overlapWords < 0 ||
    overlapWords >= maxWords
  )
    throw new Error("Invalid knowledge chunk size");
  const words = normalizeKnowledgeText(value).split(" ").filter(Boolean);
  const chunks: KnowledgeChunkInput[] = [];
  for (let start = 0; start < words.length; ) {
    const content = words.slice(start, start + maxWords).join(" ");
    if (!content) break;
    chunks.push({
      chunkIndex: chunks.length,
      content,
      contentHash: hashKnowledgeContent(content),
    });
    if (start + maxWords >= words.length) break;
    start += maxWords - overlapWords;
  }
  return chunks;
}

function terms(value: string): string[] {
  return (
    normalizeKnowledgeText(value)
      .toLocaleLowerCase("en")
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

/** BM25 ranker used for offline evaluation and ranking the bounded FTS candidate set. */
export function rankBm25<
  T extends { id: string; content: string; title?: string },
>(query: string, documents: readonly T[]): Array<T & { score: number }> {
  const queryTerms = [...new Set(terms(query))];
  if (!queryTerms.length || !documents.length) return [];
  const tokenized = documents.map((document) =>
    terms(`${document.title ?? ""} ${document.content}`),
  );
  const averageLength =
    tokenized.reduce((sum, documentTerms) => sum + documentTerms.length, 0) /
    documents.length;
  const k1 = 1.2;
  const b = 0.75;
  const ranked = documents.map((document, index) => {
    const documentTerms = tokenized[index] ?? [];
    let score = 0;
    for (const term of queryTerms) {
      const frequency = documentTerms.filter((item) => item === term).length;
      if (!frequency) continue;
      const documentFrequency = tokenized.filter((items) =>
        items.includes(term),
      ).length;
      const idf = Math.log(
        1 +
          (documents.length - documentFrequency + 0.5) /
            (documentFrequency + 0.5),
      );
      const denominator =
        frequency +
        k1 *
          (1 -
            b +
            b * (averageLength ? documentTerms.length / averageLength : 0));
      score += idf * ((frequency * (k1 + 1)) / denominator);
    }
    return { ...document, score };
  });
  return ranked
    .filter((document) => document.score > 0)
    .sort(
      (left, right) =>
        right.score - left.score || left.id.localeCompare(right.id),
    );
}

export function reciprocalRankFusion<T extends { id: string }>(
  lists: readonly (readonly T[])[],
  rankConstant = 60,
): Array<T & { score: number; retrievalMethods: string[] }> {
  const merged = new Map<
    string,
    { document: T; score: number; retrievalMethods: Set<string> }
  >();
  for (const [listIndex, list] of lists.entries()) {
    const method = listIndex === 0 ? "semantic" : "keyword";
    for (const [rank, document] of list.entries()) {
      const existing = merged.get(document.id) ?? {
        document,
        score: 0,
        retrievalMethods: new Set<string>(),
      };
      existing.score += 1 / (rankConstant + rank + 1);
      existing.retrievalMethods.add(method);
      merged.set(document.id, existing);
    }
  }
  return [...merged.values()]
    .sort(
      (left, right) =>
        ("verificationStatus" in right.document
          ? (trustRank[String(right.document.verificationStatus)] ?? -1)
          : 0) -
          ("verificationStatus" in left.document
            ? (trustRank[String(left.document.verificationStatus)] ?? -1)
            : 0) ||
        right.score - left.score ||
        left.document.id.localeCompare(right.document.id),
    )
    .map(({ document, score, retrievalMethods }) => ({
      ...document,
      score,
      retrievalMethods: [...retrievalMethods],
    }));
}

export function assessPlannerEvidence(
  documents: readonly Pick<
    RankedKnowledgeDocument,
    "title" | "factTypes" | "verificationStatus"
  >[],
): PlannerEvidenceAssessment {
  const accepted = documents.filter((document) =>
    retrievableStatusSet.has(document.verificationStatus),
  );
  const factTypes = new Set(accepted.flatMap((document) => document.factTypes));
  const entities = new Map<string, Set<string>>();
  for (const document of accepted) {
    const key = document.title.trim().toLocaleLowerCase("en");
    const facts = entities.get(key) ?? new Set<string>();
    document.factTypes.forEach((factType) => facts.add(factType));
    entities.set(key, facts);
  }
  const places = [...entities.values()].filter((facts) =>
    facts.has("place_name"),
  );
  const placeNames = accepted
    .filter((document) => document.factTypes.includes("place_name"))
    .map((document) => document.title);
  const requirements: Array<[string, string]> = [
    ["destination_identity", "destination identity"],
    ["place_name", "place names"],
    ["accommodation", "accommodation records"],
    ["restaurant", "restaurant records"],
  ];
  const missingFactTypes = requirements
    .filter(([factType]) => !factTypes.has(factType))
    .map(([factType]) => factType);
  if (placeNames.length < 3 && !missingFactTypes.includes("place_name"))
    missingFactTypes.push("place_name");
  const placeRequirements: Array<[string, string]> = [
    ["place_coordinates", "place coordinates"],
    ["place_address", "place addresses"],
    ["place_details", "place details"],
    ["place_opening_hours", "place opening hours"],
  ];
  for (const [factType, label] of placeRequirements)
    if (places.filter((facts) => facts.has(factType)).length < 3) {
      missingFactTypes.push(factType);
      requirements.push([factType, label]);
    }
  const hotelFacts = [...entities.values()].filter((facts) =>
    facts.has("accommodation"),
  );
  const hotelRequirements: Array<[string, string]> = [
    ["accommodation_price", "accommodation prices"],
    ["accommodation_coordinates", "hotel coordinates"],
    ["accommodation_rating", "hotel ratings"],
    ["accommodation_address", "hotel addresses"],
  ];
  for (const [factType, label] of hotelRequirements)
    if (!hotelFacts.some((facts) => facts.has(factType))) {
      missingFactTypes.push(factType);
      requirements.push([factType, label]);
    }
  const restaurantFacts = [...entities.values()].filter((facts) =>
    facts.has("restaurant"),
  );
  const restaurantRequirements: Array<[string, string]> = [
    ["restaurant_price", "restaurant prices"],
    ["restaurant_coordinates", "restaurant coordinates"],
    ["restaurant_cuisine", "restaurant cuisine details"],
    ["restaurant_meal_type", "restaurant meal types"],
  ];
  for (const [factType, label] of restaurantRequirements)
    if (!restaurantFacts.some((facts) => facts.has(factType))) {
      missingFactTypes.push(factType);
      requirements.push([factType, label]);
    }
  if (
    hotelFacts.length &&
    !hotelFacts.some((facts) =>
      [
        "accommodation_price",
        "accommodation_coordinates",
        "accommodation_rating",
        "accommodation_address",
      ].every((factType) => facts.has(factType)),
    ) &&
    !missingFactTypes.includes("accommodation")
  )
    missingFactTypes.push("accommodation");
  if (
    restaurantFacts.length &&
    !restaurantFacts.some((facts) =>
      [
        "restaurant_price",
        "restaurant_coordinates",
        "restaurant_cuisine",
        "restaurant_meal_type",
      ].every((factType) => facts.has(factType)),
    ) &&
    !missingFactTypes.includes("restaurant")
  )
    missingFactTypes.push("restaurant");
  const reasons = missingFactTypes.map(
    (factType) =>
      `Missing ${requirements.find(([type]) => type === factType)?.[1] ?? factType}.`,
  );
  return {
    sufficient: reasons.length === 0,
    reasons,
    missingFactTypes,
    supportedPlaceNames: placeNames,
  };
}

export function recallAtK(
  rankedIds: readonly string[],
  relevantIds: readonly string[],
  k: number,
) {
  if (!relevantIds.length) return null;
  const retrieved = new Set(rankedIds.slice(0, k));
  return (
    relevantIds.filter((id) => retrieved.has(id)).length / relevantIds.length
  );
}

export function reciprocalRank(
  rankedIds: readonly string[],
  relevantIds: readonly string[],
) {
  const relevant = new Set(relevantIds);
  const rank = rankedIds.findIndex((id) => relevant.has(id));
  return rank < 0 ? 0 : 1 / (rank + 1);
}
