import type {
  TripActivity,
  TripDay,
  TripInfo,
  Hotel,
} from "@/lib/domain/types";
import type { Restaurant } from "@/lib/domain/types";
import type { TravelSourceMetadata } from "@/lib/travel-data/types";

export type { TripActivity, TripDay, TripInfo };
export type TripHotel = Hotel;

export type TimelineSegment = {
  period: string;
  title: string;
  image: string;
  imageAttribution?: {
    attribution: string;
    license: string;
    sourceUrl: string;
  };
  detail: string;
  cost: string;
  duration: string;
  address: string;
  coordinates?: { latitude: number; longitude: number };
  routeGeometry?: { latitude: number; longitude: number }[];
  routeStatus?: "PROVIDER_ROUTE" | "FALLBACK" | "UNAVAILABLE";
  distanceKm?: number;
  sourceMetadata?: TravelSourceMetadata;
  entityId?: string;
  whyItFits?: string;
  openingWindow?: string;
  travelTime?: string;
  priceStatus?: "VERIFIED" | "ESTIMATED" | "DYNAMIC" | "UNAVAILABLE";
};

export type DisplayDay = {
  day: number;
  title: string;
  best: string;
  route: string;
  segments: TimelineSegment[];
};

export type DisplayHotel = {
  name: string;
  address: string;
  price: string;
  image: string;
  imageAttribution?: {
    attribution: string;
    license: string;
    sourceUrl: string;
  };
  rating?: number;
  description: string;
  recommendationScore?: number;
  sourceMetadata?: TravelSourceMetadata;
  amenities: string[];
  recommendationReasons: string[];
  priceStatus?: "VERIFIED" | "ESTIMATED" | "DYNAMIC" | "UNAVAILABLE";
};

export type DisplayRestaurant = Restaurant & {
  name: string;
  type: string;
  price: string;
  note: string;
};

export type MapMarker = {
  label: string;
  type: "hotel" | "activity" | "food";
  coordinates: { latitude: number; longitude: number };
  day?: number;
  trustLevel: "VERIFIED" | "PROVIDER_SOURCED";
  sourceRefs: string[];
};

export type BudgetTier = {
  label: string;
  value: string;
  detail: string;
  recommended?: boolean;
};

export type DisplayTrip = {
  destination: string;
  origin: string;
  duration: string;
  budget: string;
  group_size: string;
  heroImage: string;
  heroImageAttribution?: {
    attribution: string;
    license: string;
    sourceUrl: string;
  };
  totalActivities: number;
  hotels: DisplayHotel[];
  restaurants: DisplayRestaurant[];
  days: DisplayDay[];
  mapMarkers: MapMarker[];
  budgetBreakdown: { label: string; percent: number; amount: string }[];
  estimatedTotal: string;
  budgetTiers: BudgetTier[];
  topAttractions: string[];
  insights: { label: string; value: string }[];
  packingItems: string[];
  travelDocuments: { item: string; tip: string }[];
  localEssentials: { label: string; value: string }[];
  transportation: { mode: string; value: string; note: string }[];
  bookingChecklist: { item: string; booked: boolean }[];
  tripComparison: BudgetTier[];
  mapTip: string;
  transitMinutes: string;
  walkDistance: string;
  routeDistance: string;
  distanceSaved: string;
  budgetActivityNames: string[];
  budgetActivityCost: number;
  knownActivityCost: number;
  knownTotalCost: number;
  budgetCurrencyCode?: string;
  qualityScore?: number;
  decisionReasons: string[];
  constraintViolations: string[];
  warnings: string[];
  distanceSource?:
    | "STRAIGHT_LINE_ESTIMATE"
    | "PROVIDER_ROUTE"
    | "MIXED_ESTIMATE"
    | "UNAVAILABLE";
};
