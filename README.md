# Computer Graphics - Exercise 6 - Interactive Bowling Game

## Group Members
**MANDATORY: Full names of all group members:**
- maya ben harush
- lihi kravel

## How to Run
1. Make sure [Node.js](https://nodejs.org/) is installed
2. Open a terminal in this project folder
3. Install dependencies (first time only):
   ```bash
   npm install
   ```
4. Start the server:
   ```bash
   node index.js
   ```
5. Open http://localhost:8000 in your web browser

## Implementation Summary (HW06)
Built on the complete HW05 bowling alley scene (`src/hw6.js`), with all interactive game systems:

| Component | Details |
|-----------|---------|
| **Aiming & controls** | Arrow keys move/aim the ball on the approach; state machine: aiming → power → rolling → resolving |
| **Power meter** | Oscillating on-screen bar; Space to start, Space again to lock power and release |
| **Ball physics** | Hand-written velocity integration with delta time, friction, optional hook from spin (↑/↓) |
| **Gutter detection** | Ball leaves lane edges → drops into gutter, scores 0 pins |
| **Pin collision** | Sphere vs cylinder hit test; knocked pins topple with rotation animation |
| **Pin propagation** | Falling pins can knock neighbouring standing pins |
| **Scoring** | Full 10-frame bowling: strikes (X), spares (/), open frames, running cumulative total |
| **Game flow** | End-of-roll detection, frame advancement, pin reset, 10th-frame bonus rolls, game-over state |
| **Camera** | Orbit toggle (O), six preset views (bonus from HW05), orbit disabled while ball rolls |

## Control Scheme
| Key | Action |
|-----|--------|
| **← / →** | Move and aim the ball along the approach |
| **↑ / ↓** | Adjust hook / spin (curve while rolling) |
| **Space** | Start power meter → press again to lock & release ball |
| **R** | Reset pins and start a new game |
| **O** | Toggle orbit camera |
| **Mouse** | Rotate/zoom view (when orbit ON and ball not rolling) |

## HW05 Infrastructure (carried forward)
- Lane with foul line, approach dots, arrows, gutters, pin deck
- 10 pins in regulation triangular formation
- Glossy bowling ball with finger holes
- Ball return machine, seating area, procedural wood textures
- Scorecard and controls UI panels

## Additional Features (Bonus)
- Ball hook / curve driven by spin input (↑/↓)
- Lane oil pattern (center oil = stronger hook; visible shiny strip on lane)
- Follow-the-ball camera + 6 camera presets (bowler, aim, overhead, pins, side, wide)
- Pinsetter sweeper animation between frames
- Sound effects: roll, pin hit, strike, gutter (Web Audio API)
- Ball return machine, seating area, procedural wood textures (from HW05)

## Known Issues / Limitations
- Pin collision uses simplified cylinder bounds, not exact mesh geometry
- Sounds are simple synthesized tones (no external audio files)
- No two-player mode
- Gameplay video/GIF must be recorded manually before submission

## External Assets
- [Three.js r128](https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js) (CDN)
- `OrbitControls.js` (provided starter code)

## Complete Instructions
See `instract/hw06Graphics2026/bowling_exercise_instructions.html` for full grading criteria and submission requirements.

## Submission Checklist
- [x] Group member names above
- [ ] Record gameplay video/GIF: aiming, roll, gutter ball, scorecard updates (strike/spare)
- [ ] Take screenshots: aiming, roll in progress, scorecard
- [ ] Push to public GitHub or submit zip file

**Due Date:** June 26, 2026, 23:59
