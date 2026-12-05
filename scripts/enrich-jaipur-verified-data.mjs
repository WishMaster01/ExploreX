import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const folder = path.join(root, "data/destinations/jaipur-in");
const read = async (file) =>
  JSON.parse(await readFile(path.join(root, file), "utf8"));
const write = async (file, value) =>
  writeFile(path.join(root, file), `${JSON.stringify(value, null, 2)}\n`);
const date = "2026-12-05";
const fetchedAt = "2026-12-05T00:00:00+05:30";
const places = await read("data/destinations/jaipur-in/places.json");
const placeUpdates = {
  "city-palace-jaipur": {
    sourceRefs: [
      "city-palace-jaipur-official",
      "rajasthan-tourism-jaipur",
      "rajasthan-tourism-jaipur-attractions",
      "openstreetmap-jaipur-places",
      "culture-gov-city-palace-directory",
    ],
    coordinates: { latitude: 26.92624, longitude: 75.82381 },
    address:
      "The City Palace, 221 Tripolia Bazar Road, Gangori Bazar, J.D.A. Market, Kanwar Nagar, Jaipur 302002, Rajasthan, India",
    provenance: {
      provider:
        "City Palace Museum Jaipur; OpenStreetMap contributors; Ministry of Culture, Government of India",
      providerRecordId:
        "City Palace OSM way 455720627; Ministry of Culture museum directory",
    },
  },
  "hawa-mahal-jaipur": {
    sourceRefs: [
      "rajasthan-tourism-hawa-mahal",
      "rajasthan-tourism-copyright-policy",
      "rajasthan-tourism-jaipur-attractions",
      "openstreetmap-jaipur-places",
      "rajasthan-tourism-heritage-walk",
    ],
    coordinates: { latitude: 26.92393, longitude: 75.82687 },
    address: "Badi Chaupar, Jaipur, Rajasthan, India",
    provenance: {
      provider:
        "Department of Tourism, Government of Rajasthan; OpenStreetMap contributors",
      providerRecordId: "Hawa Mahal OSM node 542886858",
    },
  },
  "albert-hall-museum-jaipur": {
    sourceRefs: [
      "rajasthan-tourism-jaipur",
      "rajasthan-tourism-jaipur-attractions",
      "openstreetmap-jaipur-places",
      "ignca-albert-hall-record",
    ],
    coordinates: { latitude: 26.91171, longitude: 75.8195 },
    address: "Ram Niwas Bagh, Jaipur 302002, Rajasthan, India",
    provenance: {
      provider:
        "Department of Tourism, Government of Rajasthan; OpenStreetMap contributors; Indira Gandhi National Centre for the Arts",
      providerRecordId:
        "Albert Hall Museum OSM node 1496872519; IGNCA heritage record RJ/JPR-33",
    },
  },
};
for (const place of places) {
  const update = placeUpdates[place.id];
  if (!update) continue;
  place.sourceRefs = update.sourceRefs;
  place.coordinates = update.coordinates;
  place.address = update.address;
  place.provenance.provider = update.provenance.provider;
  place.provenance.providerRecordId = update.provenance.providerRecordId;
  place.provenance.fetchedAt = fetchedAt;
  place.provenance.lastVerifiedAt = date;
  place.provenance.verificationNotes = [
    "Coordinates are from the referenced OpenStreetMap feature and attributed to OpenStreetMap contributors.",
  ];
  place.lastVerifiedAt = date;
}
await write("data/destinations/jaipur-in/places.json", places);

const hotels = await read("data/destinations/jaipur-in/hotels.json");
const swagatam = hotels.find((hotel) => hotel.id === "hotel-swagatam-rtdc");
if (swagatam) {
  swagatam.address = "Opposite Railway Station, Jaipur, Rajasthan, India";
  swagatam.locality = "Gopalbari, Jaipur";
  swagatam.sourceRefs = [
    ...new Set([...swagatam.sourceRefs, "rtdc-hotel-swagatam"]),
  ];
  swagatam.provenance.sourceUrl =
    "https://www.rtdc.tourism.rajasthan.gov.in/Client/HotelDetails.aspx?HotelID=JaipurSwagatam";
  swagatam.provenance.providerRecordId = "JaipurSwagatam";
  swagatam.provenance.fetchedAt = fetchedAt;
  swagatam.provenance.lastVerifiedAt = date;
  swagatam.provenance.verificationNotes = [
    "RTDC lists the hotel opposite Jaipur Railway Station and publishes room tariffs valid through 2027-03-31. Coordinates and rating remain unavailable.",
  ];
  swagatam.priceSource = "rtdc-hotel-swagatam";
  swagatam.priceFetchedAt = fetchedAt;
}
await write("data/destinations/jaipur-in/hotels.json", hotels);

const restaurants = await read("data/destinations/jaipur-in/restaurants.json");
if (
  !restaurants.some(
    (restaurant) => restaurant.id === "hotel-swagatam-restaurant-jaipur",
  )
)
  restaurants.push({
    id: "hotel-swagatam-restaurant-jaipur",
    destinationId: "jaipur-in",
    categoryIds: ["food-street-food", "food"],
    sourceRefs: ["rtdc-hotel-swagatam"],
    verificationStatus: "PROVIDER_SOURCED",
    provenance: {
      status: "PROVIDER_SOURCED",
      provider: "Rajasthan Tourism Development Corporation",
      providerRecordId: "Hotel Swagatam restaurant listing",
      sourceUrl:
        "https://www.rtdc.tourism.rajasthan.gov.in/Client/HotelDetails.aspx?HotelID=JaipurSwagatam",
      license:
        "Official government undertaking listing; factual menu categories and locality stored with attribution.",
      attribution: "Rajasthan Tourism Development Corporation (RTDC)",
      fetchedAt,
      lastVerifiedAt: date,
      verificationNotes: [
        "RTDC describes the hotel restaurant as serving Indian, Continental and Rajasthani cuisines. Menu items, meal periods, hours, prices and coordinates are not specified.",
      ],
    },
    lastVerifiedAt: date,
    name: "Hotel Swagatam Restaurant",
    cuisineTags: ["indian", "continental", "rajasthani"],
    mealTypes: [],
    dietaryOptions: [],
    priceRange: null,
    currency: null,
    coordinates: null,
    address: "Opposite Railway Station, Jaipur, Rajasthan, India",
    locality: "Gopalbari, Jaipur",
    openingHours: {},
    signatureItems: [],
    officialUrl:
      "https://www.rtdc.tourism.rajasthan.gov.in/Client/HotelDetails.aspx?HotelID=JaipurSwagatam",
  });
await write("data/destinations/jaipur-in/restaurants.json", restaurants);

const images = await read("data/destinations/jaipur-in/images.json");
const imageRecords = [
  {
    id: "hawa-mahal-image-wikimedia",
    entityId: "hawa-mahal-jaipur",
    sourceId: "wikimedia-hawa-mahal-image",
    fileName: "Hawa_Mahal_in_Jaipur,_India.jpg",
    author: "Prajeshdutta",
  },
  {
    id: "city-palace-image-wikimedia",
    entityId: "city-palace-jaipur",
    sourceId: "wikimedia-city-palace-image",
    fileName: "City_Palace,_Jaipur_in_India.jpg",
    author: "Cl\u00e9ment Bardot",
  },
];
for (const image of imageRecords) {
  const sourceUrl = `https://commons.wikimedia.org/wiki/File:${image.fileName}`;
  const value = {
    id: image.id,
    destinationId: "jaipur-in",
    categoryIds: [],
    sourceRefs: [image.sourceId],
    verificationStatus: "PROVIDER_SOURCED",
    provenance: {
      status: "PROVIDER_SOURCED",
      provider: "Wikimedia Commons",
      providerRecordId: image.fileName,
      sourceUrl,
      license: "CC BY-SA 4.0",
      attribution: `${image.author}, via Wikimedia Commons`,
      fetchedAt,
      lastVerifiedAt: date,
      verificationNotes: [
        "Image file page states CC BY-SA 4.0; retain author attribution and share-alike license.",
      ],
    },
    lastVerifiedAt: date,
    entityType: "place",
    entityId: image.entityId,
    url: `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(image.fileName)}`,
    alt: `${image.entityId === "hawa-mahal-jaipur" ? "Exterior view of Hawa Mahal in Jaipur" : "View of City Palace in Jaipur"}`,
    attribution: `${image.author}, Wikimedia Commons, CC BY-SA 4.0`,
    license: "CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)",
  };
  const existing = images.find(({ id }) => id === image.id);
  if (existing) Object.assign(existing, value);
  else images.push(value);
}
await write("data/destinations/jaipur-in/images.json", images);

const destination = await read("data/destinations/jaipur-in/destination.json");
const guide = await read("data/destinations/jaipur-in/travel-guide.json");
const seasonal = await read("data/destinations/jaipur-in/seasonal.json");
const referencedSources = new Set(
  [
    ...destination.sourceRefs,
    ...places.flatMap(({ sourceRefs = [] }) => sourceRefs),
    ...hotels.flatMap(({ sourceRefs = [] }) => sourceRefs),
    ...restaurants.flatMap(({ sourceRefs = [] }) => sourceRefs),
    ...images.flatMap(({ sourceRefs = [] }) => sourceRefs),
    ...(await read("data/destinations/jaipur-in/experiences.json")).flatMap(
      ({ sourceRefs = [] }) => sourceRefs,
    ),
    ...(await read("data/destinations/jaipur-in/events.json")).flatMap(
      ({ sourceRefs = [] }) => sourceRefs,
    ),
    ...(await read("data/destinations/jaipur-in/routes.json")).flatMap(
      ({ sourceRefs = [] }) => sourceRefs,
    ),
    guide.sourceRefs,
    guide.factualClaims.flatMap(({ sourceRefs }) => sourceRefs),
    ...[
      guide.bestTimeToVisit,
      guide.transportAdvice,
      guide.localEtiquette,
      guide.safetyGuidance,
      guide.accessibilityNotes,
      guide.budgetGuidance,
    ].flatMap((claims) => claims.flatMap(({ sourceRefs }) => sourceRefs)),
    seasonal.sourceRefs,
    seasonal.seasons.flatMap(({ sourceRefs }) => sourceRefs),
    seasonal.peakTourism.sourceRefs,
    seasonal.shoulderSeason.sourceRefs,
  ].flat(),
);
await write(
  "data/destinations/jaipur-in/sources.json",
  [...referencedSources].sort(),
);
