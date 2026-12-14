import { describe, expect, it } from "vitest";
import { PROVIDERS, providerModels, type ProviderId } from "@/lib/ai-providers";

const ids = Object.keys(PROVIDERS) as ProviderId[];

describe("writing models per service", () => {
  it("gives Groq two models so a cooled-down model cannot stall the run", () => {
    expect(providerModels("groq")).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
  });

  it("keeps the primary model first for every service", () => {
    for (const id of ids) {
      expect(providerModels(id)[0]).toBe(PROVIDERS[id].model);
    }
  });

  it("offers no extra model to a service that has only one", () => {
    for (const id of ids) {
      if (id === "groq") continue;
      expect(providerModels(id)).toEqual([PROVIDERS[id].model]);
    }
  });
});
