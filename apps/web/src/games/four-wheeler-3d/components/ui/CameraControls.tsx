"use client";
import { useAdventureSession } from "../../lib/adventureSession";
import { useFourWheeler3dStore } from "../../lib/store";
import {
  CAMERA_PRESETS,
  DEFAULT_CAMERA_PRESET,
  FIRST_PERSON_PRESET,
  cameraPreset,
  cycleCameraPreset,
} from "../../lib/cameraPresets";
import { HudButton } from "./HudButton";
function choose(index: number) {
  useAdventureSession.setState({ cameraPreset: index });
  // Rider Eyes is the one first-person view, and it owns the helmet-cam setting
  // so every ride (horse included) agrees about it.
  const store = useFourWheeler3dStore.getState(),
    eyesOn = cameraPreset(index).firstPerson;
  if (store.progress.settings.helmetCam !== eyesOn)
    store.updateSettings({ helmetCam: eyesOn });
  useAdventureSession.getState().requestAction("camera:reset");
}
/** One switch: "Rider camera" in settings and the Rider Eyes view are the same thing. */
export function setFirstPerson(on: boolean) {
  choose(on ? FIRST_PERSON_PRESET : DEFAULT_CAMERA_PRESET);
}
export function CameraControls() {
  const index = useAdventureSession((s) => s.cameraPreset),
    helmet = useFourWheeler3dStore((s) => s.progress.settings.helmetCam);
  return (
    <>
      <HudButton
        onPress={() => choose(cycleCameraPreset(index))}
        aria-label={`Camera: ${helmet ? "Rider eyes" : cameraPreset(index).name}. Next view`}
        title="Cycle camera. Drag the world to orbit."
      >
        View <kbd>C</kbd>
      </HudButton>
      <HudButton
        onPress={() =>
          useAdventureSession.getState().requestAction("camera:reset")
        }
        aria-label="Reset camera orbit"
        title="Center camera"
      >
        ↺
      </HudButton>
    </>
  );
}
export function CameraSettings() {
  const index = useAdventureSession((s) => s.cameraPreset);
  return (
    <section>
      <label htmlFor="fw-camera-preset">Camera view</label>
      <select
        id="fw-camera-preset"
        value={index}
        onChange={(e) => choose(Number(e.target.value))}
        style={{ width: "100%" }}
      >
        {CAMERA_PRESETS.map((p, i) => (
          <option key={p.name} value={i}>
            {p.name}
          </option>
        ))}
      </select>
      <p className="fw-muted">
        Drag the open world with a mouse or one finger to orbit. Mouse wheel
        adjusts distance. Driving buttons keep their own gestures.
      </p>
      <button
        onClick={() =>
          useAdventureSession.getState().requestAction("camera:reset")
        }
      >
        Center camera
      </button>
    </section>
  );
}
