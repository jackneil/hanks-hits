import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { defaultProgress, useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { AdventureHUD } from "../components/ui/AdventureHUD";
import { useHelpState } from "../lib/helpState";
import { askHelp, HELP_TOPICS } from "../lib/helpTopics";

beforeEach(() => {
  useAdventureSession.getState().reset();
  useHelpState.setState({ question: null, asked: 0, aircraftReady: false, aircraftOffer: null });
  useFourWheeler3dStore.setState({
    progress: structuredClone(defaultProgress),
    mode: "foot",
    hasStarted: true,
    isPaused: false,
  });
});
afterEach(cleanup);

describe("the Help button", () => {
  it("is a labelled Help button on the top row that opens the Help window", () => {
    render(<AdventureHUD mobile />);
    const tools = screen.getByRole("navigation", { name: "Adventure tools" });
    fireEvent.click(within(tools).getByRole("button", { name: /Help/ }));
    expect(useAdventureSession.getState().panel).toBe("help");
    expect(screen.getByRole("dialog", { name: "Help" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Ask a question" })).toBeTruthy();
  });

  it("stays on screen when the tool row is tucked away", () => {
    render(<AdventureHUD mobile />);
    fireEvent.click(screen.getByRole("button", { name: "Hide tools" }));
    expect(screen.getByRole("button", { name: /Help/ })).toBeTruthy();
  });

  it("answers a typed question with steps and a picture", () => {
    render(<AdventureHUD mobile />);
    fireEvent.click(screen.getByRole("button", { name: /Help/ }));
    const box = screen.getByRole("textbox", { name: "Ask a question" });
    fireEvent.change(box, { target: { value: "how do i make money" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    const answer = screen.getByRole("article");
    expect(within(answer).getByRole("heading", { name: /Make money/ })).toBeTruthy();
    expect(screen.getByRole("img", { name: /Make money/ })).toBeTruthy();
  });

  it("says it does not know, kindly, and offers popular questions", () => {
    render(<AdventureHUD mobile />);
    fireEvent.click(screen.getByRole("button", { name: /Help/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Ask a question" }), {
      target: { value: "zzqx blorp" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(screen.getByText(/I don’t know that one yet/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "How do I make money?" })).toBeTruthy();
  });

  it("shows Level between Climb and Descend while flying", () => {
    useFourWheeler3dStore.setState({ mode: "aircraft" });
    render(<AdventureHUD mobile />);
    fireEvent.click(screen.getByRole("button", { name: /Level$/ }));
    expect(useAdventureSession.getState().action?.name).toBe("air:level");
  });

  it("shows the aircraft ready card with Fly now and Ask Question", () => {
    useHelpState.setState({ aircraftReady: "package" });
    render(<AdventureHUD mobile />);
    const card = screen.getByRole("dialog", { name: "Your aircraft are ready!" });
    expect(within(card).getByRole("button", { name: /Fly now/ })).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: /Ask Question/ }));
    expect(useAdventureSession.getState().panel).toBe("help");
    expect(
      within(screen.getByRole("article")).getByRole("heading", { name: /Fly a plane/ }),
    ).toBeTruthy();
  });
});

describe("the Help matcher", () => {
  const topic = (q: string) => askHelp(q).best?.id;
  it.each([
    ["how do i get money", "money"],
    ["make cash", "money"],
    ["how can i be rich", "money"],
    ["I need to earn more", "money"],
    ["how do you fly", "fly"],
    ["plane wont go up", "fly"],
    ["how do i flyy a plain", "fly"],
    ["How do I get every plane?", "aircraft-package"],
    ["the plane is locked", "aircraft-package"],
    ["im upside down", "flip"],
    ["I'm flipped over", "flip"],
    ["how do i go fishing", "fishing"],
    ["how do i farm", "farm-start"],
    ["how do i get out of the truck", "get-in-out"],
    ["where do i sell grain", "sell-grain"],
    ["my truck is broken", "repair"],
    ["how do i stop climbing", "climb"],
    ["how do i hunt deer", "hunting"],
    ["paint my truck", "paint"],
    ["how do i use the winch", "winch"],
    ["pull me out of the mud", "winch"],
  ])("%s -> %s", (q, id) => {
    expect(topic(q)).toBe(id);
  });
  it("falls back when nothing matches", () => {
    expect(askHelp("zzqx blorp").best).toBeNull();
    expect(askHelp("   ").best).toBeNull();
  });
  it("offers a few Did you mean topics", () => {
    expect(askHelp("helicopter plane").others.length).toBeGreaterThan(0);
    expect(askHelp("how do i make money").others.length).toBeLessThanOrEqual(3);
  });
  it("never gives away the secret cash codes", () => {
    const text = JSON.stringify(HELP_TOPICS).toLowerCase();
    expect(text).not.toContain("7744");
    expect(text).not.toMatch(/secret|cheat/);
  });
  it("has no em-dash in any answer", () => {
    expect(JSON.stringify(HELP_TOPICS)).not.toContain("—");
  });
});

describe("Help pictures", () => {
  it("shows the real game screenshot once its file loads", async () => {
    const Real = globalThis.Image;
    class LoadingImage {
      onload: (() => void) | null = null;
      set src(_url: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    globalThis.Image = LoadingImage as unknown as typeof Image;
    try {
      render(<AdventureHUD mobile />);
      fireEvent.click(screen.getByRole("button", { name: /Help/ }));
      fireEvent.change(screen.getByRole("textbox", { name: "Ask a question" }), {
        target: { value: "how do i make money" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Ask" }));
      const photo = await screen.findByRole("img", {
        name: "What it looks like: Make money",
      });
      expect((photo as HTMLElement).style.backgroundImage).toContain(
        "/games/four-wheeler-3d/help/money.jpg",
      );
    } finally {
      globalThis.Image = Real;
    }
  });
  it("draws the buttons when there is no screenshot", () => {
    render(<AdventureHUD mobile />);
    fireEvent.click(screen.getByRole("button", { name: /Help/ }));
    fireEvent.click(screen.getByRole("button", { name: "How do I go fishing?" }));
    expect(screen.getByRole("img", { name: "Picture: Go fishing" })).toBeTruthy();
  });
});

describe("the buy card at a locked plane", () => {
  const offer = (money: number) => {
    useFourWheeler3dStore.setState((st) => ({
      progress: { ...st.progress, money },
    }));
    useHelpState.setState({ aircraftOffer: "starter-plane" });
    render(<AdventureHUD mobile />);
    return screen.getByRole("dialog", {
      name: "Would you like to buy the plane package for $1,000,000?",
    });
  };
  it("offers the package and the plane alone, and buys the plane for $100,000", () => {
    const card = offer(150_000);
    expect(
      within(card).getByRole("button", { name: /You need \$850,000 more/ }),
    ).toBeTruthy();
    expect(within(card).getByText("Or would you like to buy only the plane?")).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: "Accept · $100,000" }));
    const st = useFourWheeler3dStore.getState().progress;
    expect(st.money).toBe(50_000);
    expect(st.adventure.inventory["aircraft-unlock:starter-plane"]).toBe(1);
    expect(screen.getByRole("dialog", { name: "Your plane is ready!" })).toBeTruthy();
  });
  it("buys the whole package from the plane", () => {
    const card = offer(1_000_000);
    fireEvent.click(
      within(card).getByRole("button", { name: "✈️ Buy the plane package · $1,000,000" }),
    );
    expect(useFourWheeler3dStore.getState().progress.adventure.aircraftOwned).toBe(true);
    expect(screen.getByRole("dialog", { name: "Your aircraft are ready!" })).toBeTruthy();
  });
  it("points a kid without the cash at Help, and No thanks closes it", () => {
    const card = offer(10);
    expect(within(card).getByRole("button", { name: /How do I get money/ })).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: "No thanks" }));
    expect(useHelpState.getState().aircraftOffer).toBeNull();
  });
});
