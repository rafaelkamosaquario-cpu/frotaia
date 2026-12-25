import { describe, expect, it } from "vitest";
import { pneuIaModules, scrapLoss } from "./modules";

describe("scrapLoss", () => {
  it("calcula o valor perdido pelo sulco que sobrou acima do mínimo", () => {
    expect(scrapLoss({ cost: 2000, originalDepth: 18, removedDepth: 10, minDepth: 2 })).toEqual({ lost: 1000, lostPercent: 50 });
  });
  it("não perde nada quando o pneu foi usado até o mínimo", () => {
    expect(scrapLoss({ cost: 2000, originalDepth: 18, removedDepth: 1, minDepth: 2 })).toEqual({ lost: 0, lostPercent: 0 });
  });
  it("recusa dados inválidos", () => {
    expect(scrapLoss({ cost: 0, originalDepth: 18, removedDepth: 10, minDepth: 2 })).toBeNull();
    expect(scrapLoss({ cost: 2000, originalDepth: 2, removedDepth: 1, minDepth: 2 })).toBeNull();
  });
});

describe("pneuIaModules", () => {
  it("tem ids únicos", () => {
    const ids = pneuIaModules.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
