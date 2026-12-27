# Robot Arena Roadmap

## Completed: foundation and builder milestone

- Unity 6 project structure and package manifest
- Offline five-tab navigation
- Data-driven library of 22 robot components
- Versioned local blueprint save/load
- Snapped component placement and basic touch selection
- Structural and electrical validation
- Live mass, current, runtime, torque, speed, stability, and cost calculations
- Simple rigid-body test arena
- Automated validation tests

## Next: builder interaction and simulation depth

1. Replace button placement with drag, rotate, duplicate, delete, undo/redo, and explicit wire-mode interactions.
2. Add authored prefabs, connection-point assets, collision validation, line-rendered wires, and URP mobile materials.
3. Build wheel colliders, suspension, modular damage, sumo rules, checkpoints, scoring, replay records, and AI.
4. Add JSON schema migration, component unlocks, challenge restrictions, and complete edit/play mode test coverage.

## External integration phase

1. Add Firebase adapters behind the existing interfaces and configure Cloud Functions for blueprint validation and ranking verification.
2. Add a real Android BLE plugin with permissions, discovery, advertising, reconnection, blueprint exchange, and a two-device test matrix.
3. Only mark Bluetooth/online modes available after on-device integration testing.
