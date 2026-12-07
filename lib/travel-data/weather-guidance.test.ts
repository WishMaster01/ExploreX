import { describe, expect, it } from "vitest";
import {
  rankActivitiesForWeather,
  weatherPlanningGuidance,
} from "./weather-guidance";

describe("weather-aware activity planning signals", () => {
  it("prioritizes sourced indoor alternatives during rain forecasts", () => {
    expect(
      weatherPlanningGuidance({
        temperatureMaxCelsius: 28,
        precipitationMm: 5,
        precipitationProbability: 70,
      }).join(" "),
    ).toContain("evidence-backed indoor activities");
  });

  it("moves outdoor activities away from peak heat", () => {
    expect(
      weatherPlanningGuidance({
        temperatureMaxCelsius: 38,
        precipitationMm: 0,
        precipitationProbability: 0,
      }).join(" "),
    ).toContain("morning or evening");
  });

  it("returns no weather preference in mild dry conditions", () => {
    expect(
      weatherPlanningGuidance({
        temperatureMaxCelsius: 25,
        precipitationMm: 0,
        precipitationProbability: 0,
      }),
    ).toEqual([]);
  });

  it("selects evidence-labeled indoor options ahead of outdoor stops on rainy days", () => {
    const activities = [{ place_name: "Garden" }, { place_name: "Museum" }];
    const result = rankActivitiesForWeather(
      activities,
      {
        temperatureMaxCelsius: 27,
        precipitationMm: 6,
        precipitationProbability: 80,
      },
      new Map([
        ["garden", "outdoor"],
        ["museum", "indoor"],
      ]),
    );
    expect(result.map(({ place_name }) => place_name)).toEqual([
      "Museum",
      "Garden",
    ]);
  });
});
