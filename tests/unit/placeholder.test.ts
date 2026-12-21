import { describe, expect, it } from "vitest";
import { renderPlaceholderSvg, shapeFor } from "@/lib/placeholder";
import { SEED_CATEGORIES, SEED_PRODUCTS } from "../../scripts/seed/catalog";

describe("placeholder artwork", () => {
  it("is deterministic", () => {
    expect(renderPlaceholderSvg("dune-stoneware-vase", 2)).toBe(renderPlaceholderSvg("dune-stoneware-vase", 2));
  });

  it("varies between images of one product", () => {
    expect(renderPlaceholderSvg("dune-stoneware-vase", 1)).not.toBe(renderPlaceholderSvg("dune-stoneware-vase", 2));
  });

  it("never contains scripts or external references", () => {
    for (const p of SEED_PRODUCTS) {
      const svg = renderPlaceholderSvg(p.slug, 1);
      expect(svg).not.toMatch(/<script|href=|javascript:/i);
      expect(svg.startsWith("<svg")).toBe(true);
    }
  });

  it("maps seed products and categories to a sensible silhouette", () => {
    expect(shapeFor("travertine-dome-lamp")).toBe("lamp");
    expect(shapeFor("terra-vase-trio")).toBe("trio");
    expect(shapeFor("cove-boucle-lounge-chair")).toBe("chair");
    expect(shapeFor("arc-walnut-side-table")).toBe("table");
    expect(shapeFor("cable-knit-cardigan")).toBe("garment");
    expect(shapeFor("speckled-mug-set")).toBe("mug");
    expect(shapeFor("waffle-wool-throw")).toBe("throw");
    expect(new Set(SEED_CATEGORIES.map((c) => shapeFor(`category-${c.slug}`))).size).toBe(6);
  });
});
