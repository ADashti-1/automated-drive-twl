# Robot Arena Architecture

## Current milestone

The project delivers an offline Android-first builder milestone. Unity creates the runtime scene programmatically so `Scenes/Main.unity` remains deliberately empty and portable. The builder is functional: it loads component data from JSON, adds snap-positioned primitives, maintains a versioned blueprint, computes validation/statistics, saves locally, and can apply calculated drive force in a simple test arena.

## Layers

| Layer | Responsibility |
|---|---|
| `Core` | Component definitions, catalog loading, versioned blueprints, persistence interfaces, validation and statistics. |
| `Builder` | Placement, automatic structural/power connections, runtime component views, touch selection. |
| `Simulation` | Test-arena rigid body and drive-force application. This is intentionally a simple local test, not deterministic multiplayer physics. |
| `UI` | Five-destination mobile UI and builder actions. |
| `Tests` | Unity edit-mode tests that exercise the same validation engine used at runtime. |

## Data and safety

`Resources/component-library.json` is the initial 22-item data library. It is converted into runtime `ComponentDefinition` ScriptableObjects, so data can later move to authored asset bundles or Addressables without changing gameplay logic. Robot blueprints contain IDs, transforms, and typed connections only; they do not carry executable code.

`PlayerPrefsBlueprintRepository` provides offline persistence. `IOnlineRobotRepository` and `ILocalMultiplayerService` are intentionally empty seams until Firebase credentials and an Android BLE plugin are supplied. The app does not present either feature as working.

## Android and external dependencies

- Unity 6.0.43f1 (or a compatible Unity 6 editor)
- Universal Render Pipeline package 17.0.3
- Input System 1.11.2
- UGUI 2.0.0
- Unity Test Framework 1.4.5

Firebase requires a Firebase Android app registration, `google-services.json`, Authentication/Firestore/Storage configuration, and server-side Cloud Functions. BLE requires Android permission configuration plus a native plugin implementation and testing on two physical Android devices. Neither is included or claimed complete.

## Known engineering boundaries

Drive calculations are estimates, not CAD or finite-element analysis. The timestamp-less physics test is local only and not appropriate for rankings. The UI is runtime-generated for a low-friction first milestone; production art, URP renderer assets, Addressables, component prefabs, accessibility pass, audio, and landscape builder layout are planned follow-up work.
