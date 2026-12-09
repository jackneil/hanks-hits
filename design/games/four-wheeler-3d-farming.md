# Hank County Farming (Farming Simulator 25 style) Design Document

## Overview
Hank asked to make Hank County "as much like Farming Simulator 25 as possible":
upgrades, lots of farm vehicles, colors, repairs, "all that stuff", and to delete
nothing. This adds a real farming career on top of the existing open world:
buy fields, work them with tractors and implements, grow crops through stages,
harvest with a combine, haul grain in trailers, sell it at a grain elevator whose
prices move every day, and keep the fleet running with wear, damage, repairs and
repaints. Everything else in Hank County (hunting, fishing, lumber, races, land
plots, the hub) stays exactly as it is.

## What FS25 does (research, 2026-10)
- Field cycle: cultivate (or plow every few harvests) -> fertilize -> sow ->
  (optional roll / weed) -> crop grows through visible stages -> harvest with a
  combine + crop-matching header -> unload into a trailer -> sell or store.
  Plowing and fertilizer each add yield; skipping them lowers it.
- Crops: wheat, barley, oat, canola, sunflower, soybeans, corn, sorghum,
  potatoes, sugar beet, sugarcane, cotton, grass, plus FS25's new rice,
  long-grain rice, spinach, peas, green beans, carrots, parsnips, red beet.
- Equipment by category: tractors (small / mid / large HP tiers), combines,
  headers, plows, cultivators, seeders/planters, sprayers, fertilizer spreaders,
  rollers, mowers, balers, tippers / grain trailers, specialty harvesters.
- Economy: fields are bought, sell points pay a price per liter that changes
  daily, contracts (missions) pay for doing other farms' field work.
- Maintenance: machines collect damage (faster during field work) and paint wear;
  damage slows and weakens them; repair at the workshop costs more the more
  damaged it is; repaint is cosmetic; damage lowers resale value.
- Shop configurations: color, tires, engine, plus brand variants.

## Core Loop
Buy a field -> hitch the right tool to a tractor -> drive over the field to work
it (the ground visibly changes) -> sow seed -> wait a few game days while it
grows -> drive the combine over it -> haul the grain -> sell at the elevator when
the price is good -> spend on bigger machines, more fields, upgrades, repairs.

## Progression System
- Fields: 8 purchasable fields of increasing size and price near the farm.
- Machines in tiers: small tractor (existing) -> mid tractor -> big tractor;
  small and big combines; wider implements work faster.
- Crops pay differently; some need special harvesters (later phase).
- Yield bonuses for plowing + fertilizing teach "doing it right pays".

## Engagement Hooks
- Visible change: cultivated stripes, sown rows, crops growing taller each day,
  golden ripe fields. Kids love watching the world respond to their work.
- Price board that moves daily: "sell now or wait?" decisions.
- Big machines and upgrades as aspirational purchases.
- Contracts give quick money for a short job (phase 2).

## Features (Priority Order)
1. MVP (wave 1, parallel):
   - Fields + crops + growth + harvest + grain storage + elevator selling
     (lib/fields.ts, lib/crops.ts, components/Fields.tsx).
   - Farm equipment dealer, new machines and implements with models
     (catalog, vehicles.ts tuning rows, models).
   - Wear, damage, repair, repaint (Vehicle.tsx effects, repair UI).
2. Wave 2: contracts board, baling straw/grass, more crops with special
   harvesters (potato, sugar beet, cotton), production (bakery: wheat to flour
   to bread; dairy: milk to cheese), hired AI helper that works a field.
3. Nice to have: weather hits crops (hail), seasons calendar, precision farming.

## Shared contract between helpers (ids, so work can run in parallel)
- New land vehicle ids (tuning rows in lib/vehicles.ts, offers at the new
  `farmDealer` store): `midtractor`, `bigtractor`, `combine`, `bigcombine`.
- New implement ids (trailer-like fleet entries hitched with the existing hitch):
  `cultivator`, `farmplow`, `seeder`, `fertilizer`, `roller`, `graintrailer`.
  (The existing snow `plow` and grass `mower` stay as they are.)
- Combines are self-propelled: driving a combine over a ripe field harvests it.
- Grain lives on a fleet vehicle as `grainLoad` (liters) + `grainType` (crop id)
  for combines and grain trailers; the farm silo is `adventure.silo`.
- Machine condition lives on every fleet vehicle as `damage` 0..1,
  `wear` 0..1 (paint) and `hours` (operating hours).

## Technical Approach
- Fields are rectangles on flat-ish open ground south and west of the hub,
  clear of roads, mud pits, the lake and the animal field (tested like mud pits).
  Each field is a grid of cells (about 4 m); each cell stores a small state code
  (stubble, cultivated, plowed, sown, growth stage, ripe, harvested) plus
  fertilized/plowed bits, persisted compactly per field (bounded).
- Work happens in a lightweight `useFrame` watcher that reads the active ride,
  its hitched implement and the player position; no edits to the physics loop.
- Crop rendering: one InstancedMesh per field per crop look, scaled by stage.
- Economy uses existing money/store helpers; prices are a pure function of
  (crop, game day) so tests can pin them.

## Child-Friendly Design
- Big clear prompts: "Buy Field 3 · $12,000", "Hitch a seeder to sow wheat".
- Forgiving: wrong tool just shows a friendly hint, crops never die, machines
  never break down completely (damage caps at slowing you, not stopping you).
- Hints teach the order: "Cultivate first, then sow!"
- Everything works by tap on phones (E button is the touch control).
