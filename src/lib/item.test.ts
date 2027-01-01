import { describe, expect, it } from "vitest";
import { groupByBin, summary } from "./activity";
import { BINS } from "./bins";
import { INSTRUCTIONS, itemPrompt } from "./organize";
import { comingUp, fromText, matches, newItem, parseDate, readItem, statsOf, toPatch } from "./item";

const item = (f = {}) => newItem("a", { kind: "note", title: "Soup", ...f });

describe("fromText", () => {
  it("tells links from notes", () => {
    expect(fromText("https://www.example.com/a?b=1 try this")).toMatchObject({ kind: "link", title: "example.com", url: "https://www.example.com/a?b=1", note: "try this" });
    expect(fromText("Nice lamp https://shop.test/lamp")).toMatchObject({ kind: "link", note: "Nice lamp" });
    expect(fromText("buy milk\nand eggs")).toMatchObject({ kind: "note", title: "buy milk", note: "buy milk\nand eggs", url: null });
    expect(fromText("https://")).toMatchObject({ kind: "note" });
    expect(fromText("javascript:alert(1)")).toMatchObject({ kind: "note", url: null });
  });
});

describe("toPatch", () => {
  it("cleans up whatever Claude replies", () => {
    const p = toPatch({ title: "Tomato soup", bin: "nonsense", details: [{ label: "Serves", value: 4 }, null, { label: "x" }], tags: ["Dinner", 7], eventDate: "2027-02-31", private: "yes" }, item());
    expect(p).toMatchObject({ status: "organized", title: "Tomato soup", category: "everything-else", details: [{ label: "Serves", value: "4" }], tags: ["dinner"], eventDate: null, isPrivate: false });
  });
  it("leaves the user's own edits and the item's nature alone", () => {
    const p = toPatch({ title: "New", bin: "Recipes", medium: "photo" }, item({ locked: ["title"] }));
    expect(p).not.toHaveProperty("title");
    expect(p).not.toHaveProperty("kind");
    expect(p.category).toBe("recipes");
  });
  it("keeps the old title when none came back, and rejects non-objects", () => {
    expect(toPatch({}, item()).title).toBe("Soup");
    expect(() => toPatch(["x"], item())).toThrow();
  });
});

describe("choosing a Bin", () => {
  const photo = (f = {}) => newItem("p", { kind: "photo", title: "IMG", ...f });
  it("keeps what the user decided", () => {
    expect(toPatch({ bin: "pets", confidence: 0.99 }, photo({ userSorted: true, category: "friends" }))).not.toHaveProperty("category");
    expect(readItem("x", { kind: "photo", category: "recipe", locked: ["category"] })).toMatchObject({ category: "recipes", userSorted: true });
  });
  it("uses Other only when nothing is recognizable", () => {
    expect(toPatch({ bin: "other-photos", photoType: "Vehicle", confidence: 0.6 }, photo()).category).toBe("things");
    expect(toPatch({ bin: "other-photos", photoType: "Other", secondBin: "inspiration", confidence: 0.9 }, photo()).category).toBe("other-photos");
  });
  it("doesn't claim a relationship it isn't sure of", () => {
    expect(toPatch({ bin: "friends", confidence: 0.4 }, photo()).category).toBe("group-photos");
    expect(toPatch({ bin: "friends", confidence: 0.9 }, photo()).category).toBe("friends");
  });
  it("moves every old category into a Bin", () => {
    for (const c of ["recipe", "receipt", "ticket", "event", "article", "place", "product", "message", "document", "idea", "other"])
      expect(BINS).toHaveProperty(readItem("x", { kind: "note", category: c }).category);
  });
});

describe("activity", () => {
  it("groups a batch into one message", () => {
    const at = (id: string, category: "pets" | "receipts") => newItem(id, { kind: "photo", title: id, category, status: "organized" });
    const groups = groupByBin([at("a", "receipts"), at("b", "pets"), at("c", "pets")]);
    expect(groups.map((g) => [g.bin, g.itemIds.length])).toEqual([["pets", 2], ["receipts", 1]]);
    expect(summary(groups)).toBe("3 new things were sorted into 2 Bins.");
    expect(summary([groups[0]!])).toBe("2 pet photos were sorted into Pets.");
    expect(summary([groups[1]!])).toBe("Your receipt was sorted into Receipts.");
  });
});

describe("reading and counting", () => {
  it("survives malformed documents", () => {
    expect(readItem("x", { title: 5, category: "toString", kind: "photo", details: "no", createdAt: "x" })).toMatchObject({ title: "Untitled", category: "other-photos", details: [], createdAt: 0 });
  });
  it("counts only organized items", () => {
    expect(statsOf([item({ status: "organized", category: "recipes" }), item({ status: "failed", category: "recipes" }), item()])).toEqual({ total: 1, byCategory: { recipes: 1 } });
  });
  it("searches every word, ignoring case and accents", () => {
    const i = item({ note: "Crème brûlée", details: [{ label: "Total", value: "$42.10" }] });
    expect(matches(i, "CREME soup")).toBe(true);
    expect(matches(i, "42.10")).toBe(true);
    expect(matches(i, "soup pizza")).toBe(false);
  });
  it("finds what's coming up in local time", () => {
    const on = (d: string) => item({ eventDate: d });
    const now = new Date(2027, 0, 1, 23, 30);
    expect(comingUp([on("2027-02-01"), on("2027-01-20"), on("2026-12-31"), on("2027-01-01")], now).map((i) => i.eventDate)).toEqual(["2027-01-01", "2027-01-20"]);
    expect(parseDate("2027-13-01")).toBeNull();
  });
});

describe("asking Claude", () => {
  it("admits when only a name is visible", () => {
    expect(itemPrompt(item({ kind: "link", url: "https://a.test" }), { text: "", pictured: false })).toContain("aren't visible");
    expect(itemPrompt(item({ note: "hi" }), { text: "", pictured: false })).not.toContain("aren't visible");
    expect(itemPrompt(item({ kind: "file" }), { text: "", pictured: true, pages: { shown: 5, total: 80 } })).toContain("first 5 of its 80 pages");
  });
  it("keeps what varies out of the cached part", () => {
    expect(INSTRUCTIONS).not.toMatch(/\b20\d\d-\d\d/);
    for (const b of Object.keys(BINS)) expect(INSTRUCTIONS).toContain(`- ${b}: `);
  });
});
