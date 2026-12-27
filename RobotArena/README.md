# Robot Arena

An offline Unity 6 robot-builder milestone. It is separate from the Apps Script project at the repository root.

## Open and run

1. Install Unity Hub and Unity `6000.0.43f1` with Android Build Support.
2. Add the `RobotArena` folder to Unity Hub and open it.
3. Open `Assets/RobotArena/Scenes/Main.unity` and press Play.
4. In the Game view, use **BUILD**, add a chassis, wheels, motors, battery, and motor driver, then press **Test**.

The builder saves its current blueprint locally with PlayerPrefs. **Discover**, online profiles, Firebase, and BLE multiplayer deliberately state that they are unavailable: no credentials, native Bluetooth implementation, or device test has been supplied.

## Tests

In Unity, open **Window > General > Test Runner > EditMode** and run `RobotArena.Tests`. The tests cover compatible two-wheel drive, under-voltage, motor-driver overload, and detached components.

## Data

The initial component library is [component-library.json](Assets/RobotArena/Resources/component-library.json). Additive component fields should be versioned; do not accept arbitrary client-defined components for online play.
