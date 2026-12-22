import { z } from "zod";

const labels = (max = 20) =>
  z.array(z.string().trim().min(1).max(60)).max(max).default([]);

export const personalizationProfileSchema = z
  .object({
    preferredThemes: labels(),
    preferredDestinationTypes: labels(),
    budget: z
      .object({
        minimumMinor: z.number().int().nonnegative().nullable().default(null),
        maximumMinor: z.number().int().positive().nullable().default(null),
        currency: z
          .string()
          .regex(/^[A-Z]{3}$/)
          .default("INR"),
      })
      .default({ minimumMinor: null, maximumMinor: null, currency: "INR" })
      .refine(
        (value) =>
          value.minimumMinor === null ||
          value.maximumMinor === null ||
          value.minimumMinor <= value.maximumMinor,
        "Budget minimum must not exceed maximum",
      ),
    pace: z.enum(["relaxed", "balanced", "active"]).default("balanced"),
    groupComposition: z
      .enum(["solo", "couple", "family", "friends", "any"])
      .default("any"),
    preferredActivities: labels(),
    dietaryPreferences: labels(12),
    accommodationPreferences: labels(12),
    accessibilityPreferences: labels(12),
    preferredSeasons: labels(8),
    dislikedExperiences: labels(),
    tripDurationDays: z
      .object({
        min: z.number().int().min(1).max(60).nullable(),
        max: z.number().int().min(1).max(60).nullable(),
      })
      .default({ min: null, max: null })
      .refine(
        (value) =>
          value.min === null || value.max === null || value.min <= value.max,
      ),
  })
  .strict();

export type PersonalizationProfile = z.infer<
  typeof personalizationProfileSchema
>;

export const emptyPersonalizationProfile = (): PersonalizationProfile =>
  personalizationProfileSchema.parse({});

export const travelFeedbackSchema = z
  .object({
    category: z.string().trim().min(1).max(60),
    action: z.enum(["rating", "dismissed", "completed_trip"]),
    rating: z.number().int().min(1).max(5).optional(),
    tripId: z.string().trim().min(1).max(100).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.action === "rating" && value.rating === undefined)
      context.addIssue({
        code: "custom",
        path: ["rating"],
        message: "Rating is required",
      });
    if (value.action !== "rating" && value.rating !== undefined)
      context.addIssue({
        code: "custom",
        path: ["rating"],
        message: "Rating is only valid for rated feedback",
      });
    if (value.action === "completed_trip" && !value.tripId)
      context.addIssue({
        code: "custom",
        path: ["tripId"],
        message: "A completed trip must be identified",
      });
  });

export type PersonalizationSignal = {
  category: string;
  polarity: number;
  confidence: number;
  occurredAt: Date;
};

export function feedbackSignalFor(
  action: "rating" | "dismissed" | "completed_trip",
  rating?: number,
) {
  if (action === "rating") {
    if (rating === undefined || rating < 1 || rating > 5)
      throw new Error("INVALID_RATING");
    return {
      source: "EXPLICIT_RATING" as const,
      polarity: rating >= 4 ? 1 : rating <= 2 ? -1 : 0,
      confidence: rating === 3 ? 0.15 : 0.85,
    };
  }
  return action === "dismissed"
    ? {
        source: "RECOMMENDATION_DISMISSED" as const,
        polarity: -1,
        confidence: 0.3,
      }
    : {
        source: "COMPLETED_TRIP_FEEDBACK" as const,
        polarity: 0.15,
        confidence: 0.2,
      };
}

export function passiveTravelSignal(source: "SAVED_TRIP" | "COMMUNITY_SAVED") {
  return {
    source,
    polarity: 1,
    confidence: source === "SAVED_TRIP" ? 0.25 : 0.2,
  } as const;
}

/** Explicit profile beats inferred behavior; passive signals decay and are capped. */
export function inferredTravelSignals(
  signals: PersonalizationSignal[],
  now = Date.now(),
) {
  const scores = new Map<
    string,
    { score: number; confidence: number; latest: Date }
  >();
  for (const signal of signals) {
    const ageDays = Math.max(
      0,
      (now - signal.occurredAt.getTime()) / 86_400_000,
    );
    const recency = Math.pow(0.5, ageDays / 180);
    const weight = Math.max(0, Math.min(1, signal.confidence)) * recency;
    const category = signal.category.toLocaleLowerCase("en");
    const current = scores.get(category) ?? {
      score: 0,
      confidence: 0,
      latest: signal.occurredAt,
    };
    current.score = Math.max(
      -1,
      Math.min(1, current.score + signal.polarity * weight * 0.35),
    );
    current.confidence = Math.max(current.confidence, weight);
    if (signal.occurredAt > current.latest) current.latest = signal.occurredAt;
    scores.set(category, current);
  }
  return [...scores.entries()]
    .map(([category, value]) => ({ category, ...value }))
    .sort(
      (a, b) => b.score - a.score || b.latest.getTime() - a.latest.getTime(),
    );
}

/** Only non-sensitive, explicitly supplied interests enter an embedding. */
export function profileEmbeddingText(profile: PersonalizationProfile) {
  return [
    `Travel themes: ${profile.preferredThemes.join(", ")}`,
    `Destination types: ${profile.preferredDestinationTypes.join(", ")}`,
    `Preferred activities: ${profile.preferredActivities.join(", ")}`,
    `Preferred seasons: ${profile.preferredSeasons.join(", ")}`,
    `Disliked experiences: ${profile.dislikedExperiences.join(", ")}`,
  ]
    .filter((line) => !line.endsWith(": "))
    .join("\n")
    .slice(0, 2_000);
}

export function personalizationPreferenceScore(
  item: { title: string; content: string; categoryIds: string[] },
  preferred: string[],
  disliked: string[],
) {
  const text =
    `${item.title} ${item.content} ${item.categoryIds.join(" ")}`.toLocaleLowerCase(
      "en",
    );
  const unique = (values: string[]) => [
    ...new Set(
      values
        .map((value) => value.toLocaleLowerCase("en").trim())
        .filter(Boolean),
    ),
  ];
  const preferredMatches = unique(preferred).filter((term) =>
    text.includes(term),
  );
  const dislikedMatches = unique(disliked).filter((term) =>
    text.includes(term),
  );
  // A capped tie-break bonus/penalty. It only changes ordering among otherwise
  // eligible evidence and cannot satisfy or bypass a planner hard constraint.
  return Math.max(
    -0.15,
    Math.min(
      0.15,
      preferredMatches.length * 0.05 - dislikedMatches.length * 0.05,
    ),
  );
}

export function profileEmbeddingVersionMatches(
  stored: { contentHash: string; model: string; dimensions: number } | null,
  expected: { contentHash: string; model: string; dimensions: number },
) {
  return Boolean(
    stored &&
    stored.contentHash === expected.contentHash &&
    stored.model === expected.model &&
    stored.dimensions === expected.dimensions,
  );
}
