import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

import { PhonePanel } from "../components/ui/PhonePanel";
import {
  phoneBattery,
  phoneTime,
  PHONE_DOCK,
  PHONE_ICON_STYLE,
} from "../components/ui/phone/PhoneChrome";
import { PHONE_APPS } from "../lib/catalog";
import { useFourWheeler3dStore, defaultProgress } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";

describe("the phone home screen and app shell", () => {
  beforeEach(() => {
    cleanup();
    useAdventureSession.getState().reset();
    useFourWheeler3dStore.setState({
      progress: { ...defaultProgress },
      clock: 14.5,
    });
  });

  it("shows the game clock, signal, Wi-Fi and battery in the status bar", () => {
    render(<PhonePanel />);
    expect(screen.getAllByText("2:30").length).toBeGreaterThan(0);
    expect(screen.getByRole("img", { name: "Full phone signal" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Wi-Fi connected" })).toBeTruthy();
    expect(screen.getByRole("img", { name: /Battery \d+ percent/ })).toBeTruthy();
  });

  it("puts every app on the home screen or dock, each with a styled icon", () => {
    render(<PhonePanel />);
    for (const app of PHONE_APPS) {
      // The Tesla app only shows up once you own a Tesla (teslaApp.test.ts).
      if (app.id === "tesla") {
        expect(document.querySelector(`[data-phone-app="tesla"]`)).toBeNull();
        expect(PHONE_ICON_STYLE[app.id]).toBeTruthy();
        continue;
      }
      expect(document.querySelector(`[data-phone-app="${app.id}"]`)).toBeTruthy();
      expect(PHONE_ICON_STYLE[app.id]).toBeTruthy();
    }
    const dock = screen.getByRole("navigation", { name: "Favorite apps" });
    expect(dock.querySelectorAll("[data-phone-app]").length).toBe(
      PHONE_DOCK.length,
    );
    // The helper errand box still lives on the home screen.
    expect(screen.getByRole("button", { name: "Ask helper" })).toBeTruthy();
  });

  it("opens an app full screen and goes back home with the button or the home bar", () => {
    render(<PhonePanel />);
    fireEvent.click(screen.getByRole("button", { name: "Calculator" }));
    expect(useAdventureSession.getState().phoneApp).toBe("calculator");
    expect(screen.getByRole("region", { name: "Calculator app" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "7" }));
    expect(screen.getByText("7", { selector: "output" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Go to the home screen" }));
    expect(useAdventureSession.getState().phoneApp).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Weather" }));
    fireEvent.click(screen.getByRole("button", { name: /Home/ }));
    expect(useAdventureSession.getState().phoneApp).toBeNull();
  });

  it("formats phone time like a real status bar and keeps the battery sane", () => {
    expect(phoneTime(0)).toBe("12:00");
    expect(phoneTime(9.25)).toBe("9:15");
    expect(phoneTime(23.99)).toBe("11:59");
    for (const hour of [0, 6, 12, 18, 23.9]) {
      const level = phoneBattery(hour);
      expect(level).toBeGreaterThanOrEqual(18);
      expect(level).toBeLessThanOrEqual(100);
    }
  });
});
