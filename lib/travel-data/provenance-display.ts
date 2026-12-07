import type { TravelSourceMetadata } from "./types";

export function trustLabel(metadata?: TravelSourceMetadata | null) {
  switch (
    metadata?.trustLevel ??
    metadata?.verificationStatus ??
    metadata?.source
  ) {
    case "VERIFIED":
      return "Verified source";
    case "PROVIDER_SOURCED":
      return "Provider sourced";
    case "COMMUNITY_VERIFIED":
      return "Community verified";
    case "ESTIMATED":
      return "Estimated";
    case "UNAVAILABLE":
      return "Information unavailable";
    default:
      return "Needs verification";
  }
}

export function priceLabel(
  status?: "VERIFIED" | "ESTIMATED" | "DYNAMIC" | "UNAVAILABLE",
) {
  switch (status) {
    case "VERIFIED":
      return "Verified price";
    case "DYNAMIC":
      return "Dynamic price; check current rates";
    case "ESTIMATED":
      return "Estimated price";
    default:
      return "Price unavailable";
  }
}

export function explanationForActivity(input: {
  interests: string[];
  name: string;
  details: string;
  previousDistanceKm?: number;
}) {
  const haystack = `${input.name} ${input.details}`.toLocaleLowerCase("en");
  const matchingInterest = input.interests.find((interest) =>
    haystack.includes(interest.toLocaleLowerCase("en")),
  );
  const reasons: string[] = [];
  if (matchingInterest)
    reasons.push(`Matches your ${matchingInterest} interest`);
  if (input.previousDistanceKm !== undefined && input.previousDistanceKm <= 5)
    reasons.push("close to the previous stop");
  if (!reasons.length)
    return "Included from the available destination evidence.";
  return `${reasons.join(" and ")}.`;
}

export function hasImageAttribution(
  metadata?: {
    sourceUrl?: string;
    attribution?: string;
    license?: string;
    subjectId?: string;
  } | null,
) {
  return Boolean(
    metadata?.sourceUrl?.startsWith("https://") &&
    metadata.attribution?.trim() &&
    metadata.license?.trim() &&
    metadata.subjectId?.trim(),
  );
}
