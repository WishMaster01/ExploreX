"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Map as MapLibreMap,
  NavigationControl,
  LngLatBounds,
  type GeoJSONSource,
} from "maplibre-gl";
import type { MapMarker } from "@/lib/types/trip";
import type { ProviderRouteLine } from "@/lib/travel-data/map-data";

export function InteractiveItineraryMap({
  markers,
  routes,
  selectedId,
  onSelect,
}: {
  markers: MapMarker[];
  routes: ProviderRouteLine[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const initialView = useRef({
    center: markers[0]?.coordinates ?? { latitude: 20, longitude: 0 },
    markerCount: markers.length,
  });
  const [tilesUnavailable, setTilesUnavailable] = useState(false);
  const markerData = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: markers.map((marker) => ({
        type: "Feature" as const,
        geometry: {
          type: "Point" as const,
          coordinates: [
            marker.coordinates.longitude,
            marker.coordinates.latitude,
          ],
        },
        properties: {
          id: `${marker.type}-${marker.day ?? "stay"}-${marker.label}`,
          label: marker.label,
          type: marker.type,
        },
      })),
    }),
    [markers],
  );
  const routeData = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: routes.map((route) => ({
        type: "Feature" as const,
        geometry: {
          type: "LineString" as const,
          coordinates: route.coordinates.map(({ latitude, longitude }) => [
            longitude,
            latitude,
          ]),
        },
        properties: { id: route.id, day: route.day },
      })),
    }),
    [routes],
  );
  const latest = useRef({ markerData, routeData, selectedId, onSelect });

  useEffect(() => {
    latest.current = { markerData, routeData, selectedId, onSelect };
  }, [markerData, routeData, selectedId, onSelect]);

  useEffect(() => {
    if (!container.current || map.current) return;
    const center = initialView.current.center;
    const instance = new MapLibreMap({
      container: container.current,
      center: [center.longitude, center.latitude],
      zoom:
        initialView.current.markerCount === 0
          ? 1.5
          : initialView.current.markerCount === 1
            ? 13
            : 11,
      style: {
        version: 8,
        sources: {
          osm: {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            attribution: "© OpenStreetMap contributors",
          },
        },
        layers: [{ id: "osm", type: "raster", source: "osm" }],
      },
    });
    map.current = instance;
    instance.addControl(
      new NavigationControl({ showCompass: false }),
      "top-right",
    );
    instance.on("error", () => setTilesUnavailable(true));
    instance.on("load", () => {
      instance.addSource("itinerary-routes", {
        type: "geojson",
        data: latest.current.routeData,
      });
      instance.addLayer({
        id: "itinerary-route-lines",
        type: "line",
        source: "itinerary-routes",
        paint: {
          "line-color": "#0f766e",
          "line-width": 4,
          "line-opacity": 0.85,
        },
      });
      instance.addSource("itinerary-markers", {
        type: "geojson",
        data: latest.current.markerData,
      });
      instance.addLayer({
        id: "itinerary-marker-circles",
        type: "circle",
        source: "itinerary-markers",
        paint: {
          "circle-radius": [
            "case",
            ["==", ["get", "id"], latest.current.selectedId ?? ""],
            9,
            7,
          ],
          "circle-color": [
            "match",
            ["get", "type"],
            "hotel",
            "#7c3aed",
            "food",
            "#ea580c",
            "#0f766e",
          ],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2,
        },
      });
      instance.on("click", "itinerary-marker-circles", (event) => {
        const id = event.features?.[0]?.properties?.id;
        if (typeof id === "string") latest.current.onSelect(id);
      });
      instance.on("mouseenter", "itinerary-marker-circles", () => {
        instance.getCanvas().style.cursor = "pointer";
      });
      instance.on("mouseleave", "itinerary-marker-circles", () => {
        instance.getCanvas().style.cursor = "";
      });
    });
    return () => {
      instance.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = map.current;
    if (!instance?.isStyleLoaded()) return;
    const routesSource = instance.getSource("itinerary-routes") as
      | GeoJSONSource
      | undefined;
    const markersSource = instance.getSource("itinerary-markers") as
      | GeoJSONSource
      | undefined;
    routesSource?.setData(routeData);
    markersSource?.setData(markerData);
    instance.setPaintProperty("itinerary-marker-circles", "circle-radius", [
      "case",
      ["==", ["get", "id"], selectedId ?? ""],
      9,
      7,
    ]);
    if (selectedId) {
      const selected = markers.find(
        (marker) =>
          `${marker.type}-${marker.day ?? "stay"}-${marker.label}` ===
          selectedId,
      );
      if (selected)
        instance.easeTo({
          center: [
            selected.coordinates.longitude,
            selected.coordinates.latitude,
          ],
          duration: 350,
        });
    } else if (markers.length > 1) {
      const bounds = new LngLatBounds();
      markers.forEach(({ coordinates }) =>
        bounds.extend([coordinates.longitude, coordinates.latitude]),
      );
      instance.fitBounds(bounds, { padding: 48, maxZoom: 13, duration: 350 });
    }
  }, [markerData, routeData, selectedId, markers]);

  return (
    <div>
      <div
        ref={container}
        className="h-72 w-full overflow-hidden rounded-xl border border-slate-200 sm:h-96"
        aria-label="Interactive itinerary map"
      />
      {tilesUnavailable && (
        <p role="status" className="mt-2 text-xs text-amber-800">
          Map tiles unavailable. The verified stop list and itinerary remain
          available.
        </p>
      )}
      {routes.length === 0 && (
        <p className="mt-2 text-xs text-slate-500">
          No provider route geometry is available; verified markers remain
          usable.
        </p>
      )}
    </div>
  );
}
