# Computer Graphics - Exercise 5 - WebGL Bowling Alley

## Group Members
**MANDATORY: Add the full names of all group members here:**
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

## Implementation Summary (HW05)
All required static infrastructure is implemented in `src/hw5.js`:

| Component | Details |
|-----------|---------|
| **Bowling lane** | 60×3.5 units, maple wood (`MeshPhongMaterial`), glossy finish |
| **Approach area** | 15 units behind foul line, darker wood shade |
| **Foul line** | Red line across full lane width at Z=0 |
| **Approach dots** | Two rows (Z=4, Z=8), three dots per row |
| **Lane arrows** | Five targeting arrows at Z=-15 (15 units from foul line) |
| **Gutters** | Recessed channels on both sides, full lane + approach length |
| **Pin deck** | Distinct surface behind the pins |
| **Bowling pins** | 10 pins via `LatheGeometry`, white body, red neck stripe, exact positions from assignment |
| **Bowling ball** | Radius 0.45, glossy blue material, three embedded finger holes, on approach at Z=10 |
| **Camera** | Bowler view (0, 5, 12) looking down the lane; orbit toggle with **O** key |
| **Lighting** | Ambient + directional light with soft shadow maps |
| **UI** | Scorecard panel (10-frame layout) and controls panel in `index.html` |

## Controls (HW05)
- **O** — Toggle orbit camera (ON/OFF shown in controls panel)
- **Mouse drag** — Rotate view (when orbit is ON)
- **Scroll** — Zoom

## Additional Features (Bonus)
- Realistic procedural wood plank textures (seams, grain, varnish sheen)
- Deep open-ended semicircular gutters along full lane
- Improved realistic bowling pin profile (`LatheGeometry`)
- Ball return machine/track (lift at pin end, return rail, ball rack at approach)
- Seating area behind approach (bench, chairs, carpet)
- Six preset camera views with UI buttons (Bowler, Overhead, Pin End, Side, Ball Close-up, Wide Lane)

## Known Issues / Limitations
- Finger holes are visual cylinders on the ball surface, not boolean cutouts
- No physics, scoring logic, or interactive bowling (reserved for HW06)
- Screenshots must be taken manually before submission

## External Assets
- [Three.js r128](https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js) (CDN)
- `OrbitControls.js` (provided starter code)

## Complete Instructions
See `bowling_exercise_instructions.html` for full grading criteria and submission requirements.

## Submission Checklist
- [ ] Add group member names above
- [ ] Take screenshots: overall lane, pin close-up, ball on approach, camera controls demo
- [ ] Push to public GitHub or submit zip file

**Due Date:** June 5, 2026, 23:59
