import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/shared/components/ReadAloudButton", () => ({
  ReadAloudButton: () => null,
}));

import { StartScreen } from "../components/StartScreen";
import { PinPad, NAME_WARNING, NO_BAD_WORDS } from "../components/multiplayer/PlayChoice";
import { MultiplayerHud } from "../components/multiplayer/MultiplayerHud";
import { useFourWheeler3dStore } from "../lib/store";
import { handleServerMessage, showAlert, stopMultiplayer, useMultiplayerStore } from "../multiplayer/session";
import { useState } from "react";

const rot = (s: string) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));

afterEach(() => {
  stopMultiplayer();
  useFourWheeler3dStore.setState({ hasStarted: false });
});

/** Hank: the three choices appear when you tap Start, before the world starts. */
function openChoices() {
  render(<StartScreen />);
  expect(screen.queryByRole("button", { name: /Play with friends/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "▶ Play!" }));
  expect(useFourWheeler3dStore.getState().hasStarted).toBe(false);
}

describe("three ways to play", () => {
  it("shows the three big choices after tapping Start", () => {
    openChoices();
    expect(screen.getByRole("button", { name: /Play by myself/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Play with friends/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Play with everybody/ })).toBeInTheDocument();
  });

  it("Play by myself starts the game with no networking at all", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    openChoices();
    fireEvent.click(screen.getByRole("button", { name: /Play by myself/ }));
    expect(useFourWheeler3dStore.getState().hasStarted).toBe(true);
    expect(useMultiplayerStore.getState().status).toBe("off");
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("friends: start a new game or join with a PIN, with the nickname warning", () => {
    openChoices();
    fireEvent.click(screen.getByRole("button", { name: /Play with friends/ }));
    expect(screen.getByText(NAME_WARNING)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start a new game/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Join with a PIN/ }));
    expect(screen.getByRole("button", { name: "5" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Join!/ })).toBeDisabled();
  });

  it("everybody: tells the kid what other players can see", () => {
    openChoices();
    fireEvent.click(screen.getByRole("button", { name: /Play with everybody/ }));
    expect(screen.getByText(/Other players can see your character/)).toBeInTheDocument();
    expect(screen.getByText(NAME_WARNING)).toBeInTheDocument();
  });

  it("deletes a bad word from the nickname as it is typed, with a gentle note", () => {
    openChoices();
    fireEvent.click(screen.getByRole("button", { name: /Play with friends/ }));
    const box = screen.getByLabelText(NAME_WARNING) as HTMLInputElement;
    fireEvent.change(box, { target: { value: `Cool ${rot("shpx")}` } });
    expect(box.value).toBe("Cool ");
    expect(screen.getByText(NO_BAD_WORDS)).toBeInTheDocument();
    fireEvent.change(box, { target: { value: "Kid@home!!" } });
    expect(box.value).toBe("Kidhome");
  });

  it("says let's pick a different one for a nickname that is not allowed", () => {
    openChoices();
    fireEvent.click(screen.getByRole("button", { name: /Play with friends/ }));
    const box = screen.getByLabelText(NAME_WARNING) as HTMLInputElement;
    fireEvent.change(box, { target: { value: "Maple Street" } });
    fireEvent.click(screen.getByRole("button", { name: /Start a new game/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Let's pick a different one!");
    expect(useMultiplayerStore.getState().status).toBe("off");
    // Picking another name clears the note.
    fireEvent.click(screen.getAllByRole("button").find((b) => b.classList.contains("fw-mp-chip"))!);
    expect(screen.queryByText(/Let's pick a different one/)).not.toBeInTheDocument();
  });
});

describe("the PIN pad", () => {
  function Harness() {
    const [pin, setPin] = useState("");
    return (
      <>
        <PinPad value={pin} onChange={setPin} />
        <output data-testid="pin">{pin}</output>
      </>
    );
  }

  it("accepts digits only, six at most, with a delete key", () => {
    render(<Harness />);
    for (const k of ["4", "8", "2", "9", "1", "3", "7"]) fireEvent.click(screen.getByRole("button", { name: k }));
    expect(screen.getByTestId("pin")).toHaveTextContent("482913");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByTestId("pin")).toHaveTextContent("48291");
    fireEvent.change(screen.getByLabelText("Type the PIN"), { target: { value: "12ab-3x4!56789" } });
    expect(screen.getByTestId("pin")).toHaveTextContent("123456");
  });
});

describe("in the game", () => {
  it("shows the PIN big at the top left, with Share and Leave game", () => {
    act(() => {
      handleServerMessage({ t: "hi", id: "meeeeeeeee", room: "friends", pin: "482913", freeChat: true, name: "Speedy Moose 42", players: [] }, 0);
    });
    const { container } = render(<MultiplayerHud onHint={() => {}} />);
    const pin = screen.getByTestId("fw-mp-pin");
    expect(pin).toHaveTextContent("482 913");
    // Top left: inside the top-left block, which is the first thing in the HUD.
    expect(pin.closest(".fw-mp-top")).toBe(container.querySelector(".fw-mp-hud > .fw-mp-top"));
    expect(screen.getByRole("button", { name: /Share/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Leave game/ })).toBeInTheDocument();
  });

  it("shows the do-not-shoot message big in the middle", () => {
    act(() => {
      handleServerMessage({ t: "hi", id: "meeeeeeeee", room: "everybody", pin: null, freeChat: true, name: "Me", players: [] }, 0);
      showAlert("🛑 Do not shoot other people.");
    });
    render(<MultiplayerHud onHint={() => {}} />);
    expect(screen.getByRole("alert")).toHaveTextContent("🛑 Do not shoot other people.");
  });

  it("Leave game goes back to playing alone", () => {
    const hints: string[] = [];
    act(() => {
      handleServerMessage({ t: "hi", id: "meeeeeeeee", room: "everybody", pin: null, freeChat: true, name: "Me", players: [] }, 0);
    });
    render(<MultiplayerHud onHint={(t) => hints.push(t)} />);
    fireEvent.click(screen.getByRole("button", { name: /Leave game/ }));
    expect(useMultiplayerStore.getState().status).toBe("off");
    expect(hints[0]).toMatch(/playing by yourself/);
  });

  it("deletes bad words in the chat box as they are typed", () => {
    act(() => {
      handleServerMessage({ t: "hi", id: "meeeeeeeee", room: "friends", pin: "111111", freeChat: true, name: "Me", players: [] }, 0);
    });
    render(<MultiplayerHud onHint={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Open chat" }));
    const box = screen.getByLabelText("Type a message") as HTMLInputElement;
    fireEvent.change(box, { target: { value: `nice ${rot("fuvg")} jump` } });
    expect(box.value).toBe("nice jump");
    expect(screen.getByText(NO_BAD_WORDS)).toBeInTheDocument();
  });

  it("keeps personal info on the device: a blocked line only the sender sees", () => {
    act(() => {
      handleServerMessage({ t: "hi", id: "meeeeeeeee", room: "friends", pin: "111111", freeChat: true, name: "Me", players: [] }, 0);
    });
    render(<MultiplayerHud onHint={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Open chat" }));
    fireEvent.change(screen.getByLabelText("Type a message"), { target: { value: "where do you live" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(screen.getByText(/That message isn't allowed/)).toBeInTheDocument();
    expect((screen.getByLabelText("Type a message") as HTMLInputElement).value).toBe("");
  });

  it("offers quick chat and the four emotes in every room; typed chat only when allowed", () => {
    act(() => {
      handleServerMessage({ t: "hi", id: "meeeeeeeee", room: "everybody", pin: null, freeChat: false, name: "Me", players: [{ id: "otherrrrrr", name: "Happy Otter 7", r: "atv", p: "#ff0000" }] }, 0);
    });
    render(<MultiplayerHud onHint={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Open chat" }));
    expect(screen.queryByLabelText("Type a message")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Race me! 🏁" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Emote / })).toHaveLength(4);
    expect(screen.getByRole("button", { name: "🔇 Mute" })).toBeInTheDocument();
  });
});
