import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Basket, BasketEmptyState, BasketProvider, BasketSpot, BigBasket, useBasket, type BasketApi } from ".";
import { EXIT_MS } from "./basket-animations";
import { LINES, canReplace, crossedMilestone, describeCounts, pickLine, pickStat, sortedLine, statLines } from "./basket-dialogue";

let api: BasketApi;
function Grab() {
  api = useBasket();
  return null;
}
function setup(children: ReactNode = <BasketSpot />) {
  return render(<StrictMode><BasketProvider><Grab />{children}</BasketProvider></StrictMode>);
}
// The second step lets the exit transition, which starts after a re-render, finish.
const tick = (ms: number) => {
  act(() => vi.advanceTimersByTime(ms));
  act(() => vi.advanceTimersByTime(EXIT_MS));
};
const spoken = () => screen.getByRole("status").textContent;
const bubbles = () => screen.queryAllByRole("button", { name: /dismiss/i }).length;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("dialogue rules", () => {
  it("describes counts grammatically and skips bad numbers", () => {
    expect(describeCounts({ photo: 12, file: 3 })).toBe("12 photos and 3 files");
    expect(describeCounts({ photo: 1 })).toBe("1 photo");
    expect(describeCounts({ photo: 2, file: 1, link: 4 })).toBe("2 photos, 1 file and 4 links");
    expect(describeCounts({ photo: 0, file: NaN, link: -2, note: 1.5 })).toBe("");
  });
  it("never invents statistics or names unknown categories", () => {
    expect(statLines({ total: 0 })).toEqual([]);
    expect(statLines({ total: NaN, byCategory: { recipes: undefined } })).toEqual([]);
    expect(statLines({ total: 2, byCategory: { "bank passwords": 9 } })).toEqual([]);
    expect(statLines({ total: 2, byCategory: { recipes: 4 } }).map((l) => l.text)).toEqual([
      "I found 4 recipes in your basket!",
    ]);
  });
  it("doesn't repeat a statistic until its number changes", () => {
    expect(pickStat({ total: 28 }, ["total:28"])).toBeNull();
    expect(pickStat({ total: 29 }, ["total:28"])?.text).toContain("29");
  });
  it("says where things went, once per batch", () => {
    const pets = { label: "Pets", one: "pet photo", many: "pet photos" };
    const orders = { label: "Orders & Deliveries", one: "order", many: "orders" };
    expect(sortedLine([{ ...pets, count: 4 }]).message).toBe("I put 4 pet photos into Pets!");
    expect(sortedLine([{ ...orders, count: 1 }], null, () => 0.4).message).toBe("Found an order! It's in Orders & Deliveries now.");
    expect(sortedLine([{ ...orders, count: 1 }, { ...pets, count: 3 }]).detail).toBe("3 in Pets, 1 in Orders & Deliveries.");
  });
  it("finds crossed milestones only", () => {
    expect(crossedMilestone(24, 25)).toBe(25);
    expect(crossedMilestone(25, 26)).toBeNull();
    expect(crossedMilestone(8, 60)).toBe(50);
    expect(crossedMilestone(1999, 2001)).toBe(2000);
    expect(crossedMilestone(30, 20)).toBeNull();
  });
  it("avoids the last line and ranks speakers", () => {
    expect(pickLine(["a", "b"], "a", () => 0)).toBe("b");
    expect(canReplace("upload", "ambient")).toBe(false);
    expect(canReplace("error", "done")).toBe(false);
    expect(canReplace("error", "upload")).toBe(true);
  });
});

describe("greetings", () => {
  it("welcomes a first-timer, once, then goes quiet by itself", () => {
    setup();
    act(() => api.greet({ stats: { total: 3 } }));
    expect(LINES.welcome).toContain(spoken());
    expect(api.state).toBe("talking");
    tick(10_000);
    expect(bubbles()).toBe(0);
    expect(api.state).toBe("idle");
    act(() => api.greet({ stats: { total: 3 } }));
    expect(spoken()).toBe("");
  });
  it("greets a returning user with a real statistic, and not the same one next session", () => {
    localStorage.setItem("basket:met", "1");
    setup();
    act(() => api.greet({ stats: { total: 28 } }));
    expect(LINES.returning.some((l) => spoken()!.startsWith(l))).toBe(true);
    expect(spoken()).toContain("Your basket has 28 items now!");
    cleanup();
    sessionStorage.clear();
    setup();
    act(() => api.greet({ stats: { total: 28 } }));
    expect(LINES.returning).toContain(spoken());
  });
  it("waits while the user is typing", () => {
    setup(<><input aria-label="Search" defaultValue="pasta" /><BasketSpot /></>);
    screen.getByLabelText("Search").focus();
    act(() => api.greet({ stats: { total: 3 } }));
    expect(spoken()).toBe("");
  });
  it("lets the empty state do the introduction, without a second bubble", () => {
    setup(<BasketEmptyState onAdd={() => {}} />);
    act(() => api.greet({ stats: { total: 0 } }));
    expect(screen.getByText(LINES.welcome[0])).toBeTruthy();
    expect(spoken()).toBe("");
  });
});

describe("uploads", () => {
  it("keeps 'Got it' readable, then says done", () => {
    setup();
    act(() => api.uploadStarted({ photo: 1 }));
    act(() => api.uploadFinished({ photo: 1 }, { total: 4 }));
    expect(LINES.uploadOne).toContain(spoken());
    expect(bubbles()).toBe(1);
    tick(1500);
    expect(LINES.done).toContain(spoken());
    expect(api.state).toBe("happy");
    expect(bubbles()).toBe(1);
  });
  it("reports the actual batch", () => {
    setup();
    act(() => api.uploadFinished({ photo: 12, file: 3 }));
    expect(spoken()).toBe("Hey! I just helped organize your 12 photos and 3 files!");
    act(() => api.dismiss());
    tick(300);
    act(() => api.uploadFinished({ photo: 0 }));
    expect(spoken()).toBe("");
  });
  it("celebrates a milestone once per session, with the real total", () => {
    setup();
    act(() => api.uploadFinished({ photo: 3 }, { total: 26 }));
    expect(api.state).toBe("celebrating");
    expect(spoken()).toContain("26 things");
    tick(10_000);
    act(() => api.uploadFinished({ photo: 3 }, { total: 26 }));
    expect(api.state).toBe("happy");
  });
  it("doesn't miss a milestone when two batches land together", () => {
    setup();
    act(() => api.greet({ stats: { total: 24 } }));
    act(() => api.uploadFinished({ photo: 1 }, { total: 26 }));
    expect(api.state).toBe("celebrating");
  });
  it("keeps an error up until dealt with, and retries", () => {
    const onRetry = vi.fn();
    setup();
    act(() => api.uploadFailed({ onRetry }));
    tick(60_000);
    act(() => api.uploadFinished({ photo: 1 }));
    expect(spoken()).toBe("Oops! I couldn't quite figure this one out. Want me to try again?");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
    tick(300);
    expect(bubbles()).toBe(0);
  });
  it("speaks from one basket: the big one has no face", () => {
    const { container } = setup(<><BigBasket /><BasketSpot /></>);
    act(() => api.uploadStarted({ link: 1 }));
    expect(container.querySelectorAll("[data-happy]").length).toBe(1);
    expect(bubbles()).toBe(1);
  });
});

describe("manners", () => {
  it("can be dismissed", () => {
    setup();
    act(() => api.uploadStarted({ photo: 1 }));
    fireEvent.click(screen.getByRole("button", { name: /dismiss/i }));
    tick(300);
    expect(bubbles()).toBe(0);
  });
  it("drops small talk while something else is showing", () => {
    setup();
    act(() => api.uploadStarted({ photo: 1 }));
    const before = spoken();
    act(() => api.shareStat({ total: 40 }));
    tick(1500);
    expect(spoken()).toBe(before);
    expect(localStorage.getItem("basket:stats")).toBeNull();
  });
  it("doesn't time out while the user is pointing at the bubble", () => {
    setup();
    act(() => api.uploadStarted({ photo: 1 }));
    const bubble = screen.getByRole("button", { name: /dismiss/i }).parentElement!;
    fireEvent.pointerEnter(bubble);
    tick(30_000);
    expect(bubbles()).toBe(1);
    fireEvent.pointerLeave(bubble);
    tick(10_000);
    expect(bubbles()).toBe(0);
  });
  it("still works when storage is blocked", () => {
    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    const spy2 = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    setup();
    act(() => api.greet({ stats: { total: 3 } }));
    expect(LINES.welcome).toContain(spoken());
    spy.mockRestore();
    spy2.mockRestore();
  });
});

describe("character", () => {
  it.each(["idle", "talking", "happy", "celebrating"] as const)("renders %s", (state) => {
    const { container } = render(<Basket state={state} size="sm" label="Basket" />);
    expect(container.querySelector("svg")!.dataset.state).toBe(state);
    expect(container.querySelectorAll("[data-happy]").length).toBe(state === "idle" ? 0 : 1);
  });
  it("renders on the server", () => {
    expect(renderToString(<BasketProvider><BasketSpot /></BasketProvider>)).toContain("<svg");
  });
});
