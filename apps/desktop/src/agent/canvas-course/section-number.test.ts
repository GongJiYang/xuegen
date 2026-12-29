import { describe, expect, it } from "vitest";
import { extractSectionNumber, labelNumber } from "./section-number.js";

describe("section numbers", () => {
  it("reads book labels and numbered headings", () => {
    expect(labelNumber("§5.2 Orbit")).toBe("5.2");
    expect(labelNumber("5.2")).toBe("5.2");
    expect(extractSectionNumber("5.2 Orbit")).toBe("5.2");
    expect(extractSectionNumber("5.2: Orbit")).toBe("5.2");
    expect(extractSectionNumber("§5.2 Orbit")).toBe("5.2");
  });

  it("does not treat Chapter 5 as a section number", () => {
    expect(extractSectionNumber("Chapter 5 Orbit")).toBeNull();
  });
});
