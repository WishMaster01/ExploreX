export type WeatherDay = {
  temperatureMaxCelsius: number;
  precipitationMm: number;
  precipitationProbability: number;
};

/** Generic itinerary guidance from a provider forecast; it never supplies destination facts. */
export function weatherPlanningGuidance(day: WeatherDay) {
  const guidance: string[] = [];
  if (day.precipitationProbability >= 50 || day.precipitationMm >= 3)
    guidance.push(
      "Rain risk is elevated: prefer evidence-backed indoor activities and retain outdoor stops only when no suitable sourced alternative is available.",
    );
  if (day.temperatureMaxCelsius >= 35)
    guidance.push(
      "High heat is forecast: schedule evidence-backed outdoor activities in the morning or evening and favor indoor options in the afternoon.",
    );
  return guidance;
}

export function rankActivitiesForWeather<
  T extends { place_name: string; best_time_to_visit?: string },
>(
  activities: readonly T[],
  day: WeatherDay,
  environmentByName: ReadonlyMap<
    string,
    "indoor" | "outdoor" | "mixed" | "unknown"
  >,
) {
  const guidance = weatherPlanningGuidance(day);
  const rainRisk = guidance.some((item) => item.includes("Rain risk"));
  const heatRisk = guidance.some((item) => item.includes("High heat"));
  if (!rainRisk && !heatRisk) return [...activities];
  return activities
    .map((activity, index) => ({
      activity,
      index,
      environment:
        environmentByName.get(activity.place_name.toLocaleLowerCase("en")) ??
        "unknown",
    }))
    .sort((left, right) => {
      const rank = (item: (typeof activities)[number], environment: string) => {
        if (rainRisk)
          return environment === "indoor"
            ? 0
            : environment === "mixed"
              ? 1
              : environment === "unknown"
                ? 2
                : 3;
        if (heatRisk) {
          if (environment === "indoor") return 0;
          if (environment === "outdoor")
            return /morning|evening/i.test(item.best_time_to_visit ?? "")
              ? 1
              : 3;
          return 2;
        }
        return 0;
      };
      return (
        rank(left.activity, left.environment) -
          rank(right.activity, right.environment) || left.index - right.index
      );
    })
    .map(({ activity }) => activity);
}
