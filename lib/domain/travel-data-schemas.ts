import { z } from "zod";

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const coordinate = z
  .object({
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
  })
  .strict();
const httpsUrl = z
  .string()
  .url()
  .refine((value) => new URL(value).protocol === "https:");
const sourceStatus = z.enum([
  "VERIFIED",
  "PROVIDER_SOURCED",
  "COMMUNITY_VERIFIED",
  "ESTIMATED",
  "USER_PROVIDED",
  "AI_GENERATED",
  "NEEDS_REVIEW",
  "UNAVAILABLE",
]);

export const travelProvenanceSchema = z
  .object({
    status: sourceStatus,
    provider: z.string().trim().min(1).max(200).nullable(),
    providerRecordId: z.string().trim().min(1).max(300).nullable(),
    sourceUrl: httpsUrl.nullable(),
    license: z.string().trim().min(1).max(500).nullable(),
    attribution: z.string().trim().min(1).max(500).nullable(),
    fetchedAt: z.string().datetime({ offset: true }).nullable(),
    lastVerifiedAt: z.string().date().nullable(),
    verificationNotes: z.array(z.string().trim().min(2).max(500)).max(30),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.status === "VERIFIED" &&
      !value.sourceUrl &&
      !value.providerRecordId
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sourceUrl"],
        message:
          "Verified facts require an identifiable source URL or provider record ID",
      });
    }
    if (
      value.status === "PROVIDER_SOURCED" &&
      !value.provider &&
      !value.sourceUrl &&
      !value.providerRecordId
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["provider"],
        message: "Provider-sourced facts require provider or source identity",
      });
  });

export const travelTaxonomySchema = z
  .object({
    version: z.string().trim().min(1).max(40),
    categories: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-z][a-z0-9_]*$/),
            name: z.string().trim().min(2).max(120),
            description: z.string().trim().min(3).max(500),
            subcategories: z.array(
              z
                .object({ id: slug, name: z.string().trim().min(2).max(120) })
                .strict(),
            ),
            tags: z.array(slug),
          })
          .strict(),
      )
      .length(16),
    tags: z.array(
      z
        .object({
          id: z.string().regex(/^[a-z][a-z0-9_]*$/),
          name: z.string().trim().min(2).max(120),
          description: z.string().trim().min(3).max(500),
        })
        .strict(),
    ),
  })
  .strict()
  .superRefine((value, context) => {
    const ids = new Set();
    const required = [
      "spiritual",
      "mountains",
      "beaches",
      "heritage",
      "culture",
      "wildlife",
      "adventure",
      "food",
      "hidden_gems",
      "weekend",
      "water",
      "desert",
      "ecotourism",
      "romantic_family",
      "budget_backpacking",
      "wellness",
    ];
    for (const requiredId of required)
      if (!value.categories.some((category) => category.id === requiredId))
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["categories"],
          message: `Missing required category ${requiredId}`,
        });
    for (const requiredId of ["photography", "village_tourism", "workation"])
      if (!value.tags.some((tag) => tag.id === requiredId))
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["tags"],
          message: `Missing required taxonomy tag ${requiredId}`,
        });
    value.categories.forEach((category, index) => {
      if (ids.has(category.id))
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["categories", index, "id"],
          message: `Duplicate category ${category.id}`,
        });
      ids.add(category.id);
      category.subcategories.forEach((subcategory, subIndex) => {
        if (ids.has(subcategory.id))
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["categories", index, "subcategories", subIndex, "id"],
            message: `Duplicate taxonomy id ${subcategory.id}`,
          });
        ids.add(subcategory.id);
      });
    });
    value.tags.forEach((tag, index) => {
      if (ids.has(tag.id))
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["tags", index, "id"],
          message: `Duplicate taxonomy id ${tag.id}`,
        });
      ids.add(tag.id);
    });
  });

export const travelSourceRegistrySchema = z
  .object({
    version: z.string().trim().min(1).max(40),
    sources: z
      .array(
        z
          .object({
            id: slug,
            name: z.string().trim().min(2).max(200),
            url: httpsUrl,
            owner: z.string().trim().min(2).max(200),
            dataTypes: z.array(z.string().trim().min(2).max(100)).min(1),
            licenseStatus: z.enum([
              "terms_unclear",
              "attribution_required",
              "terms_reference",
              "odbl_share_alike",
              "restricted_storage",
              "cc_by_4_noncommercial_free_tier",
              "account_terms_review_required",
              "terms_review_required",
              "dataset_terms_review_required",
            ]),
            license: z.string().trim().min(5).max(1_000),
            termsUrl: httpsUrl.nullable(),
            attribution: z.string().trim().min(2).max(500),
            storagePolicy: z.string().trim().min(5).max(1_000),
            currentUse: z.enum([
              "used",
              "integrated_ephemeral",
              "candidate_not_used",
            ]),
            lastCheckedAt: z.string().date(),
          })
          .strict(),
      )
      .min(1),
  })
  .strict()
  .superRefine((registry, context) => {
    const seen = new Set();
    registry.sources.forEach((source, index) => {
      if (seen.has(source.id))
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["sources", index, "id"],
          message: `Duplicate source id ${source.id}`,
        });
      seen.add(source.id);
    });
  });

const sourceRefs = z.array(slug).max(50);
const categories = z.array(z.string().regex(/^[a-z][a-z0-9_-]*$/)).max(50);
const recordBase = {
  id: slug,
  destinationId: slug,
  categoryIds: categories,
  sourceRefs,
  verificationStatus: sourceStatus,
  provenance: travelProvenanceSchema,
  lastVerifiedAt: z.string().date().nullable(),
  unavailableFields: z.array(slug).max(100).optional(),
};

export const travelDestinationSchema = z
  .object({
    id: slug,
    label: z.string().trim().min(2).max(200),
    name: z.string().trim().min(2).max(160),
    destinationType: z.enum([
      "city",
      "region",
      "island",
      "country",
      "state",
      "other",
    ]),
    countryCode: z.string().regex(/^[A-Z]{2}$/),
    city: z.string().trim().min(1).max(160).nullable(),
    state: z.string().trim().min(1).max(160).nullable(),
    country: z.string().trim().min(1).max(160),
    parentDestinationId: slug.nullable(),
    aliases: z.array(z.string().trim().min(1).max(160)).max(30),
    coordinates: coordinate.nullable(),
    unavailableFields: z.array(slug).max(100).optional(),
    timeZone: z.string().trim().min(1).max(80).nullable(),
    shortDescription: z.string().trim().max(500).optional(),
    longDescription: z.string().trim().max(4_000).optional(),
    bestTimeToVisit: z.array(z.string().trim().min(2).max(300)).optional(),
    seasons: z.array(z.string().trim().min(2).max(100)).optional(),
    tags: z.array(slug).max(50).optional(),
    popularity: z.number().finite().min(0).max(100).nullable(),
    categoryIds: categories,
    sourceRefs,
    status: sourceStatus,
    lastVerifiedAt: z.string().date().nullable(),
    provenance: travelProvenanceSchema,
  })
  .strict()
  .superRefine((destination, context) => {
    if (destination.status !== destination.provenance.status)
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["status"],
        message: "Destination status must match provenance status",
      });
    if (destination.status === "VERIFIED" && !destination.lastVerifiedAt)
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["lastVerifiedAt"],
        message: "Verified destination requires lastVerifiedAt",
      });
    if (destination.timeZone) {
      try {
        new Intl.DateTimeFormat("en", { timeZone: destination.timeZone });
      } catch {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["timeZone"],
          message: "Expected an IANA timezone",
        });
      }
    }
  });

export const travelDestinationCatalogSchema = z
  .object({
    version: z.string().trim().min(1).max(40),
    destinations: z.array(travelDestinationSchema).min(1),
  })
  .strict()
  .superRefine((catalog, context) => {
    const seen = new Set<string>();
    catalog.destinations.forEach((destination, index) => {
      if (seen.has(destination.id))
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["destinations", index, "id"],
          message: `Duplicate destination ID ${destination.id}`,
        });
      seen.add(destination.id);
    });
  });

export const travelPlaceSchema = z
  .object({
    ...recordBase,
    name: z.string().trim().min(2).max(200),
    slug: slug.optional(),
    aliases: z.array(z.string().trim().min(1).max(160)).max(30).optional(),
    placeType: z.enum([
      "attraction",
      "landmark",
      "park",
      "museum",
      "religious_site",
      "neighborhood",
      "other",
    ]),
    coordinates: coordinate.nullable().optional(),
    address: z.string().trim().min(2).max(500).nullable().optional(),
    description: z.string().trim().max(2_000).optional(),
    locality: z.string().trim().min(1).max(200).optional(),
    openingHours: z
      .record(z.string(), z.string().trim().min(1).max(200))
      .optional(),
    closedDays: z.array(z.string().trim().min(2).max(100)).optional(),
    ticketPrice: z
      .object({
        amount: z.number().finite().nonnegative().nullable(),
        currency: z.string().regex(/^[A-Z]{3}$/),
        status: z.enum(["estimated", "quoted", "unavailable"]),
      })
      .strict()
      .nullable()
      .optional(),
    durationMinutes: z
      .number()
      .int()
      .positive()
      .max(100_000)
      .nullable()
      .optional(),
    bestVisitTime: z.string().trim().max(200).nullable().optional(),
    accessibility: z.array(z.string().trim().min(2).max(200)).optional(),
    familyFriendly: z.boolean().nullable().optional(),
    photographyAllowed: z.boolean().nullable().optional(),
    indoorOutdoor: z.enum(["indoor", "outdoor", "mixed", "unknown"]).optional(),
    seasonalAvailability: z.array(z.string().trim().min(2).max(100)).optional(),
    officialUrl: httpsUrl.nullable().optional(),
  })
  .strict()
  .superRefine((record, context) => {
    checkStatus(record, context);
    validateOpeningHoursConsistency(
      record.openingHours,
      record.closedDays,
      context,
    );
  });

export const travelRestaurantSchema = z
  .object({
    ...recordBase,
    name: z.string().trim().min(2).max(200),
    cuisineTags: z.array(slug).max(30),
    mealTypes: z.array(slug).optional(),
    priceRange: z
      .object({
        minimum: z.number().finite().nonnegative(),
        maximum: z.number().finite().nonnegative(),
        status: z.enum(["estimated", "quoted", "unavailable"]),
      })
      .strict()
      .nullable()
      .optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .nullable()
      .optional(),
    coordinates: coordinate.nullable().optional(),
    address: z.string().trim().min(2).max(500).optional(),
    locality: z.string().trim().min(1).max(200).optional(),
    openingHours: z
      .record(z.string(), z.string().trim().min(1).max(200))
      .optional(),
    signatureItems: z.array(z.string().trim().min(2).max(200)).optional(),
    officialUrl: httpsUrl.nullable().optional(),
    dietaryOptions: z.array(z.string().trim().min(2).max(100)).optional(),
    accessibility: z.array(z.string().trim().min(2).max(150)).optional(),
  })
  .strict()
  .superRefine((record, context) => {
    checkStatus(record, context);
    if (
      (record.dietaryOptions?.length || record.accessibility?.length) &&
      record.sourceRefs.length === 0
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sourceRefs"],
        message: "Dietary and accessibility claims require source references",
      });
    if (
      record.priceRange &&
      record.priceRange.maximum < record.priceRange.minimum
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["priceRange", "maximum"],
        message: "Price range maximum must not be below minimum",
      });
    if (
      record.priceRange &&
      record.priceRange.status !== "unavailable" &&
      !record.currency
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["currency"],
        message: "Available price ranges require a currency",
      });
    validateOpeningHoursConsistency(record.openingHours, undefined, context);
  });

export const travelHotelSchema = z
  .object({
    ...recordBase,
    name: z.string().trim().min(2).max(200),
    priceRange: z
      .object({
        minimum: z.number().finite().nonnegative(),
        maximum: z.number().finite().nonnegative(),
        status: z.enum(["estimated", "quoted", "unavailable"]),
      })
      .strict()
      .nullable()
      .optional(),
    priceSource: z.string().trim().min(2).max(160).nullable().optional(),
    priceFetchedAt: z.string().datetime({ offset: true }).nullable().optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .nullable()
      .optional(),
    rating: z.number().finite().min(0).max(5).nullable().optional(),
    amenities: z.array(z.string().trim().min(2).max(100)).optional(),
    roomTypes: z.array(z.string().trim().min(2).max(100)).optional(),
    familyFriendly: z.boolean().nullable().optional(),
    coupleFriendly: z.boolean().nullable().optional(),
    backpackerFriendly: z.boolean().nullable().optional(),
    locality: z.string().trim().min(1).max(200).optional(),
    officialUrl: httpsUrl.nullable().optional(),
    accommodationType: z.enum([
      "hotel",
      "hostel",
      "guesthouse",
      "homestay",
      "resort",
      "other",
    ]),
    coordinates: coordinate.nullable().optional(),
    address: z.string().trim().min(2).max(500).optional(),
    price: z
      .object({
        amount: z.number().nonnegative(),
        currency: z.string().regex(/^[A-Z]{3}$/),
        asOf: z.string().datetime({ offset: true }),
        status: z.enum(["estimate", "quoted"]),
        sourceRefs: z.array(slug).min(1),
      })
      .strict()
      .nullable()
      .optional(),
    availability: z.enum(["unknown", "available", "unavailable"]).optional(),
    bookingUrl: httpsUrl.nullable().optional(),
  })
  .strict()
  .superRefine((record, context) => {
    checkStatus(record, context);
    if (
      record.priceRange &&
      record.priceRange.status !== "unavailable" &&
      record.priceSource &&
      !record.sourceRefs.includes(record.priceSource)
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["priceSource"],
        message: "Hotel price source must also be cited by the record",
      });
    if (
      record.priceRange &&
      record.priceRange.status !== "unavailable" &&
      (!record.priceSource || !record.priceFetchedAt)
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["priceFetchedAt"],
        message:
          "Current or estimated provider price data requires source and fetchedAt",
      });
    if (
      record.price &&
      record.price.sourceRefs.some(
        (sourceId) => !record.sourceRefs.includes(sourceId),
      )
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["price", "sourceRefs"],
        message: "Price sources must also be cited by the hotel record",
      });
    if (
      record.priceRange &&
      record.priceRange.maximum < record.priceRange.minimum
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["priceRange", "maximum"],
        message: "Price range maximum must not be below minimum",
      });
    if (
      record.priceRange &&
      record.priceRange.status !== "unavailable" &&
      !record.currency
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["currency"],
        message: "Available price ranges require a currency",
      });
    if (
      record.availability &&
      record.availability !== "unknown" &&
      (record.verificationStatus !== "VERIFIED" || !record.sourceRefs.length)
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["availability"],
        message: "Known availability requires a verified source",
      });
    if (record.bookingUrl && !record.sourceRefs.length)
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["bookingUrl"],
        message: "Booking URLs require source references",
      });
  });

export const travelExperienceSchema = z
  .object({
    ...recordBase,
    title: z.string().trim().min(2).max(200),
    name: z.string().trim().min(2).max(200).optional(),
    category: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(2_000).optional(),
    activityType: z.string().trim().min(2).max(120),
    locationRef: slug.nullable().optional(),
    durationMinutes: z
      .number()
      .int()
      .positive()
      .max(100_000)
      .nullable()
      .optional(),
    price: z
      .object({
        amount: z.number().finite().nonnegative(),
        currency: z.string().regex(/^[A-Z]{3}$/),
        status: z.enum(["estimated", "quoted", "unavailable"]),
      })
      .strict()
      .nullable()
      .optional(),
    operatingDays: z.array(z.string().trim().min(2).max(20)).optional(),
    difficulty: z
      .enum(["easy", "moderate", "challenging", "unknown"])
      .optional(),
    ageSuitability: z.string().trim().max(200).optional(),
    bookingUrl: httpsUrl.nullable().optional(),
    seasonality: z.array(z.string().trim().min(2).max(100)).optional(),
    operator: z.string().trim().min(2).max(200).nullable().optional(),
  })
  .strict()
  .superRefine(checkStatus);

export const travelEventSchema = z
  .object({
    ...recordBase,
    title: z.string().trim().min(2).max(200),
    name: z.string().trim().min(2).max(200).optional(),
    eventType: z.string().trim().min(2).max(120).optional(),
    eventCategory: slug.optional(),
    description: z.string().trim().max(2_000).optional(),
    startsAt: z.string().datetime({ offset: true }).nullable(),
    endsAt: z.string().datetime({ offset: true }).nullable(),
    timeZone: z.string().trim().min(1).max(80),
    venueRef: slug.nullable(),
    organizer: z.string().trim().min(2).max(200).nullable(),
    eventStatus: z.enum([
      "confirmed",
      "dates_unconfirmed",
      "announcement_unconfirmed",
      "cancelled",
      "past",
    ]),
    dateClassification: z.enum([
      "fixed_date",
      "lunar_calendar",
      "annual_recurring",
      "variable_date",
      "one_time",
      "unconfirmed_announcement",
    ]),
    recurrence: z.string().trim().max(300).nullable().optional(),
    occurrences: z
      .array(
        z
          .object({
            startsAt: z.string().datetime({ offset: true }),
            endsAt: z.string().datetime({ offset: true }),
            sourceRefs: z.array(slug).min(1),
            verificationStatus: z.enum(["VERIFIED", "PROVIDER_SOURCED"]),
            lastVerifiedAt: z.string().date(),
          })
          .strict(),
      )
      .max(100)
      .default([]),
    expectedSeason: z.string().trim().max(200).nullable().optional(),
    venue: z.string().trim().min(2).max(200).nullable().optional(),
    coordinates: coordinate.optional(),
    officialUrl: httpsUrl.nullable().optional(),
  })
  .strict()
  .superRefine((event, context) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: event.timeZone });
    } catch {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["timeZone"],
        message: "Expected an IANA timezone",
      });
    }
    checkStatus(event, context);
    if (
      event.startsAt &&
      event.endsAt &&
      Date.parse(event.endsAt) < Date.parse(event.startsAt)
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endsAt"],
        message: "Event end precedes start",
      });
    if (
      event.eventStatus === "confirmed" &&
      (!event.startsAt ||
        !event.endsAt ||
        event.verificationStatus !== "VERIFIED")
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["eventStatus"],
        message: "Confirmed events require verified start and end dates",
      });
    for (const [index, occurrence] of event.occurrences.entries()) {
      if (Date.parse(occurrence.endsAt) < Date.parse(occurrence.startsAt))
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["occurrences", index, "endsAt"],
          message: "Occurrence end precedes start",
        });
      if (
        occurrence.sourceRefs.some(
          (source) => !event.sourceRefs.includes(source),
        )
      )
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["occurrences", index, "sourceRefs"],
          message:
            "Occurrence sources must be included in the event source references",
        });
    }
    if (event.eventStatus !== "confirmed" && event.startsAt)
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["startsAt"],
        message: "Unconfirmed event records cannot assert an exact start date",
      });
  });

export const travelGuideSchema = z
  .object({
    id: slug,
    destinationId: slug,
    overview: z.string().max(4_000),
    bestTimeToVisit: z.array(
      z
        .object({
          text: z.string().trim().min(2).max(500),
          sourceRefs,
          freshnessDays: z.number().int().positive().nullable(),
        })
        .strict(),
    ),
    factualClaims: z.array(
      z
        .object({
          text: z.string().trim().min(2).max(1_000),
          sourceRefs: z.array(slug).min(1),
          freshnessDays: z.number().int().positive().nullable(),
        })
        .strict(),
    ),
    editorialAdvice: z.array(z.string().trim().min(2).max(1_000)),
    transportAdvice: z.array(
      z
        .object({
          text: z.string().trim().min(2).max(500),
          sourceRefs,
          freshnessDays: z.number().int().positive().nullable(),
        })
        .strict(),
    ),
    localEtiquette: z.array(
      z
        .object({ text: z.string().trim().min(2).max(500), sourceRefs })
        .strict(),
    ),
    safetyGuidance: z.array(
      z
        .object({
          text: z.string().trim().min(2).max(500),
          sourceRefs,
          freshnessDays: z.number().int().positive().nullable(),
        })
        .strict(),
    ),
    accessibilityNotes: z.array(
      z
        .object({
          text: z.string().trim().min(2).max(500),
          sourceRefs,
          freshnessDays: z.number().int().positive().nullable(),
        })
        .strict(),
    ),
    budgetGuidance: z.array(
      z
        .object({
          text: z.string().trim().min(2).max(500),
          sourceRefs,
          freshnessDays: z.number().int().positive().nullable(),
        })
        .strict(),
    ),
    categoryIds: categories,
    sourceRefs,
    verificationStatus: sourceStatus,
    provenance: travelProvenanceSchema,
    lastVerifiedAt: z.string().date().nullable(),
  })
  .strict()
  .superRefine(checkStatus);

export const travelRouteSchema = z
  .object({
    id: slug,
    originDestinationId: slug,
    destinationDestinationId: slug,
    provider: z.string().trim().min(1).max(160).nullable(),
    travelMode: z.enum([
      "walk",
      "drive",
      "transit",
      "rail",
      "flight",
      "ferry",
      "other",
    ]),
    durationSeconds: z.number().nonnegative().nullable(),
    distanceMeters: z.number().nonnegative().nullable(),
    measurementType: z.enum(["provider", "straight_line_estimate"]),
    retrievedAt: z.string().datetime({ offset: true }).nullable(),
    sourceRefs,
    attribution: z.string().trim().min(2).max(500).nullable(),
    verificationStatus: sourceStatus,
  })
  .strict()
  .superRefine((route, context) => {
    if (
      route.measurementType === "provider" &&
      (!route.provider || !route.retrievedAt || route.sourceRefs.length === 0)
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["provider"],
        message:
          "Provider routes require provider, retrieval time and source reference",
      });
    if (
      route.measurementType === "straight_line_estimate" &&
      (route.travelMode !== "other" || route.durationSeconds !== null)
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["measurementType"],
        message:
          "Straight-line estimates cannot claim a transport mode or travel duration",
      });
  });

export const travelSeasonalSchema = z
  .object({
    destinationId: slug,
    sourceRefs,
    verificationStatus: sourceStatus,
    provenance: travelProvenanceSchema,
    lastVerifiedAt: z.string().date().nullable(),
    seasons: z
      .array(
        z
          .object({
            id: slug,
            months: z.array(z.string().trim().min(3).max(20)).min(1),
            sourceRefs: z.array(slug).min(1),
            weatherContext: z.string().trim().min(2).max(1_000),
            activitySuitability: z.enum([
              "good",
              "mixed",
              "poor",
              "unassessed",
            ]),
            weatherSensitiveActivities: z.array(
              z.string().trim().min(2).max(120),
            ),
            indoorAlternatives: z.array(z.string().trim().min(2).max(120)),
            verificationStatus: sourceStatus,
          })
          .strict(),
      )
      .max(12),
    climatePeriods: z
      .array(
        z
          .object({
            id: slug,
            months: z.array(z.string().trim().min(3).max(20)).min(1),
            condition: z.string().trim().min(2).max(500),
            sourceRefs: z.array(slug).min(1),
            verificationStatus: z.enum(["VERIFIED", "PROVIDER_SOURCED"]),
          })
          .strict(),
      )
      .max(24)
      .default([]),
    travelAdvisories: z
      .array(
        z
          .object({
            id: slug,
            text: z.string().trim().min(2).max(1000),
            effectiveFrom: z.string().date().nullable(),
            effectiveTo: z.string().date().nullable(),
            sourceRefs: z.array(slug).min(1),
            verificationStatus: z.enum(["VERIFIED", "PROVIDER_SOURCED"]),
            lastVerifiedAt: z.string().date(),
          })
          .strict(),
      )
      .max(50)
      .default([]),
    seasonalClosures: z
      .array(
        z
          .object({
            id: slug,
            subject: z.string().trim().min(2).max(200),
            months: z.array(z.string().trim().min(3).max(20)).min(1),
            sourceRefs: z.array(slug).min(1),
            verificationStatus: z.enum(["VERIFIED", "PROVIDER_SOURCED"]),
            lastVerifiedAt: z.string().date(),
          })
          .strict(),
      )
      .max(100)
      .default([]),
    peakTourism: z
      .object({ status: z.literal("unavailable"), sourceRefs: z.array(slug) })
      .strict(),
    shoulderSeason: z
      .object({ status: z.literal("unavailable"), sourceRefs: z.array(slug) })
      .strict(),
  })
  .strict()
  .superRefine((record, context) => {
    checkStatus(record, context);
    if (record.verificationStatus === "UNAVAILABLE" && record.seasons.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["seasons"],
        message: "Unavailable seasonal data cannot contain factual seasons",
      });
    }
    if (
      record.verificationStatus !== "UNAVAILABLE" &&
      record.seasons.length === 0
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["seasons"],
        message: "A sourced seasonal record must contain at least one season",
      });
    }
  });

export const travelDestinationManifestSchema = z
  .object({
    schemaVersion: z.string().trim().min(1).max(40),
    destinationId: slug,
    generatedAt: z.string().datetime({ offset: true }),
    datasets: z.record(
      z.string(),
      z
        .object({
          filePath: z.string().startsWith("data/destinations/"),
          recordCount: z.number().int().nonnegative(),
          sourceCoverage: z.enum(["sourced", "partial", "none"]),
          validationStatus: z.enum(["valid", "invalid", "not_checked"]),
          freshnessDays: z.number().int().nonnegative().nullable(),
        })
        .strict(),
    ),
    recordCounts: z.record(z.string(), z.number().int().nonnegative()),
    sourceRefs,
    coverageStatus: z.enum(["not_started", "partial", "good"]),
    validationStatus: z.enum(["valid", "invalid", "not_checked"]),
    issues: z.array(z.string().trim().min(2).max(1_000)),
    lastSuccessfulImportAt: z.string().datetime({ offset: true }).nullable(),
    readiness: z
      .object({
        identity: z.enum(["pass", "partial", "fail"]),
        coordinates: z.enum(["pass", "partial", "fail"]),
        attractions: z.enum(["pass", "partial", "fail"]),
        accommodation: z.enum(["pass", "partial", "fail"]),
        restaurants: z.enum(["pass", "partial", "fail"]),
        experiences: z.enum(["pass", "partial", "fail"]),
        events: z.enum(["pass", "partial", "fail"]),
        sources: z.enum(["pass", "partial", "fail"]),
        images: z.enum(["pass", "partial", "fail"]),
        rag: z.enum(["pass", "partial", "fail"]),
        planner: z.enum(["planner_ready", "not_ready"]),
      })
      .strict(),
  })
  .strict();

export const travelImageSchema = z
  .object({
    ...recordBase,
    entityType: z.enum([
      "destination",
      "place",
      "hotel",
      "restaurant",
      "experience",
      "event",
    ]),
    entityId: slug,
    url: httpsUrl,
    alt: z.string().trim().min(2).max(300),
    width: z.number().int().positive().max(20_000).optional(),
    height: z.number().int().positive().max(20_000).optional(),
    attribution: z.string().trim().min(2).max(500),
    license: z.string().trim().min(2).max(500),
  })
  .strict()
  .superRefine(checkStatus);

export const travelVerificationStatusSchema = sourceStatus;

const DAY_ALIASES: Record<string, string> = {
  mon: "monday",
  monday: "monday",
  tue: "tuesday",
  tues: "tuesday",
  tuesday: "tuesday",
  wed: "wednesday",
  wednesday: "wednesday",
  thu: "thursday",
  thur: "thursday",
  thurs: "thursday",
  thursday: "thursday",
  fri: "friday",
  friday: "friday",
  sat: "saturday",
  saturday: "saturday",
  sun: "sunday",
  sunday: "sunday",
};

function normalizeDay(day: string): string {
  const key = day.trim().toLocaleLowerCase("en");
  return DAY_ALIASES[key] ?? key;
}

function parseTimeRangeMinutes(value: string): [number, number] | null {
  const match = value
    .trim()
    .match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const openHour = Number(match[1]);
  const openMin = Number(match[2]);
  const closeHour = Number(match[3]);
  const closeMin = Number(match[4]);
  if (
    openHour > 23 ||
    openMin > 59 ||
    closeHour > 24 ||
    closeMin > 59 ||
    (closeHour === 24 && closeMin > 0)
  ) {
    return [-1, -1];
  }
  return [openHour * 60 + openMin, closeHour * 60 + closeMin];
}

function validateOpeningHoursConsistency(
  openingHours: Record<string, string> | undefined,
  closedDays: string[] | undefined,
  context: z.RefinementCtx,
) {
  const closedSet = new Set((closedDays ?? []).map(normalizeDay));
  if (!openingHours) return;
  for (const [dayKey, hours] of Object.entries(openingHours)) {
    const normalizedDay = normalizeDay(dayKey);
    const trimmed = hours.trim().toLocaleLowerCase("en");
    if (closedSet.has(normalizedDay) && trimmed !== "closed") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["openingHours", dayKey],
        message: `Contradictory openingHours and closedDays for ${dayKey}`,
      });
    }
    if (trimmed !== "closed") {
      const range = parseTimeRangeMinutes(hours);
      if (range && (range[0] < 0 || range[0] === range[1])) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["openingHours", dayKey],
          message: `Invalid openingHours time range for ${dayKey}`,
        });
      }
    }
  }
}

function checkStatus(
  value: {
    verificationStatus: string;
    provenance: { status: string; lastVerifiedAt?: string | null };
    lastVerifiedAt: string | null;
  },
  context: z.RefinementCtx,
) {
  if (value.verificationStatus !== value.provenance.status)
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["verificationStatus"],
      message: "Record status must match provenance status",
    });
  if (value.verificationStatus === "VERIFIED" && !value.lastVerifiedAt)
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["lastVerifiedAt"],
      message: "Verified record requires lastVerifiedAt",
    });
  if (
    value.lastVerifiedAt &&
    value.provenance.lastVerifiedAt &&
    value.lastVerifiedAt !== value.provenance.lastVerifiedAt
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["provenance", "lastVerifiedAt"],
      message: "Record lastVerifiedAt must match provenance lastVerifiedAt",
    });
  }
}

export type TravelVerificationStatus = z.infer<
  typeof travelVerificationStatusSchema
>;
export type TravelProvenance = z.infer<typeof travelProvenanceSchema>;
export type TravelDestination = z.infer<typeof travelDestinationSchema>;
export type TravelPlace = z.infer<typeof travelPlaceSchema>;
export type TravelRestaurant = z.infer<typeof travelRestaurantSchema>;
export type TravelHotel = z.infer<typeof travelHotelSchema>;
export type TravelExperience = z.infer<typeof travelExperienceSchema>;
export type TravelEvent = z.infer<typeof travelEventSchema>;
export type TravelGuide = z.infer<typeof travelGuideSchema>;
export type TravelRoute = z.infer<typeof travelRouteSchema>;
export type TravelImage = z.infer<typeof travelImageSchema>;
export type TravelSeasonal = z.infer<typeof travelSeasonalSchema>;
export type TravelSourceRegistry = z.infer<typeof travelSourceRegistrySchema>;
export type TravelTaxonomy = z.infer<typeof travelTaxonomySchema>;
export type TravelDestinationManifest = z.infer<
  typeof travelDestinationManifestSchema
>;
export type DestinationReadiness = TravelDestinationManifest["readiness"];
export type DestinationDatasetDTO = {
  catalog: {
    destination: TravelDestination;
    places: TravelPlace[];
    restaurants: TravelRestaurant[];
    hotels: TravelHotel[];
    experiences: TravelExperience[];
    events: TravelEvent[];
    routes: TravelRoute[];
    images?: TravelImage[];
    travelGuide: TravelGuide;
    seasonal?: TravelSeasonal;
  };
  taxonomy: TravelTaxonomy;
  sources: TravelSourceRegistry;
  manifest: TravelDestinationManifest;
  source: "database" | "checked_in";
};

/** Compatibility projection for the existing flat taxonomy API and persisted Jaipur dataset. */
export function flattenTravelTaxonomy(input: unknown) {
  const taxonomy = travelTaxonomySchema.parse(input);
  const categories = taxonomy.categories.flatMap((category) => [
    {
      id: category.id,
      label: category.name,
      parentId: null,
      description: category.description,
      aliases: category.tags,
    },
    ...category.subcategories.map((subcategory) => ({
      id: subcategory.id,
      label: subcategory.name,
      parentId: category.id,
      description: category.description,
      aliases: [],
    })),
  ]);
  categories.push(
    ...taxonomy.tags.map((tag) => ({
      id: tag.id,
      label: tag.name,
      parentId: null,
      description: tag.description,
      aliases: [],
    })),
  );
  return { version: taxonomy.version, categories };
}
