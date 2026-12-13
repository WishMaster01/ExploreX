import "server-only";
import { z } from "zod";
import { DomainError } from "@/lib/domain/errors";
import { weatherObservationSchema } from "@/lib/domain/travel";
import type { SourceMetadata, WeatherObservation } from "@/lib/domain/travel";
import type {
  ProviderResult,
  WeatherInput,
  WeatherProvider,
} from "@/lib/travel-data/ports";
import { APP_CONFIG } from "@/lib/config";
import { getSharedCache } from "@/lib/infrastructure/redis";
import {
  requestProviderJson,
  parseProviderResponse,
  providerTimestamp,
} from "./http";

const responseSchema = z
  .object({
    current: z.object({
      time: z.number().finite().positive(),
      temperature_2m: z.number().finite(),
      weather_code: z.number().int().min(0).max(99),
      precipitation: z.number().finite().nonnegative().optional(),
      wind_speed_10m: z.number().finite().nonnegative().optional(),
    }),
    daily: z
      .object({
        time: z.array(z.number().finite().positive()).max(16),
        temperature_2m_min: z.array(z.number().finite()).max(16),
        temperature_2m_max: z.array(z.number().finite()).max(16),
        precipitation_sum: z.array(z.number().finite().nonnegative()).max(16),
        precipitation_probability_max: z
          .array(z.number().min(0).max(100))
          .max(16),
        weather_code: z.array(z.number().int().min(0).max(99)).max(16),
        wind_speed_10m_max: z.array(z.number().finite().nonnegative()).max(16),
      })
      .optional(),
    timezone: z.string().trim().min(1).max(80),
  })
  .superRefine((response, context) => {
    if (!response.daily) return;
    const expectedLength = response.daily.time.length;
    for (const [key, values] of Object.entries(response.daily))
      if (values.length !== expectedLength)
        context.addIssue({
          code: "custom",
          path: ["daily", key],
          message: "Forecast arrays must have matching lengths",
        });
  });

export class OpenMeteoWeatherAdapter implements WeatherProvider {
  readonly name = "open_meteo";

  constructor(
    private readonly options: {
      apiKey?: string;
      customerEndpoint?: boolean;
    } = {},
    private readonly fetcher: typeof fetch = fetch,
    private readonly timeoutMs: number = APP_CONFIG.travelData.timeoutMs,
  ) {}

  async getWeather(
    input: WeatherInput,
  ): Promise<ProviderResult<WeatherObservation | null>> {
    if (
      input.forecastDays !== undefined &&
      (!Number.isInteger(input.forecastDays) ||
        input.forecastDays < 1 ||
        input.forecastDays > 16)
    )
      throw new DomainError(
        "VALIDATION_ERROR",
        "Forecast days must be between 1 and 16",
      );
    const cache = await getSharedCache();
    const cacheKey = JSON.stringify({
      latitude: input.coordinates.latitude.toFixed(4),
      longitude: input.coordinates.longitude.toFixed(4),
      timeZone: input.timeZone ?? "auto",
      forecastDays: input.forecastDays ?? 7,
      startDate: input.startDate ?? null,
      endDate: input.endDate ?? null,
      provider: this.options.customerEndpoint ? "customer" : "free",
    });
    const cached = await cache.get<ProviderResult<WeatherObservation | null>>(
      "weather",
      cacheKey,
      "open-meteo-v1",
    );
    if (cached) return cached;
    const url = new URL(
      this.options.customerEndpoint
        ? "https://customer-api.open-meteo.com/v1/forecast"
        : "https://api.open-meteo.com/v1/forecast",
    );
    const params = new URLSearchParams({
      latitude: String(input.coordinates.latitude),
      longitude: String(input.coordinates.longitude),
      current: "temperature_2m,weather_code,precipitation,wind_speed_10m",
      daily:
        "temperature_2m_min,temperature_2m_max,precipitation_sum,precipitation_probability_max,weather_code,wind_speed_10m_max",
      forecast_days: String(input.forecastDays ?? 7),
      timezone: input.timeZone ?? "auto",
      timeformat: "unixtime",
    });
    if (input.startDate && input.endDate) {
      params.set("start_date", input.startDate);
      params.set("end_date", input.endDate);
      params.delete("forecast_days");
    }
    url.search = params.toString();
    if (this.options.apiKey)
      url.searchParams.set("apikey", this.options.apiKey);

    const raw = await requestProviderJson(
      this.fetcher,
      url,
      { cache: "no-store" },
      this.timeoutMs,
    );
    const retrievedAt = providerTimestamp();
    const response = parseProviderResponse(responseSchema, raw);
    const items = weatherObservationSchema.parse({
      coordinates: input.coordinates,
      observedAt: new Date(response.current.time * 1_000).toISOString(),
      timeZone: response.timezone,
      temperatureCelsius: response.current.temperature_2m,
      conditionCode: String(response.current.weather_code),
      ...(response.current.precipitation !== undefined
        ? { precipitationMm: response.current.precipitation }
        : {}),
      ...(response.current.wind_speed_10m !== undefined
        ? { windSpeedKmh: response.current.wind_speed_10m }
        : {}),
      ...(response.daily
        ? {
            forecast: response.daily.time.map((timestamp, index) => ({
              timestamp: new Intl.DateTimeFormat("en-CA", {
                timeZone: response.timezone,
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
              }).format(new Date(timestamp * 1_000)),
              temperatureMinCelsius: response.daily!.temperature_2m_min[index]!,
              temperatureMaxCelsius: response.daily!.temperature_2m_max[index]!,
              precipitationMm: response.daily!.precipitation_sum[index]!,
              precipitationProbability:
                response.daily!.precipitation_probability_max[index]!,
              conditionCode: String(response.daily!.weather_code[index]),
              windSpeedMaxKmh: response.daily!.wind_speed_10m_max[index]!,
            })),
          }
        : {}),
      source: {
        status: "PROVIDER_SOURCED",
        provider: this.name,
        retrievedAt,
        validUntil: null,
        confidence: null,
        attribution: "Weather data by Open-Meteo (CC BY 4.0)",
        note: this.options.customerEndpoint
          ? "Live weather observation; subject to model update delay."
          : "Development/non-commercial Open-Meteo free endpoint; not for commercial production use.",
      } satisfies SourceMetadata,
    });
    const result: ProviderResult<WeatherObservation | null> = {
      items,
      source: {
        status: "PROVIDER_SOURCED",
        provider: this.name,
        retrievedAt,
        validUntil: null,
        confidence: null,
        attribution: "Weather data by Open-Meteo (CC BY 4.0)",
      },
    };
    // Keep the provider's original retrievedAt. Cache age never refreshes evidence.
    await cache.set("weather", cacheKey, "open-meteo-v1", result, 300);
    return result;
  }
}

export function openMeteoUnavailableError(): DomainError {
  return new DomainError(
    "CONFIGURATION_ERROR",
    "Production weather requires an Open-Meteo commercial API key",
  );
}
