# Four-Wheeler 3D: FS25-Style Harvesting, Mower Switch and Meadow Grass

Research note for Hank's asks: "There should be a button that says 'Start Harvesting' on either harvester, and make the harvesting work just like Farming Simulator 25", "make the grass thicker", and the pull-behind mower's on/off switch. We can't play the game, so this is built from the official Farming Simulator Academy tutorials, the community wiki, the patch notes and player write-ups. Everything we draw is our own art, our own names and our own badges. There are no FS25 or real-brand logos or trademarks, and no copied assets.

## Sources read (firecrawl)
- Farming Simulator Academy, "[Crops 101] How To Sow & Harvest Wheat" (farming-simulator.com news 619): "attach the grain header... **Lower and activate it, then harvest row by row. Unload into a trailer whenever the grain tank gets full.** If you also want straw, activate the straw swath before harvesting. The combine will leave a straw swath behind on the field."
- The same series on oat (news 632): straw swath is a toggle on the combine.
- farmingsimulator.wiki.gg, "Headers / Farming Simulator 25": every grain and corn header lists a **work speed of 10 kph** (4.5 to 9 m widths).
- r/farmingsimulator, "Getting the harvest from the combine harvester": the trailer approaches **from behind and slightly to the side, under the extended pipe**. The pipe has to be swung out before anything flows.
- The FS25 changelog: "Improved visibility of swaths (straw, grass/hay) in the distance", "Improved color of cut grass foliage LOD", "Fixed grass having full yield when cut despite not being fully grown". Swaths and windrows are a visible, deliberate part of the look.
- Crop-stage guides (fs25planet "Crop Type Menu", Facebook "FS25 growth stages"): germination → seedling → vegetative → mature (ripe) → harvested stubble, then stubble tillage.
- ModHub "Auto Enable Straw Swath" and "RealisticHarvesting": the straw swath toggle and the header speed governor (about 6-10 km/h) are core feel.
- Gameplay videos of mowing, windrowing and baling grass: the mower drops a windrow, and the meadow shows a clear short cut stubble against the uncut grass.

## Mechanics we copy
| FS25 | Ours |
|---|---|
| Lower and turn on the header | **"🌾 Start Harvesting"** (V key): the reel drops and spins and the threshing hum starts. While on, the button reads **"🛑 Stop Harvesting"**. Off by default; off when you hop off or change rides. |
| Cut only ripe crop | Only RIPE cells are cut. Growing or empty ground cuts nothing. |
| Header work speed 10 km/h | Above about 10 km/h nothing is cut, with the hint "Slow down to harvest! Headers cut at 10 km/h or slower. 🐢" |
| Grain tank fills | A HUD meter: **"Grain tank 63%"**. When full: **"Tank full! Unload into a trailer."** and the header stops cutting. |
| Pipe swings out, trailer under it | **"⬇️ Unload grain"** (Y key): the pipe swings out on the LEFT. If a crop trailer is under the spout, a golden kernel stream pours into it (about 900 L/s). Otherwise: "Drive beside a trailer to unload." The target is any trailer in the farm store's crop contract (`isCropTrailer` and `acceptsCrop`, with room left and empty or the same crop), never one hard-coded type. |
| Straw swath out the back | A straw windrow is laid behind the combine as it cuts (instanced mounds, about a third of the header wide). |
| Stubble after the cut | Cut cells become HARVESTED stubble (the existing field state and stubble colour). The crop disappears from the cut width, so the cut edge stays crisp. |
| Dust and chaff | A dust cloud billows behind the header while cutting. |
| Grass mowing → windrow | The pull-behind mower leaves a green grass windrow behind it plus short stubble in the meadow. |

## Visual traits we copy
- **Meadow grass**: dense and lush, with varied height (some taller tufts) and colour going from fresh green to sun-bleached yellow tips. It has a darker base for depth, wind sway at the tips (not the roots) and soft clumps. It uses two instanced LOD rings: dense within 12 m and wider within 28 m, each fading out at its edge.
- **Mowed grass**: clearly short against the uncut grass (the mowed stripes keep about a third of the height).
- **Crops**: dense, waving rows of stalks with golden heads (the existing cropGeometry with wind sway), and a crisp edge where the header passed.
- **Our machines**: our own lime-and-yellow Combine Harvester and cream-and-red Mega Combine, with no brand names. The reel, pipe and grain heap are animated.

## Not copied
- No logos, brand names, UI art, sounds or textures from the game.
- No full chopper/swath toggle UI yet. The combine always drops a straw swath, which keeps it simple for kids.

## Performance rules
- Grass: 2 draw calls (two rings). About 320k grass vertices on desktop and about 145k on phones. Measured FPS and draw calls before and after are in the agent report.
- Swaths: one instanced draw call, capped at 700 pieces. Dust: one instanced draw call that is only visible while cutting.
