# IRON RING — First-Person Pro Wrestling (Three.js WebGPU)

A first-person WWE-style pro-wrestling fighting game built with **Three.js 0.188 WebGPU**, **TSL (Three.js Shading Language)**, procedural PBR textures, dynamic ring physics, and Web Audio synthesis.

## Features
- **Three.js WebGPU + TSL Post-Processing**: Native WebGPU (`WebGPURenderer`) with automatic WebGL2 TSL fallback, HDR spotlight/LED bloom, impact chromatic aberration, damage blood-vignette, and volumetric overhead spotlight beams.
- **Realistic Arena & Dynamic Physics**: Spring-bounce wrestling canvas, 3-tier deformable elastic ring ropes, LED Titantron & ring apron displays, stage pyro sparks, instanced cheering stadium crowd, and popping camera flashbulbs.
- **3 Distinct Wrestlers**: Brock Vance (*Heavyweight Powerhouse*), Rico Vega (*Masked Luchador High-Flyer*), and Kane Mercer (*Technical Striker*) with UV-mapped realistic faces, anatomical torso/limb shading, and dynamic TSL sweat & bruise flushing.
- **Pro-Wrestling Mechanics**: 3-hit strike combos (Jab → Cross → Knife-Edge Chest Chop), Heavy/Running Clotheslines, high guard blocking, timed **Reversals (`F`)**, Collar-and-Elbow **Grapples (`E`)** with Knee Lifts, **Power Body Slams**, and **Irish Whips** off the ropes, **Titan Chokeslam Finisher (`R`)**, and **1–2–3 Referee Pinfalls (`P`)** with an interactive Kickout Timing Bar.

## Controls
| Input | Action |
|---|---|
| `W A S D` | Move / Circle Opponent |
| `Shift` | Sprint / `Shift + A/D` Sidestep Dodge |
| `LMB` or `J` | 3-Hit Combo (Jab → Cross → Knife-Edge Chop) |
| `RMB` or `K` | Heavy Lariat / Running & Rebound Clothesline |
| `E` | Collar & Elbow Grapple → `J` Knee / `K` Body Slam / `E` Irish Whip |
| `Hold Space` or `Q` | High Forearm Guard Block |
| `F` | Timed Reversal Counter |
| `R` | Unleash Finisher at 100% Meter (Titan Chokeslam) |
| `P` | Pin Downed Opponent (1–2–3 Referee Count) |
| `H` | Controls Overlay |

## Local Development
```bash
npm install
npm run dev
npm run build
```
