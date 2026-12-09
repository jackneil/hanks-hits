# Four-Wheeler Adventure 3D: the FS25 Farm Store

## Overview

Hank: "Put all of the same farming stuff in the farming store as Farming Simulator 25 has: every single last tractor, trailer that the wheat or whatever goes in, and all of the things to plant it, the bags with the seeds in it and all that stuff. Not any of the trucks or cars, just the farming stuff."

The Farm Equipment store becomes an FS25-style shop: tabs for every farming category, a real-name model list in each, crop trailers a combine can unload into, and big bags of seed and fertilizer that refill seeders and sprayers. Trucks, cars, bikes and forestry stay out (Hank said farming stuff only).

Research sources (scraped with the Firecrawl CLI, 2026-12-08):

- Farming Simulator Wiki, "All Equipment: Farming Simulator 25": https://farmingsimulator.wiki.gg/wiki/All_Equipment/Farming_Simulator_25 (the shop structure and every model, base game plus DLC, with widths, capacities and horsepower)
- Farming Simulator Wiki, "Objects: Farming Simulator 25": https://farmingsimulator.wiki.gg/wiki/Objects/Farming_Simulator_25 (big bags, pallets, pallet tanks: Seeds Big Bag 1000 L, Solid Fertilizer Big Bag 1000 L, Lime Big Bag 2000 L, Liquid Fertilizer and Herbicide 2000 L tanks)

FS25's farming shop (excluding trucks, cars and forestry) lists about 690 items in about 150 sub-categories. The appendix has every one.

## Core Loop

Buy a field, buy a tractor and a tool in the store, hitch, work the dirt (plow / cultivate / disc / power harrow / subsoil / mulch), fill a seeder from a Seed Big Bag, pick the crop at the field sign, sow, feed it (sprayer / spreader / manure / slurry from a Fertilizer Big Bag, lime from Lime Big Bags), roll it, wait, harvest with a combine, pour into a tipper or grain cart, sell at the elevator or store in the silo. Then buy bigger machines.

## Progression System

Prices follow the existing economy (a medium tractor is $62k to $82k next to the original $65k John Deere 6R 185; tools run $6k to $55k; a 46,000 L tipper is $44k). Small, medium and large tiers cost more and work wider, so money from harvests turns into wider tools and bigger trailers, the FS25 way.

## Engagement Hooks

- Real names a kid recognizes from FS25 (Fendt, John Deere, Case IH, CLAAS, New Holland...), each in its maker's colors with our own drawn badge.
- Collecting: every tab has a cheap, a middle and a dream machine.
- Visible capacity: tippers stand taller the more they hold, and the crop heap fills as you unload.

## Features (Priority Order)

1. Wave 1 (done): every core field-work category with 2 to 11 models, tabs and search, crop trailer data contract, big bag hoppers, tests.
2. Wave 2 (done): 34 more real models from the appendix (tractors, combines, tippers, auger and forage wagons, cultivators, disc harrows, seeders, planters, sprayers, manure and slurry).
3. Next: the rest of the appendix list per category, showroom pieces, per-model looks for tractors (cab and hood shapes).
4. Later, each needs a new farm mechanic first: balers, tedders, windrowers, wrappers and bale trailers (a hay and straw loop), loaders, telehandlers and wheel loaders (a lift and carry loop), weights, root crop and cotton harvesters, separate headers and header trailers (the harvester system), herbicide and weeders (a weed state on fields).

## Technical Approach

- `lib/farmModels.ts`: one pure table of categories, tabs, machine models and tool models (no imports).
- Machines you drive keep the base ride as `FleetVehicle.type` (`tractor`, `midtractor`, `bigtractor`, `combine`, `bigcombine`) and store the model in the new optional `FleetVehicle.model`. Physics, seats, hitching and harvesting are unchanged; the model gives the name (`lib/brands.ts FARM_MODEL_BRANDS`), badges, paint and resale price (`lib/catalog.ts farmModelPrice`). Small tractors get a +14 mph speed upgrade so they are road-ready like FS25's.
- Tools you hitch are their own fleet types, registered in `lib/implements.ts MODEL_SPECS` with work, work width, length, crop capacity and hopper size. Everything that reads `implementSpec()` (field work, parking, grain capacity, trailer length) works with no other change.
- Crop trailer contract: `isCropTrailer(type)`, `acceptsCrop(type, cropId)`, capacity in `implementSpec(type).capacity` (liters, also `grainCapacity(type)`), load in `grainLoad` + `grainType`.
- Big bags (`lib/farmHopper.ts`): Seed and Fertilizer Big Bags are inventory items; an E prompt pours one into a seeder, planter, sprayer, spreader, manure spreader or slurry tanker. The hopper is `grainLoad` (field cells) with `grainType` `hopper-seeds` or `hopper-fertilizer`, so no new save field. Seed from a big bag is universal like FS25's Seeds: the field sign picks the crop. The Lime Big Bag lands as ten lime bags.
- Drawing: `components/models/farmToolParts.ts` holds one parametrized builder per new family (disc harrow, power harrow, subsoiler, mulcher, planter, potato planter, twin-disc spreader, manure spreader, slurry tanker, auger wagon, forage wagon); the original builders in `ImplementModel.tsx` grow with width (plows, rollers, tippers). Geometry is built once per shape and cached.
- Store UI: tabs with counts and a search that looks through every tab, plus a fact line per card (hp, liters, work width, hopper).

## Child-Friendly Design

- Big tabs (48 px tall), short card facts, read-aloud friendly words.
- Forgiving: any tipper takes any crop; a big bag goes in whole; no machine can hurt a growing crop.
- Kid words in search: "grain trailer", "grain cart", "seed", "big bag", "poop" all find the right cards.

## Coverage: FS25 vs this game

| FS25 shop category | FS25 models | In our store |
| --- | --- | --- |
| Drivables > Small Tractors | 27 | 11 (tractorS, incl. JD 5075E) |
| Drivables > Medium Tractors | 25 | 13 (tractorM, incl. JD 6R 185) |
| Drivables > Large Tractors | 29 | 9 (tractorL, incl. Steiger 620) |
| Drivables > Miscellaneous > Groomer | 1 | 0 (not yet) |
| Drivables > Miscellaneous > Item Collector | 1 | 0 (not yet) |
| Drivables > Miscellaneous > Racing Tractor | 1 | 0 (not yet) |
| Loaders > Front Loader Vehicles | 3 | 0 (not yet) |
| Loaders > Front Loaders | 14 | 0 (not yet) |
| Loaders > Front Loader Tools | 18 | 0 (not yet) |
| Loaders > Telehandlers | 7 | 0 (not yet) |
| Loaders > Telehandler Tools | 11 | 0 (not yet) |
| Loaders > Wheel Loaders | 4 | 0 (not yet) |
| Loaders > Wheel Loader Tools | 21 | 0 (not yet) |
| Loaders > Skid Steer Loaders | 2 | 0 (not yet) |
| Loaders > Skid Steer Loader Tools | 8 | 0 (not yet) |
| Loaders > Forklifts | 2 | 0 (not yet) |
| Trailers > Tippers > Basic Trailers | 18 | 11 (incl. Grain Trailer) |
| Trailers > Tippers > Hooklift Containers | 4 | 0 (not yet) |
| Trailers > Auger Wagons > Overloading | 1 | 0 (not yet) |
| Trailers > Auger Wagons > Basic | 11 | 6 |
| Trailers > Auger Wagons > Semi-Trailers | 1 | 0 (not yet) |
| Trailers > Changing System > Carrier Trailer | 1 | 0 (not yet) |
| Trailers > Changing System > Tipper Body | 1 | 0 (not yet) |
| Trailers > Changing System > Forage Transport Body | 1 | 0 (not yet) |
| Trailers > Changing System > Auger Wagon Body | 1 | 0 (not yet) |
| Trailers > Changing System > Slurry Tanker | 1 | 0 (not yet) |
| Trailers > Flatbed Trailers > Flatbed Trailers | 2 | 0 (not yet) |
| Trailers > Flatbed Trailers > Flatbed Semi-Trailers | 1 | 0 (not yet) |
| Trailers > Low Loaders > Low Loader Trailers | 2 | 0 (not yet) |
| Trailers > Low Loaders > Low Loader Semi-Trailers | 3 | 0 (not yet) |
| Trailers > Semi-Trailers > Transport | 5 | 0 (not yet) |
| Trailers > Semi-Trailers > Auger Wagon | 1 | 0 (not yet) |
| Trailers > Semi-Trailers > Low Loaders | 3 | 0 (not yet) |
| Trailers > Semi-Trailers > Wood Transport | 1 | 0 (not yet) |
| Trailers > Semi-Trailers > Curtain Semi-Trailer | 1 | 0 (not yet) |
| Trailers > Semi-Trailers > Container Carrier | 1 | 0 (not yet) |
| Soil Cultivation > Plows | 6 | 6 (incl. Farm Plow) |
| Soil Cultivation > Cultivators | 15 | 9 (incl. Cultivator) |
| Soil Cultivation > Disc Harrows | 11 | 7 |
| Soil Cultivation > Power Harrows | 6 | 4 |
| Soil Cultivation > Subsoilers > Basic | 5 | 4 |
| Soil Cultivation > Subsoilers > Grape | 1 | 0 (not yet) |
| Soil Cultivation > Mulchers > Basic | 7 | 3 |
| Soil Cultivation > Mulchers > Grape | 1 | 0 (not yet) |
| Soil Cultivation > Spaders | 1 | 0 (not yet) |
| Soil Cultivation > Rock Pickers | 1 | 0 (not yet) |
| Seeding > Seeders | 24 | 9 (incl. Seeder) |
| Seeding > Planters | 15 | 5 |
| Seeding > Seed Tanks | 7 | 0 (not yet) |
| Yield Improvements > Sprayers > Front Tanks | 1 | 0 (not yet) |
| Yield Improvements > Sprayers > Tractor-pulled | 7 | 5 (incl. Fertilizer Sprayer) |
| Yield Improvements > Sprayers > Self-Propelled | 8 | 0 (not yet) |
| Yield Improvements > Manure Spreaders | 6 | 3 |
| Yield Improvements > Fertilizer Spreaders | 10 | 3 |
| Yield Improvements > Slurry Tankers > Trailed | 7 | 3 |
| Yield Improvements > Slurry Tankers > Self-Propelled | 4 | 0 (not yet) |
| Yield Improvements > Slurry Tankers > Body swap system modules | 1 | 0 (not yet) |
| Yield Improvements > Slurry Tools | 13 | 0 (not yet) |
| Yield Improvements > Slurry Transport | 5 | 0 (not yet) |
| Yield Improvements > Weeders | 5 | 0 (not yet) |
| Yield Improvements > Rollers | 2 | 3 (incl. Field Roller) |
| Combine Harvesting > Harvesters | 13 | 12 (incl. S790, Lexion 8900) |
| Combine Harvesting > Grain Headers | 18 | 0 (not yet) |
| Combine Harvesting > Corn Headers | 8 | 0 (not yet) |
| Combine Harvesting > Special Headers > Sunflower Headers | 1 | 0 (not yet) |
| Combine Harvesting > Special Headers > Sorghum Headers | 1 | 0 (not yet) |
| Combine Harvesting > Special Headers > Pickup Headers | 1 | 0 (not yet) |
| Combine Harvesting > Header Trailers | 8 | 0 (not yet) |
| Combine Harvesting > Windrower > Windrower itself | 1 | 0 (not yet) |
| Combine Harvesting > Windrower > Windrower Headers | 2 | 0 (not yet) |
| Forage Harvesting > Forage Harvesters > Mounted | 1 | 0 (not yet) |
| Forage Harvesting > Forage Harvesters > Self-Propelled | 5 | 0 (not yet) |
| Forage Harvesting > Headers | 21 | 0 (not yet) |
| Forage Harvesting > Header Trailers | 3 | 0 (not yet) |
| Forage Harvesting > Levelers | 1 | 0 (not yet) |
| Forage Harvesting > Silo Compaction | 1 | 0 (not yet) |
| Grassland > Mowers > Compatible with Tractors | 7 | 4 (Pull-Behind Mower + 3) |
| Grassland > Mowers > Self-Propelled | 1 | 0 (not yet) |
| Grassland > Tedders | 4 | 0 (not yet) |
| Grassland > Windrowers | 10 | 0 (not yet) |
| Grassland > Forage Wagons | 6 | 5 (carry any crop) |
| Grassland > Grassland Care | 1 | 0 (not yet) |
| Baling > Square Balers | 7 | 0 (not yet) |
| Baling > Round Balers > Standard | 8 | 0 (not yet) |
| Baling > Round Balers > With wrapper | 5 | 0 (not yet) |
| Baling > Round Balers > Stationary | 1 | 0 (not yet) |
| Baling > Round Balers > Poplar Baler | 1 | 0 (not yet) |
| Baling > Round Balers > Self-Propelled | 1 | 0 (not yet) |
| Baling > Transport > Flatbed Trailers | 2 | 0 (not yet) |
| Baling > Transport > Automatic Bale Loaders | 4 | 0 (not yet) |
| Baling > Transport > Loader Tools | 3 | 0 (not yet) |
| Baling > Wrappers | 5 | 0 (not yet) |
| Baling > Miscellaneous > BioBaler Front Bumper | 1 | 0 (not yet) |
| Baling > Miscellaneous > Pellet Harvester | 1 | 0 (not yet) |
| Baling > Miscellaneous > Premos Bale Shredder | 1 | 0 (not yet) |
| Root Crops > Beet Harvesters > Haulm Topper | 1 | 0 (not yet) |
| Root Crops > Beet Harvesters > Trailed | 1 | 0 (not yet) |
| Root Crops > Beet Harvesters > Self-Propelled | 3 | 0 (not yet) |
| Root Crops > Beet Harvester Headers > Headers themselves | 2 | 0 (not yet) |
| Root Crops > Beet Harvester Headers > Header Trailers | 1 | 0 (not yet) |
| Root Crops > Beet Loading | 1 | 0 (not yet) |
| Root Crops > Potato Planters | 3 | 2 |
| Root Crops > Potato Harvesters > Trailed | 2 | 0 (not yet) |
| Root Crops > Potato Harvesters > Self-Propelled | 2 | 0 (not yet) |
| Vegetables > Vegetable Planters > Rotary Hillers | 2 | 0 (not yet) |
| Vegetables > Vegetable Planters > Vegetable Planters | 2 | 0 (not yet) |
| Vegetables > Vegetable Harvesters > Pallet-working | 2 | 0 (not yet) |
| Vegetables > Vegetable Harvesters > With pipe | 1 | 0 (not yet) |
| Vegetables > Vegetable Harvesters > With tank | 1 | 0 (not yet) |
| Vegetables > Vegetable Harvesters > Self-Propelled | 1 | 0 (not yet) |
| Vegetables > Spinach Harvesters | 1 | 0 (not yet) |
| Vegetables > Green Bean Harvesters | 1 | 0 (not yet) |
| Vegetables > Pea Harvesters | 1 | 0 (not yet) |
| Vegetables > Onion Planters | 1 | 0 (not yet) |
| Vegetables > Onion Harvesters > Onion Digging | 2 | 0 (not yet) |
| Vegetables > Onion Harvesters > Onion Picking | 2 | 0 (not yet) |
| Special Crops > Rice Planters | 1 | 0 (not yet) |
| Special Crops > Rice Harvesters | 1 | 0 (not yet) |
| Special Crops > Sugarcane Planters | 3 | 0 (not yet) |
| Special Crops > Sugarcane Harvesters | 3 | 0 (not yet) |
| Special Crops > Sugarcane Transport | 4 | 0 (not yet) |
| Special Crops > Cotton Harvesters | 2 | 0 (not yet) |
| Special Crops > Cotton Transport | 4 | 0 (not yet) |
| Special Crops > Coffee Cultivation > Harvesters | 2 | 0 (not yet) |
| Special Crops > Coffee Cultivation > Fungicide Sprayer | 1 | 0 (not yet) |
| Special Crops > Banana Cultivation > Fungicide Sprayer | 1 | 0 (not yet) |
| Grapes & Olives > Olive Harvesters > Olive Only | 1 | 0 (not yet) |
| Grapes & Olives > Olive Harvesters > Grape/Olive | 1 | 0 (not yet) |
| Grapes & Olives > Grape Harvesters > Grape Only | 2 | 0 (not yet) |
| Grapes & Olives > Grape Harvesters > Grape/Olive | 1 | 0 (not yet) |
| Grapes & Olives > Grape Trailers | 2 | 0 (not yet) |
| Grapes & Olives > Grape Tools > Pre-pruner | 1 | 0 (not yet) |
| Grapes & Olives > Grape Tools > Vineyard sprayer | 2 | 0 (not yet) |
| Grapes & Olives > Grape Tools > Mulcher | 1 | 0 (not yet) |
| Grapes & Olives > Grape Tools > Subsoiler | 1 | 0 (not yet) |
| Animals > Forage Mixers | 5 | 0 (not yet) |
| Animals > Barrels | 4 | 0 (not yet) |
| Animals > Animal Transport | 3 | 0 (not yet) |
| Animals > Straw Blowers | 2 | 0 (not yet) |
| Miscellaneous > Weights | 24 | 0 (not yet) |
| Miscellaneous > Belt Systems | 11 | 0 (not yet) |
| Miscellaneous > Winter Equipment > Snow Plows | 2 | 0 (not yet) |
| Miscellaneous > Winter Equipment > Salt Spreader | 1 | 0 (not yet) |
| Miscellaneous > NEXAT > Carrier Vehicle | 1 | 0 (not yet) |
| Miscellaneous > NEXAT > Slurry Module | 1 | 0 (not yet) |
| Miscellaneous > NEXAT > Distributor | 1 | 0 (not yet) |
| Miscellaneous > NEXAT > Seed Tank | 1 | 0 (not yet) |
| Miscellaneous > NEXAT > Cultivator | 1 | 0 (not yet) |
| Miscellaneous > NEXAT > Seeder | 1 | 0 (not yet) |
| Miscellaneous > NEXAT > Planter | 1 | 0 (not yet) |
| Miscellaneous > NEXAT > Weeder | 1 | 0 (not yet) |
| Miscellaneous > NEXAT > Sprayer | 1 | 0 (not yet) |
| Miscellaneous > NEXAT > Harvester | 1 | 0 (not yet) |
| Miscellaneous > NEXAT > Headers | 3 | 0 (not yet) |
| Miscellaneous > Miscellaneous > Car Trailer | 1 | 0 (not yet) |
| Miscellaneous > Miscellaneous > Pallet Lifter | 1 | 0 (not yet) |
| Miscellaneous > Miscellaneous > Dolly | 1 | 0 (not yet) |
| Miscellaneous > Miscellaneous > Fuel Transport Trailer | 1 | 0 (not yet) |
| Miscellaneous > Miscellaneous > Protection Bumper | 1 | 0 (not yet) |
## Appendix: every FS25 farming item (from the wiki, base game plus DLC)


#### Drivables > Small Tractors (27)

- Antonio Carraro Mach 4R (Minimum power HP: 98; Maximum power HP: 98)
- Antonio Carraro Tony 10900 TTR (Minimum power HP: 98; Maximum power HP: 98)
- Case IH Farmall C Series (Minimum power HP: 90; Maximum power HP: 117)
- Case IH Vestrum Series (Minimum power HP: 110; Maximum power HP: 140)
- CLAAS ARION 470-410 (Minimum power HP: 90; Maximum power HP: 155)
- CLAAS ARION 570-530 (Minimum power HP: 145; Maximum power HP: 180)
- DEUTZ-FAHR 6C RVShift (Minimum power HP: 126; Maximum power HP: 143)
- Fendt 200 V Vario (Minimum power HP: 79; Maximum power HP: 114)
- Fendt 300 Vario (Minimum power HP: 113; Maximum power HP: 142)
- Fendt 500 Vario (Minimum power HP: 131; Maximum power HP: 171)
- Iseki TJW (Minimum power HP: 123; Maximum power HP: 123)
- JCB Fastrac 2000 4WS Series (Minimum power HP: 130; Maximum power HP: 150)
- John Deere 3650 (Minimum power HP: 116; Maximum power HP: 116)
- John Deere 5GF Series (Minimum power HP: 75; Maximum power HP: 120)
- John Deere 6M Series (95-125) (Minimum power HP: 120; Maximum power HP: 150)
- Landini REX 4 GT (Minimum power HP: 70; Maximum power HP: 112)
- Lindner Lintrac 130 (Minimum power HP: 136; Maximum power HP: 136)
- Massey Ferguson MF 5700 S (Minimum power HP: 95; Maximum power HP: 130)
- Mercedes-Benz MB-Trac 1000-1100 (Minimum power HP: 100; Maximum power HP: 110)
- Mercedes-Benz MB-Trac 700-900 (Minimum power HP: 65; Maximum power HP: 85)
- New Holland 8030 (Minimum power HP: 122; Maximum power HP: 122)
- New Holland TK4.80 Methane Power (Minimum power HP: 75; Maximum power HP: 75)
- Rigitrac SKH 60 (Minimum power HP: 75; Maximum power HP: 75)
- Same Virtus 135 RVShift (Minimum power HP: 126; Maximum power HP: 143)
- Zetor Crystal 16045 (Minimum power HP: 150; Maximum power HP: 150)
- Zetor FORTERRA HSX (Minimum power HP: 117; Maximum power HP: 136)
- Zetor PROXIMA HS (Minimum power HP: 76; Maximum power HP: 117)

#### Drivables > Medium Tractors (25)

- AGCO White 8010 Series (Minimum power HP: 160; Maximum power HP: 225)
- Case IH Puma Series (Minimum power HP: 224; Maximum power HP: 302)
- Challenger MT600 Series (Minimum power HP: 160; Maximum power HP: 225)
- DEUTZ-FAHR AgroStar 8.31 (Minimum power HP: 230; Maximum power HP: 230)
- DEUTZ-FAHR Series 6230 TTV (Minimum power HP: 216; Maximum power HP: 230)
- DEUTZ-FAHR Series 7 TTV HD (Minimum power HP: 247; Maximum power HP: 247)
- DEUTZ-FAHR Series 8 TTV (Minimum power HP: 287; Maximum power HP: 287)
- Fendt 700 Vario (Minimum power HP: 203; Maximum power HP: 303)
- Fiat 160-90 DT (Minimum power HP: 160; Maximum power HP: 180)
- JCB Fastrac 4000 iCON Series (Minimum power HP: 178; Maximum power HP: 235)
- John Deere 6R Series (145-185) (Minimum power HP: 192; Maximum power HP: 234)
- John Deere 6R Series (230-250) (Minimum power HP: 281; Maximum power HP: 301)
- Kubota M8 SERIES (Minimum power HP: 180; Maximum power HP: 200)
- Massey Ferguson MF 7S (Minimum power HP: 155; Maximum power HP: 210)
- McCormick X8 VT-Drive (Minimum power HP: 264; Maximum power HP: 310)
- Mercedes-Benz MB-Trac 1100-1500 (Minimum power HP: 110; Maximum power HP: 150)
- Mercedes-Benz MB-Trac 1300-1800 Turbo (Minimum power HP: 125; Maximum power HP: 180)
- Mercedes-Benz Unimog U 1800-2400 (Minimum power HP: 180; Maximum power HP: 240)
- Mercedes-Benz Unimog U 527-535 (Minimum power HP: 272; Maximum power HP: 354)
- New Holland T7 LWB PLMI (Minimum power HP: 224; Maximum power HP: 302)
- STEYR Absolut CVT (Minimum power HP: 224; Maximum power HP: 302)
- Valtra BH4 HiTech Series (Minimum power HP: 154; Maximum power HP: 208)
- Valtra T Series (Minimum power HP: 210; Maximum power HP: 271)
- Versatile Nemesis (Minimum power HP: 195; Maximum power HP: 272)
- Zetor CRYSTAL HD (Minimum power HP: 171; Maximum power HP: 171)

#### Drivables > Large Tractors (29)

- Case IH Magnum Series (Minimum power HP: 374; Maximum power HP: 435)
- Case IH Steiger 715-785 Quadtrac Black Edition (Minimum power HP: 778; Maximum power HP: 853)
- Case IH Steiger Series (Minimum power HP: 778; Maximum power HP: 853)
- CLAAS XERION 12 (Minimum power HP: 585; Maximum power HP: 653)
- Fendt 1000 Vario (Minimum power HP: 396; Maximum power HP: 517)
- Fendt 1100 Vario MT (Minimum power HP: 511; Maximum power HP: 673)
- Fendt 900 Vario (Minimum power HP: 296; Maximum power HP: 415)
- Ford 1156 Versatile (Minimum power HP: 470; Maximum power HP: 470)
- Ford 976 Versatile (Minimum power HP: 365; Maximum power HP: 365)
- JCB Fastrac 8000 iCON Series (Minimum power HP: 306; Maximum power HP: 348)
- John Deere 7R Series (Minimum power HP: 305; Maximum power HP: 388)
- John Deere 8R Series (440-540) (Minimum power HP: 496; Maximum power HP: 599)
- John Deere 8R Series (Minimum power HP: 326; Maximum power HP: 458)
- John Deere 8RT Series (Minimum power HP: 357; Maximum power HP: 458)
- John Deere 8RX Series (440-540) (Minimum power HP: 524; Maximum power HP: 634)
- John Deere 8RX Series (Minimum power HP: 357; Maximum power HP: 458)
- John Deere 9R Series (440-640) (Minimum power HP: 484; Maximum power HP: 691)
- John Deere 9RX Series (490-640) (Minimum power HP: 539; Maximum power HP: 691)
- John Deere 9RX Series (710-830) (Minimum power HP: 781; Maximum power HP: 913)
- Massey Ferguson MF 9S (Minimum power HP: 285; Maximum power HP: 425)
- New Holland T8 GENESIS Series (Minimum power HP: 351; Maximum power HP: 415)
- New Holland T8 Series (South America) (Minimum power HP: 315; Maximum power HP: 429)
- New Holland T8000 Series (Minimum power HP: 281; Maximum power HP: 359)
- Valtra S Series (Minimum power HP: 280; Maximum power HP: 420)
- Versatile 1080 (Minimum power HP: 600; Maximum power HP: 600)
- Versatile 1156 (Minimum power HP: 470; Maximum power HP: 470)
- Versatile 976 (Minimum power HP: 365; Maximum power HP: 365)
- Versatile DeltaTrack (Minimum power HP: 583; Maximum power HP: 665)
- Versatile MFWD (Minimum power HP: 300; Maximum power HP: 400)

#### Drivables > Miscellaneous > Groomer (1)

- Prinoth Leitwolf Agripower (Minimum power HP: 435; Maximum power HP: 435)

#### Drivables > Miscellaneous > Item Collector (1)

- Ropa NawaRo-Maus (Minimum power HP: 354; Maximum power HP: 354)

#### Drivables > Miscellaneous > Racing Tractor (1)

- JCB World's Fastest Tractor (Minimum power HP: 1,016; Maximum power HP: 1,016)

#### Loaders > Front Loader Vehicles (3)

- Kubota R640 (Minimum power HP: 61; Maximum power HP: 61)
- Merlo EW 25.5-90 (Minimum power HP: 90; Maximum power HP: 90)
- Schäffer 23E (Minimum power HP: 41; Maximum power HP: 41)

#### Loaders > Front Loaders (14)

- Case IH L630 (Required Power: 90)
- CLAAS FL 140 (Required Power: 145)
- Hauer XB 150 (Required Power: 120)
- Hauer XB 190 (Required Power: 180)
- John Deere 623R (Required Power: 80)
- John Deere 663R (Required Power: 90)
- John Deere 683R (Required Power: 90)
- John Deere 700M (Required Power: 290)
- Kubota M77 (Required Power: 140)
- Quicke Q4M (Required Power: 80)
- Quicke Q6M (Required Power: 120)
- Quicke Q7M (Required Power: 140)
- STOLL ROBUST 30 HDPM (Required Power: 110)
- Versatile V7 (Required Power: 140)

#### Loaders > Front Loader Tools (18)

- Albutt Bale Fork F155A FL
- Albutt Bale Handler
- Albutt Bale King
- Albutt Bale Spike
- Albutt Fork with Grapple
- Albutt Log Fork
- Albutt Manure Fork
- Albutt Pallet Fork
- Albutt Round Bale Fork
- Albutt Silage Cutter
- Albutt Universal Bucket
- Bressel und Lade B50 AR-03 FL
- Fliegl Ruby 2000
- GÖWEIL Bale Handler BTGQU FL
- GÖWEIL Bale Handler RBG FL
- Lizard vGrab FL
- Quicke BIG BAG LIFTER - DUAL
- Quicke BIG BAG LIFTER - SINGLE

#### Loaders > Telehandlers (7)

- Fendt Cargo T740 (Minimum power HP: 136; Maximum power HP: 136)
- JCB 541-70 AGRI PRO (Minimum power HP: 145; Maximum power HP: 145)
- Kramer KT557 (Minimum power HP: 156; Maximum power HP: 156)
- Manitou MLT 841-145 PS+ (Minimum power HP: 141; Maximum power HP: 141)
- Merlo MF44.9CS-170-CVTRONIC (Minimum power HP: 170; Maximum power HP: 170)
- Schäffer 9660 T-2 (Minimum power HP: 177; Maximum power HP: 204)
- Sennebogen 340G (Minimum power HP: 136; Maximum power HP: 136)

#### Loaders > Telehandler Tools (11)

- Albutt Bale Fork F155A TL
- Bressel und Lade B50 AR-03 TL
- GÖWEIL Bale Handler BTGQU TL
- GÖWEIL Bale Handler RBG TL
- Lizard vGrab TL
- MAGSI Bale Fork
- MAGSI Log Fork
- MAGSI Manure Fork
- MAGSI Pallet Fork
- MAGSI Universal Bucket
- MAGSI Wrapped Bale Handler

#### Loaders > Wheel Loaders (4)

- JCB 435S (Minimum power HP: 252; Maximum power HP: 252)
- Volvo L120H Electric Conversion (Minimum power HP: 276; Maximum power HP: 276)
- Volvo L120H (Minimum power HP: 276; Maximum power HP: 276)
- Volvo L180H (Minimum power HP: 333; Maximum power HP: 333)

#### Loaders > Wheel Loader Tools (21)

- Albutt Bale Fork F155A WL
- Albutt Silage Fork
- Albutt SitePro
- Bressel und Lade B50 AR-03 WL
- Bressel und Lade B50 AR-05
- Lizard vGrab WL
- MAGSI Log Fork WL
- MAGSI Pallet Fork WL
- McCormack Bale Fork
- McCormack High-Dump Bucket
- Volvo Big Bag Lifter (L180H)
- Volvo Big Bag Lifter
- Volvo General Purpose Bucket - Heavy Duty (L180H)
- Volvo General Purpose Bucket - Heavy Duty
- Volvo High-Tip Bucket (L180H)
- Volvo High-Tip Bucket
- Volvo Pallet Fork (L180H)
- Volvo Pallet Fork
- Volvo Rock Bucket - Spade Nose (L180H)
- Volvo Rock Bucket - Spade Nose
- Volvo Unloading Grapple (L180H)

#### Loaders > Skid Steer Loaders (2)

- Kubota SVL 97-2 (Minimum power HP: 96; Maximum power HP: 96)
- New Holland L318 (Minimum power HP: 68; Maximum power HP: 68)

#### Loaders > Skid Steer Loader Tools (8)

- Paladin Bale Spear
- Paladin High-Dump Bucket
- Paladin Log Fork
- Paladin Manure Fork
- Paladin Pallet Fork
- Paladin SFB 750
- Paladin Stump Grinder
- Paladin Wrapped Bale Handler

#### Loaders > Forklifts (2)

- Jungheinrich EFG S50 (Minimum power HP: 57; Maximum power HP: 57)
- Manitou M50-4 (Minimum power HP: 75; Maximum power HP: 75)

#### Trailers > Tippers > Basic Trailers (18)

- BERGMANN HTW 65 (Minimal capacity (l): 56,400; Maximal capacity (l): 56,400)
- Brantner DD 24073/2 XXL (Minimal capacity (l): 22,500; Maximal capacity (l): 34,000)
- Brantner TR 34090/2 PT+ (Minimal capacity (l): 30,000; Maximal capacity (l): 46,000)
- Brantner Z 18051/2 XXL Power Flex (Minimal capacity (l): 19,600; Maximal capacity (l): 19,600)
- Bunning Series 140 (Minimal capacity (l): 19,300; Maximal capacity (l): 31,900)
- Bunning Series 200 (Minimal capacity (l): 26,700; Maximal capacity (l): 26,700)
- Farmtech DDK 2400 (Minimal capacity (l): 14,000; Maximal capacity (l): 28,000)
- Farmtech EDK 650 (Minimal capacity (l): 4,000; Maximal capacity (l): 8,000)
- Fliegl ASW 271 (Minimal capacity (l): 26,000; Maximal capacity (l): 29,500)
- Kaweco Radium 255 (Minimal capacity (l): 47,000; Maximal capacity (l): 47,000)
- Krampe Big Body 750 S (Minimal capacity (l): 20,000; Maximal capacity (l): 37,500)
- Krampe HALFPIPE HP 20 (Minimal capacity (l): 12,100; Maximal capacity (l): 12,100)
- Krampe RamBody AS 750+ (Minimal capacity (l): 38,600; Maximal capacity (l): 44,500)
- KRONE GX 520 (Minimal capacity (l): 52,000; Maximal capacity (l): 52,000)
- Rudolph DK 280 RP (Minimal capacity (l): 18,500; Maximal capacity (l): 18,500)
- Rudolph TDK 301 RA (Minimal capacity (l): 18,500; Maximal capacity (l): 24,500)
- Rudolph TDK 301 RP (Minimal capacity (l): 18,500; Maximal capacity (l): 18,500)
- Salek ANS-1900 (Minimal capacity (l): 1,600; Maximal capacity (l): 1,600)

#### Trailers > Tippers > Hooklift Containers (4)

- Fliegl Push-Off Container (Minimal capacity (l): 30,000; Maximal capacity (l): 30,000)
- Sirch AgroBox (Minimal capacity (l): 39,500; Maximal capacity (l): 39,500)
- Sirch Halfpipe (Minimal capacity (l): 14,800; Maximal capacity (l): 14,800)
- Sirch UniBox (Minimal capacity (l): 39,500; Maximal capacity (l): 39,500)

#### Trailers > Auger Wagons > Overloading (1)

- Fliegl Büffel (Minimal capacity (l): 10,000; Maximal capacity (l): 10,000; Required power (hp): 200; Working speed (kph): 16)

#### Trailers > Auger Wagons > Basic (11)

- AMITYTECH Crop Chaser 1000 (Minimal capacity (l): 60,900; Maximal capacity (l): 60,900; Required power (hp): 450)
- BERGMANN GTW 330 (Minimal capacity (l): 33,000; Maximal capacity (l): 33,000; Required power (hp): 300)
- BERGMANN RRW 500 (Minimal capacity (l): 50,700; Maximal capacity (l): 50,700; Required power (hp): 300)
- Brandt 2500 DXT (Minimal capacity (l): 88,000; Maximal capacity (l): 88,000; Required power (hp): 500)
- Demco 850 Single Auger Grain Cart (Minimal capacity (l): 30,000; Maximal capacity (l): 30,000; Required power (hp): 175)
- Elmer's Manufacturing HaulMaster (Minimal capacity (l): 46,000; Maximal capacity (l): 70,000; Required power (hp): 275)
- Hawe KUW 2000 (Minimal capacity (l): 24,000; Maximal capacity (l): 24,000; Required power (hp): 240)
- Hawe SUW 5000 (Minimal capacity (l): 50,000; Maximal capacity (l): 50,000; Required power (hp): 280)
- J&M X-Tended Reach 1112 (Minimal capacity (l): 39,600; Maximal capacity (l): 41,400; Required power (hp): 300)
- Stara Reboke 25000 Inox (Minimal capacity (l): 25,000; Maximal capacity (l): 25,000)
- Walkabout WMB 4000 (Minimal capacity (l): 141,000; Maximal capacity (l): 141,000; Required power (hp): 300)

#### Trailers > Auger Wagons > Semi-Trailers (1)

- Convey-All CST 1550 (Minimal capacity (l): 43,800; Maximal capacity (l): 43,800; Required power (hp): 0)

#### Trailers > Changing System > Carrier Trailer (1)

- ANNABURGER HTS 22B.79 (Required power (hp): 180)

#### Trailers > Changing System > Tipper Body (1)

- ANNABURGER AW 22.17 (Minimal capacity (l): 25,000; Maximal capacity (l): 36,000)

#### Trailers > Changing System > Forage Transport Body (1)

- ANNABURGER AW 22.07 (Minimal capacity (l): 35,000; Maximal capacity (l): 35,000)

#### Trailers > Changing System > Auger Wagon Body (1)

- ANNABURGER AW 22.16 (Minimal capacity (l): 38,000; Maximal capacity (l): 38,000)

#### Trailers > Changing System > Slurry Tanker (1)

- ANNABURGER AW 22.27 (Minimal capacity (l): 18,000; Maximal capacity (l): 18,000)

#### Trailers > Flatbed Trailers > Flatbed Trailers (2)

- Farmtech DPW 1800
- Kröger PWO 24

#### Trailers > Flatbed Trailers > Flatbed Semi-Trailers (1)

- KRONE Trailer Profi Liner

#### Trailers > Low Loaders > Low Loader Trailers (2)

- Fliegl DTS 5.9
- Schwarzmüller Low Loader 4A

#### Trailers > Low Loaders > Low Loader Semi-Trailers (3)

- Brandt H550 Beavertail
- Demco Steel Drop Deck
- LODE KING Renown Drop Deck

#### Trailers > Semi-Trailers > Transport (5)

- Krampe SKS 30/1050 (Minimal capacity (l): 59,400; Maximal capacity (l): 59,400)
- KRONE GX AgriLiner 520 (Minimal capacity (l): 52,000; Maximal capacity (l): 55,000)
- LODE KING Distinction Triple Hopper (Minimal capacity (l): 51,800; Maximal capacity (l): 51,800)
- LODE KING Prestige Super-B (Minimal capacity (l): 75,600; Maximal capacity (l): 75,600)
- Trout River Industries Live Bottom Rear Lift (Minimal capacity (l): 36,400; Maximal capacity (l): 36,400)

#### Trailers > Semi-Trailers > Auger Wagon (1)

- Convey-All CST 1550 (Minimal capacity (l): 43,800; Maximal capacity (l): 43,800)

#### Trailers > Semi-Trailers > Low Loaders (3)

- Brandt H550 Beavertail
- Demco Steel Drop Deck
- LODE KING Renown Drop Deck

#### Trailers > Semi-Trailers > Wood Transport (1)

- PITTS Trailers LT40-8L

#### Trailers > Semi-Trailers > Curtain Semi-Trailer (1)

- KRONE Trailer Profi Liner

#### Trailers > Semi-Trailers > Container Carrier (1)

- Fliegl Vario Chassis V2

#### Soil Cultivation > Plows (6)

- AGROMASZ POV 5 XL (Width (m): 2.5; Work speed (kph): 11; Required power (hp): 160)
- Kverneland PW 100 - 12 (Width (m): 6.0; Work speed (kph): 11; Required power (hp): 360)
- LEMKEN Juwel 6 M V (Width (m): 2.0; Work speed (kph): 11; Required power (hp): 110)
- LEMKEN Titan 18 (Width (m): 4.9; Work speed (kph): 11; Required power (hp): 300)
- PÖTTINGER SERVO 25 (Width (m): 1.2; Work speed (kph): 11; Required power (hp): 85)
- PÖTTINGER SERVO T 6000 P (Width (m): 4.2; Work speed (kph): 11; Required power (hp): 210)

#### Soil Cultivation > Cultivators (15)

- AGROMASZ GRIZZLY X4 (Width (m): 4.0; Work speed (kph): 14; Required power (hp): 240)
- AMAZONE Cenio 4000 Super (Width (m): 4.0; Work speed (kph): 14; Required power (hp): 150)
- Einböck TAIFUN 900 RP58 (Width (m): 9.0; Work speed (kph): 14; Required power (hp): 260)
- HORSCH Finer 6 SL (Width (m): 6.0; Work speed (kph): 14; Required power (hp): 220)
- HORSCH Tiger 8 MT (Width (m): 7.5; Work speed (kph): 14; Required power (hp): 440)
- John Deere 980 (Width (m): 4.0; Work speed (kph): 14; Required power (hp): 110)
- Knoche ECO-CULTIVATOR 300 (Width (m): 3.0; Work speed (kph): 14; Required power (hp): 110)
- KUHN PROLANDER 7500 (Width (m): 7.5; Work speed (kph): 14; Required power (hp): 190)
- LEMKEN Koralin 9-840 (Width (m): 8.4; Work speed (kph): 14; Required power (hp): 320)
- LEMKEN Smaragd 9/500K (Width (m): 5.0; Work speed (kph): 14; Required power (hp): 180)
- PÖTTINGER TERRIA 6040 (Width (m): 6.0; Work speed (kph): 14; Required power (hp): 300)
- Summers Superchisel CP2050 (Width (m): 18.3; Work speed (kph): 14; Required power (hp): 630)
- Treffler TGA 560 (Width (m): 5.6; Work speed (kph): 14; Required power (hp): 200)
- Väderstad NZ Extreme 1425 (Width (m): 14.3; Work speed (kph): 14; Required power (hp): 400)
- Väderstad TopDown 600 (Width (m): 6.0; Work speed (kph): 14; Required power (hp): 300)

#### Soil Cultivation > Disc Harrows (11)

- Bednar SWIFTERDISC XE 18400 MEGA (Width (m): 18.4; Work speed (kph): 18; Required power (hp): 580)
- Dalbo POWERCHAIN 800 (Width (m): 8.0; Work speed (kph): 18; Required power (hp): 180)
- Farmet Softer 11 PS (Width (m): 10.5; Work speed (kph): 18; Required power (hp): 330)
- KINZE Mach Till 412 (Width (m): 12.0; Work speed (kph): 18; Required power (hp): 615)
- Knoche CROSSMAX 300 (Width (m): 3.0; Work speed (kph): 18; Required power (hp): 95)
- PÖTTINGER Terradisc 10001T (Width (m): 10.0; Work speed (kph): 18; Required power (hp): 350)
- Salek TB-100 (Width (m): 1.0; Work speed (kph): 18; Required power (hp): 12)
- Salford Independent Series 1260 (Width (m): 18.0; Work speed (kph): 19; Required power (hp): 600)
- SKY Agriculture Methys HDS (Width (m): 12.0; Work speed (kph): 18; Required power (hp): 400)
- Unia ARES XL (Width (m): 4.5; Work speed (kph): 18; Required power (hp): 150)
- Väderstad Carrier XL 625 (Width (m): 6.3; Work speed (kph): 16; Required power (hp): 260)

#### Soil Cultivation > Power Harrows (6)

- Bednar KATOR KN 8000Q PROFI (Width (m): 8.0; Work speed (kph): 11; Required power (hp): 350)
- HORSCH Kredo 3 (Width (m): 3.0; Work speed (kph): 11; Required power (hp): 115)
- KUHN HR 6040 RCS (Width (m): 6.0; Work speed (kph): 11; Required power (hp): 250)
- SKY Agriculture HR 300 (3M) (Width (m): 3.0; Work speed (kph): 12; Required power (hp): 120)
- SKY Agriculture HR 300 (4M) (Width (m): 4.0; Work speed (kph): 12; Required power (hp): 160)
- SKY Agriculture HRW 6000.36 (Width (m): 6.0; Work speed (kph): 12; Required power (hp): 240)

#### Soil Cultivation > Subsoilers > Basic (5)

- AGRISEM Combiplow Gold (Width (m): 3.0; Work speed (kph): 11; Required power (hp): 150)
- ALPEGO K-Dyno 5-200 (Width (m): 2.0; Work speed (kph): 11; Required power (hp): 90)
- ALPEGO K-Extreme 11-500 (Width (m): 5.0; Work speed (kph): 11; Required power (hp): 350)
- ALPEGO K-Force 400 (Width (m): 4.0; Work speed (kph): 11; Required power (hp): 205)
- Salek AKP-122 (Width (m): 1.2; Work speed (kph): 11; Required power (hp): 20)

#### Soil Cultivation > Subsoilers > Grape (1)

- AGRISEM Disc-O-Vigne V (Width (m): 1.5; Work speed (kph): 11; Required power (hp): 60)

#### Soil Cultivation > Mulchers > Basic (7)

- Bednar MULCHER MM 7000 (Width (m): 7.0; Work speed (kph): 11; Required power (hp): 210)
- HORSCH Cultro 12 TC (Width (m): 12.2; Work speed (kph): 19; Required power (hp): 270)
- Knoche SPEEDMAX 300 (Width (m): 3.0; Work speed (kph): 18; Required power (hp): 80)
- Knoche SPEEDMAX 560 (Width (m): 5.6; Work speed (kph): 18; Required power (hp): 130)
- Salek MUL-1000 (Width (m): 1.0; Work speed (kph): 11; Required power (hp): 12)
- TMC Cancela TDE-220 (Width (m): 2.2; Work speed (kph): 11; Required power (hp): 130)
- TMC Cancela TMS2-300D (Width (m): 3.0; Work speed (kph): 11; Required power (hp): 150)

#### Soil Cultivation > Mulchers > Grape (1)

- TMC Cancela TPN 140 (Width (m): 1.4; Work speed (kph): 11; Required power (hp): 70)

#### Soil Cultivation > Spaders (1)

- Farmax Rapide 450 Trailed (Width (m): 4.5; Work speed (kph): 6; Required power (hp): 200)

#### Soil Cultivation > Rock Pickers (1)

- ELHO Scorpio 550 (Width (m): 5.5; Work speed (kph): 14; Required power (hp): 120; Minimal capacity (l): 2,000; Maximal capacity (l): 2,000)

#### Seeding > Seeders (24)

- AGROMASZ AQUILA DRIVE 400 (Width (m): 4.0; Work speed (kph): 18; Required power (hp): 180; Minimal capacity (l): 2,800; Maximal capacity (l): 3,250)
- AMAZONE Citan 15001-C (Width (m): 15.0; Work speed (kph): 14; Required power (hp): 300; Minimal capacity (l): 7,800; Maximal capacity (l): 7,800)
- Bednar Omega OO 6000 FL (Width (m): 6.0; Work speed (kph): 16; Required power (hp): 240; Minimal capacity (l): 5,000; Maximal capacity (l): 5,400)
- Great Plains SOLID STAND 1500 (Width (m): 4.6; Work speed (kph): 12; Required power (hp): 110; Minimal capacity (l): 1,270; Maximal capacity (l): 1,800)
- HORSCH Avatar 12.25 SD (Width (m): 12.0; Work speed (kph): 14; Required power (hp): 300; Minimal capacity (l): 6,800; Maximal capacity (l): 7,200)
- HORSCH Versa 3 KR (Width (m): 3.0; Work speed (kph): 11; Required power (hp): 165; Minimal capacity (l): 900; Maximal capacity (l): 1,500)
- Köckerling Ultima 800 (Width (m): 8.0; Work speed (kph): 19; Required power (hp): 275; Minimal capacity (l): 4,000; Maximal capacity (l): 4,000)
- KUHN ESPRO 6000 RC (Width (m): 6.0; Work speed (kph): 16; Required power (hp): 270; Minimal capacity (l): 5,500; Maximal capacity (l): 5,500)
- KUHN HR 6040 RCS + BTFR 6030 (Width (m): 6.0; Work speed (kph): 11; Required power (hp): 300; Minimal capacity (l): 0; Maximal capacity (l): 0)
- KUHN HR 6040 RCS + BTFR 6030 (Width (m): 6.0; Work speed (kph): 11; Required power (hp): 300; Minimal capacity (l): 0; Maximal capacity (l): 0)
- LEMKEN Solitair 12 (Width (m): 12.0; Work speed (kph): 14; Required power (hp): 180; Minimal capacity (l): 5,800; Maximal capacity (l): 5,800)
- Novag T-Force Plus 950 (Width (m): 9.0; Work speed (kph): 11; Required power (hp): 415; Minimal capacity (l): 7,700; Maximal capacity (l): 7,700)
- PÖTTINGER AEROSEM VT 5000 DD (Width (m): 5.0; Work speed (kph): 14; Required power (hp): 200; Minimal capacity (l): 2,800; Maximal capacity (l): 2,800)
- SKY Agriculture Easydrill P250 (Width (m): 6.0; Work speed (kph): 17; Required power (hp): 200; Minimal capacity (l): 3,000; Maximal capacity (l): 3,000)
- SKY Agriculture HR 300 (3M) + Progress P50_%2B_Progress_P50 (Width (m): 3.0; Work speed (kph): 12; Required power (hp): 140; Minimal capacity (l): 2,000; Maximal capacity (l): 2,000)
- SKY Agriculture HR 300 (4M) + Progress P100_%2B_Progress_P100 (Width (m): 4.0; Work speed (kph): 12; Required power (hp): 200; Minimal capacity (l): 2,000; Maximal capacity (l): 2,000)
- SKY Agriculture HRW 6000.36 + P100 (Width (m): 6.0; Work speed (kph): 12; Required power (hp): 260; Minimal capacity (l): 0; Maximal capacity (l): 0)
- Stara Guapa Supra Winter - 60 (Width (m): 10.2; Work speed (kph): 15; Required power (hp): 270; Minimal capacity (l): 7,890; Maximal capacity (l): 7,890)
- Unia FENIX 3000/3 (Width (m): 3.0; Work speed (kph): 14; Required power (hp): 140; Minimal capacity (l): 3,000; Maximal capacity (l): 3,000)
- Väderstad Proceed V 24 (Width (m): 6.0; Work speed (kph): 10; Required power (hp): 300; Minimal capacity (l): 2,200; Maximal capacity (l): 2,200)
- Väderstad Seed Hawk 84 (Width (m): 25.6; Work speed (kph): 12; Required power (hp): 550; Minimal capacity (l): 0; Maximal capacity (l): 0)
- Vredo DZ5 Agri 290 (Width (m): 2.8; Work speed (kph): 15; Required power (hp): 90; Minimal capacity (l): 290; Maximal capacity (l): 290)
- Vredo DZ5 Agri Air 290 (Width (m): 2.8; Work speed (kph): 15; Required power (hp): 100; Minimal capacity (l): 1,000; Maximal capacity (l): 1,000)
- Vredo DZ5 Agri Twin 580 (Width (m): 5.7; Work speed (kph): 15; Required power (hp): 150; Minimal capacity (l): 1,000; Maximal capacity (l): 1,000)

#### Seeding > Planters (15)

- AMAZONE Precea 4500-2C Super (Width (m): 4.5; Work speed (kph): 14; Required power (hp): 150; Minimal capacity (l): 1,580; Maximal capacity (l): 1,580)
- Grimme MATRIX 1800 (Width (m): 8.1; Work speed (kph): 11; Required power (hp): 170; Minimal capacity (l): 180; Maximal capacity (l): 180)
- HORSCH Maestro 24.50 SV (Width (m): 12.0; Work speed (kph): 11; Required power (hp): 350; Minimal capacity (l): 9,000; Maximal capacity (l): 9,000)
- HORSCH Maestro 9.75 RX (Width (m): 6.7; Work speed (kph): 14; Required power (hp): 170; Minimal capacity (l): 630; Maximal capacity (l): 630)
- John Deere 3131FT (Width (m): 13.9; Work speed (kph): 12; Required power (hp): 480; Minimal capacity (l): 8,880; Maximal capacity (l): 8,880)
- KINZE 4905 Blue Drive (Width (m): 18.2; Work speed (kph): 18; Required power (hp): 350; Minimal capacity (l): 7,068; Maximal capacity (l): 7,068)
- KUHN MAXIMA 3 TI L (Width (m): 6.0; Work speed (kph): 10; Required power (hp): 150; Minimal capacity (l): 595; Maximal capacity (l): 595)
- Kverneland Optima RS (Width (m): 9.0; Work speed (kph): 18; Required power (hp): 180; Minimal capacity (l): 2,660; Maximal capacity (l): 2,660)
- Monosem Valoterra TFC2 (Width (m): 6.0; Work speed (kph): 15; Required power (hp): 180; Minimal capacity (l): 840; Maximal capacity (l): 840)
- Monosem WingFold ValoTerra Ultimate (Width (m): 6.0; Work speed (kph): 18; Required power (hp): 110; Minimal capacity (l): 1,910; Maximal capacity (l): 1,910)
- MZURI PRO-TIL 4T Xzact (Width (m): 4.0; Work speed (kph): 14; Required power (hp): 200; Minimal capacity (l): 5,912; Maximal capacity (l): 5,912)
- SKY Agriculture Sonic PPF 300/12 (Width (m): 6.0; Work speed (kph): 15; Required power (hp): 180; Minimal capacity (l): 840; Maximal capacity (l): 840)
- Sola Velox 300/12 (Width (m): 6.0; Work speed (kph): 15; Required power (hp): 180; Minimal capacity (l): 840; Maximal capacity (l): 840)
- Stara Absoluta 61-56 (Width (m): 27.5; Work speed (kph): 12; Required power (hp): 460; Minimal capacity (l): 8,130)
- Väderstad Tempo K 24 (Width (m): 18.0; Work speed (kph): 20; Required power (hp): 365; Minimal capacity (l): 11,000; Maximal capacity (l): 11,000)

#### Seeding > Seed Tanks (7)

- HORSCH Partner 1600 FT (Minimal capacity (l): 1,600; Maximal capacity (l): 1,600)
- KUHN TF 1512 (Minimal capacity (l): 1,500; Maximal capacity (l): 1,500)
- Monosem Duo (Minimal capacity (l): 2,100; Maximal capacity (l): 2,100)
- SKY Agriculture Progress TF (Minimal capacity (l): 2,400; Maximal capacity (l): 2,400)
- Sola Aura 2000 (Minimal capacity (l): 2,000; Maximal capacity (l): 2,000)
- Väderstad FH 2200 (Minimal capacity (l): 2,200; Maximal capacity (l): 2,200)
- Väderstad PD 1000 (Minimal capacity (l): 35,315; Maximal capacity (l): 35,315)

#### Yield Improvements > Sprayers > Front Tanks (1)

- Hardi MEGA 1200L Tank

#### Yield Improvements > Sprayers > Tractor-pulled (7)

- AMAZONE UX 5201 Super (Capacity (l): 5,200; Width (m): 30.0; Work speed (kph): 12)
- Berthoud Vantage 4300 (Capacity (l): 4,300; Width (m): 33.0; Work speed (kph): 12)
- Dammann Profi-Class Tridem (Capacity (l): 20,000; Width (m): 42.0; Work speed (kph): 12)
- Hardi AEON 5200 DELTA FORCE (Capacity (l): 5,200; Width (m): 27.0; Work speed (kph): 12)
- Hardi MEGA 1200L (Capacity (l): 1,200; Width (m): 24.0; Work speed (kph): 12)
- John Deere R732i PowrSpray (Capacity (l): 3,360; Width (m): 24.0; Work speed (kph): 12)
- John Deere R975i PowrSpray (Capacity (l): 7,500; Width (m): 36.0; Work speed (kph): 12)

#### Yield Improvements > Sprayers > Self-Propelled (8)

- Agrifac Condor Endurance II (Capacity (l): 8,000; Width (m): 36.0; Work speed (kph): 25)
- Agrio DINO II (Capacity (l): 6,600; Width (m): 27.0; Work speed (kph): 25)
- Case IH Patriot 4450 (Capacity (l): 6,050; Width (m): 36.0; Work speed (kph): 25)
- Dammann DT 2800H S5 (Capacity (l): 5,000; Width (m): 24.0; Work speed (kph): 25)
- Fendt Rogator 900 (Capacity (l): 4,164; Width (m): 27.0; Work speed (kph): 25)
- John Deere 600R Series (Capacity (l): 8,500; Width (m): 27.0; Work speed (kph): 25)
- KUHN BOXER 2000 H (Capacity (l): 2,000; Width (m): 27.0; Work speed (kph): 25)
- Stara Imperador 3.0 (Capacity (l): 5,100; Width (m): 27.0; Work speed (kph): 25)

#### Yield Improvements > Manure Spreaders (6)

- BERGMANN TSW 6240 W (Capacity (l): 26,000; Width (m): 24.0; Work speed (kph): 15)
- Brantner TA 12050 Power Spread + (Capacity (l): 9,000; Width (m): 8.0; Work speed (kph): 15)
- Bunning Lowlander WideBody 250 HBD (Capacity (l): 27,000; Width (m): 24.0; Work speed (kph): 15)
- Farmtech Variofex 750 (Capacity (l): 4,900; Width (m): 8.0; Work speed (kph): 15)
- Hawe DST 16 (Capacity (l): 16,300; Width (m): 12.0; Work speed (kph): 15)
- Samson Agro US 235 Dynamic (Capacity (l): 30,300; Width (m): 24.0; Work speed (kph): 15)

#### Yield Improvements > Fertilizer Spreaders (10)

- AgriSpread AS2100 SCS (Capacity (l): 9,000; Width (m): 16.0; Work speed (kph): 18)
- AMAZONE ZA-TS 3200 (Capacity (l): 3,200; Width (m): 42.0; Work speed (kph): 18)
- AMAZONE ZG-TS 10001 (Capacity (l): 10,000; Width (m): 42.0; Work speed (kph): 18)
- BREDAL K105 (Capacity (l): 9,000; Width (m): 12.0; Work speed (kph): 18)
- KUHN ACCURA 1200 (Capacity (l): 1,200; Width (m): 3.0; Work speed (kph): 18)
- Salek RZK 300H (Capacity (l): 300; Width (m): 14.0; Work speed (kph): 18)
- Salford 9620 Air Boom Applicator (Capacity (l): 18,700; Width (m): 22.0; Work speed (kph): 22)
- SKY Agriculture Falcon T240 (Capacity (l): 19,500; Width (m): 42.0; Work speed (kph): 18)
- SKY Agriculture X50+ Econov (Capacity (l): 4,200; Width (m): 50.0; Work speed (kph): 20)
- STREUMASTER FW 212 TD PROFI (Capacity (l): 15,600; Width (m): 42.0; Work speed (kph): 18)

#### Yield Improvements > Slurry Tankers > Trailed (7)

- Farmtech Supercis 800 (Capacity (l): 8,200; Width (m): 15.0; Work speed (kph): 15)
- Fliegl PFW 18000 MaxxLine Plus (Capacity (l): 18,000; Width (m): 15.0; Work speed (kph): 15)
- GEA EL48-6D-4800 (Capacity (l): 21,800; Width (m): 16.0; Work speed (kph): 15)
- GEA EL48-8D-7900 (Capacity (l): 35,900; Width (m): 16.0; Work speed (kph): 15)
- Kaweco Profi II (Capacity (l): 20,000; Width (m): 0.0; Work speed (kph): 15)
- Kotte PQ 32.000 (Capacity (l): 32,000; Width (m): 0.0; Work speed (kph): 15)
- Samson Agro PG II 28 Genesis (Capacity (l): 27,800; Width (m): 0.0; Work speed (kph): 15)

#### Yield Improvements > Slurry Tankers > Self-Propelled (4)

- Oxbo AT5105 (Capacity (l): 25,000; Width (m): 0.0; Work speed (kph): 20)
- Vredo VT4556 (Capacity (l): 19,500; Width (m): 0.0; Work speed (kph): 20)
- Vredo VT5536 (Capacity (l): 22,000; Width (m): 0.0; Work speed (kph): 20)
- Vredo VT7138 (Capacity (l): 32,000; Width (m): 0.0; Work speed (kph): 20)

#### Yield Improvements > Slurry Tankers > Body swap system modules (1)

- ANNABURGER AW 22.27 (Minimal capacity (l): 18,000; Maximal capacity (l): 18,000)

#### Yield Improvements > Slurry Tools (13)

- Bomech Multi 4XL (Width (m): 30.0; Work speed (kph): 15; Required power (hp): 0)
- Bomech Multi Profi 21/15 (Width (m): 21.0; Work speed (kph): 15; Required power (hp): 0)
- Bomech Trac-Pack (Width (m): 18.0; Work speed (kph): 20; Required power (hp): 0)
- Evers Agro Toric 48-672 (Width (m): 6.7; Work speed (kph): 15; Required power (hp): 0)
- Samson Agro SBH4 36 (Width (m): 36.0; Work speed (kph): 15; Required power (hp): 0)
- Samson Agro SD 700 (Width (m): 7.0; Work speed (kph): 15; Required power (hp): 140)
- Schouten BS 900 (Width (m): 9.0; Work speed (kph): 15; Required power (hp): 0)
- Vredo Profi 12 (Width (m): 12.0; Work speed (kph): 15; Required power (hp): 0)
- Vredo Profi 9 (Width (m): 9.0; Work speed (kph): 15; Required power (hp): 0)
- Vredo Profi Eco 6.0 (Width (m): 6.0; Work speed (kph): 15; Required power (hp): 0)
- Vredo Profi Eco 7.5 (Width (m): 7.5; Work speed (kph): 15; Required power (hp): 0)
- Vredo Profi XL 18 (Width (m): 18.0; Work speed (kph): 15; Required power (hp): 0)
- Zunhammer Vibro (Width (m): 6.2; Work speed (kph): 15; Required power (hp): 80)

#### Yield Improvements > Slurry Transport (5)

- GEA STR-447 (Capacity (l): 39,800)
- Kotte FRC 65 (Capacity (l): 65,000)
- Kotte TSA 30.000 (Capacity (l): 30,000)
- Zunhammer ULT 18 (Capacity (l): 15,000)
- Zunhammer ULT 24 (Capacity (l): 21,000)

#### Yield Improvements > Weeders (5)

- Einböck AEROSTAR-CLASSIC XXL 2400 (Width (m): 24.0; Work speed (kph): 11; Required power (hp): 200)
- Einböck PNEUMATICSTAR-PRO 1200 (Width (m): 12.0; Work speed (kph): 11; Required power (hp): 170)
- Elmer's Manufacturing Super 7 (Width (m): 15.3; Work speed (kph): 11; Required power (hp): 250)
- Gorenc Puler 600 (Width (m): 6.0; Work speed (kph): 11; Required power (hp): 60)
- PÖTTINGER ROTOCARE V 12400 (Width (m): 12.4; Work speed (kph): 24; Required power (hp): 160)

#### Yield Improvements > Rollers (2)

- Brandt LandRoller 591A (Width (m): 27.7; Work speed (kph): 14; Required power (hp): 275)
- Väderstad Rexius 1230 (Width (m): 12.3; Work speed (kph): 14; Required power (hp): 120)

#### Combine Harvesting > Harvesters (13)

- Case IH AF11 (Minimum power HP: 775; Maximum power HP: 775)
- Case IH Axial-Flow 7160 (Minimum power HP: 460; Maximum power HP: 460)
- CLAAS EVION 450 (Minimum power HP: 258; Maximum power HP: 258)
- CLAAS LEXION 6900 (Minimum power HP: 507; Maximum power HP: 507)
- CLAAS LEXION 8000 (Minimum power HP: 700; Maximum power HP: 790)
- Fendt 5275 C SL (Minimum power HP: 306; Maximum power HP: 306)
- John Deere S7 (Minimum power HP: 547; Maximum power HP: 625)
- John Deere X9 1100 (Minimum power HP: 690; Maximum power HP: 690)
- Massey Ferguson MF 8570 (Minimum power HP: 250; Maximum power HP: 250)
- Massey Ferguson MF Beta 7360 AL4 (Minimum power HP: 306; Maximum power HP: 306)
- New Holland CH7.70 (Minimum power HP: 374; Maximum power HP: 374)
- New Holland CR11 Gold Edition (Minimum power HP: 775; Maximum power HP: 775)
- New Holland CR11 (Minimum power HP: 775; Maximum power HP: 775)

#### Combine Harvesting > Grain Headers (18)

- Case IH 3020 TerraFlex 25FT (Width (m): 7.5)
- Case IH 3050 TerraFlex 28FT (Width (m): 8.5)
- Case IH FD250 FlexDraper®
- CLAAS CONVIO FLEX 1080 (Width (m): 10.8)
- CLAAS CONVIO FLEX 1380 (Width (m): 13.8)
- CLAAS VARIO 620 (Width (m): 6.2)
- Fendt FreeFlow 25FT (Width (m): 7.6)
- John Deere HD45X (Width (m): 13.7)
- John Deere HD50F (Width (m): 15.2)
- John Deere RDF35 (Width (m): 10.7)
- MacDon FD140 FlexDraper® (Width (m): 12.5)
- MacDon FD250 FlexDraper® (Width (m): 15.2)
- Massey Ferguson MF 8570 Header (Width (m): 6.0)
- Massey Ferguson MF FreeFlow 25FT (Width (m): 7.6)
- New Holland FD250 FlexDraper® Gold Edition (Width (m): 15.2)
- New Holland FD250 FlexDraper® (Width (m): 15.2)
- New Holland SuperFlex 25FT (Width (m): 7.5)
- New Holland Varifeed 28FT (Width (m): 8.5)

#### Combine Harvesting > Corn Headers (8)

- Capello Diamant 8 (Width (m): 6.0)
- Case IH 4408 (Width (m): 6.0)
- Case IH 4418 N (Width (m): 10.0)
- GERINGHOFF NorthStar 1230 FB (Width (m): 9.0)
- GERINGHOFF NorthStar 1830 (Width (m): 13.0)
- John Deere C16F (Width (m): 12.0)
- New Holland 980CR 18-30 (Width (m): 10.0)
- New Holland 980CR 8-30 (Width (m): 6.0)

#### Combine Harvesting > Special Headers > Sunflower Headers (1)

- GERINGHOFF SunLite 40 (Width (m): 12.0)

#### Combine Harvesting > Special Headers > Sorghum Headers (1)

- GERINGHOFF MiloStar 1630 (Width (m): 12.3)

#### Combine Harvesting > Special Headers > Pickup Headers (1)

- MacDon PW 8 (Width (m): 5.7)

#### Combine Harvesting > Header Trailers (8)

- Demco HDHT 52
- Massey Ferguson MF 8570 Trailer
- Nardi N20T
- Nardi N40BX
- Nardi N60-35
- Nardi N60-45
- Nardi N70-30
- Nardi N70-40

#### Combine Harvesting > Windrower > Windrower itself (1)

- MacDon M1240 (Minimum power HP: 173; Maximum power HP: 262)

#### Combine Harvesting > Windrower > Windrower Headers (2)

- MacDon D 140 XL (Width (m): 12.2)
- MacDon R216 SP (Width (m): 5.0)

#### Forage Harvesting > Forage Harvesters > Mounted (1)

- Lacotec LH II

#### Forage Harvesting > Forage Harvesters > Self-Propelled (5)

- CLAAS JAGUAR 990 TERRA TRAC (Minimum power HP: 925; Maximum power HP: 925)
- Fendt Katana (Minimum power HP: 650; Maximum power HP: 847)
- John Deere 9000 Series (Minimum power HP: 770; Maximum power HP: 970)
- KRONE BiG X 1180 (Minimum power HP: 1,156; Maximum power HP: 1,156)
- New Holland FR 780 (Minimum power HP: 775; Maximum power HP: 775)

#### Forage Harvesting > Headers (21)

- CLAAS DIRECT DISC 500 (Width (m): 5.0)
- CLAAS ORBIS 900 (Width (m): 9.0)
- CLAAS PICK UP 300 (Width (m): 3.0)
- John Deere 345 Plus (Width (m): 4.5)
- John Deere 360 Plus (Width (m): 6.0)
- John Deere 375 Plus (Width (m): 7.5)
- John Deere 390 Plus (Width (m): 9.0)
- John Deere 639 Premium (Width (m): 3.0)
- KEMPER 3003 (Width (m): 3.0)
- KEMPER 345 Plus (Width (m): 4.5)
- KEMPER 360 Plus (Width (m): 6.0)
- KEMPER 375 Plus (Width (m): 7.5)
- KEMPER 390 Plus (Width (m): 9.0)
- KRONE EasyFlow 300 S (Width (m): 3.0)
- KRONE X-Collect 900-3 (Width (m): 9.0)
- KRONE XDisc 620 (Width (m): 6.2)
- New Holland 130FB (Width (m): 2.0)
- New Holland 450 SFI (Width (m): 4.5)
- New Holland 600 SFI (Width (m): 6.0)
- New Holland 750 SFI (Width (m): 7.5)
- New Holland 900 SFI (Width (m): 9.0)

#### Forage Harvesting > Header Trailers (3)

- CLAAS DIRECT DISC 500 Trailer
- KEMPER Comfort Support Wheel
- KRONE XDisc 620 Trailer

#### Forage Harvesting > Levelers (1)

- Holaras MES 400 (Width (m): 4.0)

#### Forage Harvesting > Silo Compaction (1)

- Holaras Stego 485 Pro (Width (m): 4.9; Work speed (kph): 5)

#### Grassland > Mowers > Compatible with Tractors (7)

- ELHO Duett 7300 (Width (m): 7.3; Work speed (kph): 20; Required power (hp): 180)
- KUHN GMD 3123 F (Width (m): 3.1; Work speed (kph): 20; Required power (hp): 60)
- KUHN GMD 8730-FF (Width (m): 8.3; Work speed (kph): 20; Required power (hp): 120)
- Samasz KDD 941 STH (Width (m): 9.4; Work speed (kph): 20; Required power (hp): 220)
- Samasz KDF 341 S (Width (m): 3.4; Work speed (kph): 20; Required power (hp): 110)
- Samasz XT 390 (Width (m): 3.9; Work speed (kph): 20; Required power (hp): 100)
- Vermeer TM 1410 (Width (m): 6.3; Work speed (kph): 20; Required power (hp): 110)

#### Grassland > Mowers > Self-Propelled (1)

- KRONE BiG M 450 (Minimal power (hp): 449; Maximal power (hp): 449; Width (m): 10.0)

#### Grassland > Tedders (4)

- KRONE Vendro 820 Highland (Width (m): 8.2; Work speed (kph): 15; Required power (hp): 65)
- PÖTTINGER ALPINHIT 4.4 H (Width (m): 4.4; Work speed (kph): 15; Required power (hp): 30)
- PÖTTINGER HIT 16.18 T (Width (m): 17.0; Work speed (kph): 15; Required power (hp): 100)
- Samasz P8 - 890 (Width (m): 8.9; Work speed (kph): 15; Required power (hp): 60)

#### Grassland > Windrowers (10)

- Anderson Group MERGEPRO 915 (Width (m): 9.2; Work speed (kph): 20; Required power (hp): 140)
- KRONE Swadro S 350 Highland (Width (m): 3.5; Work speed (kph): 15; Required power (hp): 30)
- KRONE Swadro TS 970 (Width (m): 9.7; Work speed (kph): 15; Required power (hp): 80)
- KUHN GA 4731 (Width (m): 4.7; Work speed (kph): 15; Required power (hp): 35)
- OXBO 2340 (Width (m): 12.0; Work speed (kph): 20; Required power (hp): 150)
- PÖTTINGER TOP 1403 C (Width (m): 14.0; Work speed (kph): 15; Required power (hp): 120)
- Reiter RESPIRO R7 rd (Width (m): 7.0; Work speed (kph): 20; Required power (hp): 160)
- Samasz Z2-840 H (Width (m): 8.4; Work speed (kph): 15; Required power (hp): 80)
- SIP Air 300 F Alp (Width (m): 2.5; Work speed (kph): 15; Required power (hp): 100)
- SIP Favorit 254 (Width (m): 2.5; Work speed (kph): 15; Required power (hp): 20)

#### Grassland > Forage Wagons (6)

- BERGMANN SHUTTLE 490 S (Minimal capacity (l): 49,500; Maximal capacity (l): 49,500)
- Fendt Tigo 75 VR D (Minimal capacity (l): 40,500; Maximal capacity (l): 40,500)
- PÖTTINGER BOSS ALPIN 251 (Minimal capacity (l): 16,100; Maximal capacity (l): 16,100)
- PÖTTINGER FARO 4010 D (Minimal capacity (l): 26,000; Maximal capacity (l): 26,000)
- PÖTTINGER JUMBO 8450 DB (Minimal capacity (l): 47,300; Maximal capacity (l): 47,300)
- Schuitemaker Rapide 580V (Minimal capacity (l): 35,000; Maximal capacity (l): 35,000)

#### Grassland > Grassland Care (1)

- Dalbo MaxiRoll 630 Greenline (Width (m): 6.3; Work speed (kph): 11; Required power (hp): 100)

#### Baling > Square Balers (7)

- CLAAS QUADRANT 5300 FC (Work speed (kph): 17; Bale Type: Square; Minimal bale size (cm): 180; Maximal bale size (cm): 240)
- Fendt Squadra 1290 N UD (Work speed (kph): 17; Bale Type: Square; Minimal bale size (cm): 180; Maximal bale size (cm): 240)
- KRONE BiG Pack 1290 HDP II XC (Work speed (kph): 17; Bale Type: Square; Minimal bale size (cm): 180; Maximal bale size (cm): 240)
- KRONE BiG Pack 1290 HDP VC (Work speed (kph): 17; Bale Type: Square; Minimal bale size (cm): 180; Maximal bale size (cm): 240)
- KUHN SB 1290 iD (Work speed (kph): 17; Bale Type: Square; Minimal bale size (cm): 180; Maximal bale size (cm): 240)
- Massey Ferguson MF 1840 (Work speed (kph): 10; Bale Type: Square; Minimal bale size (cm): 120; Maximal bale size (cm): 120)
- Massey Ferguson MF 2370 Ultra HD (Work speed (kph): 17; Bale Type: Square; Minimal bale size (cm): 180; Maximal bale size (cm): 240)

#### Baling > Round Balers > Standard (8)

- Case IH RB 456 HD Pro (Work speed (kph): 17; Bale Type: Round; Minimal bale size (cm): 125; Maximal bale size (cm): 150)
- CLAAS ROLLANT 520 RC (Work speed (kph): 17; Bale Type: Round; Minimal bale size (cm): 125; Maximal bale size (cm): 125)
- GÖWEIL G-1 F125 (Work speed (kph): 17; Bale Type: Round; Minimal bale size (cm): 125; Maximal bale size (cm): 125)
- John Deere V452R (Work speed (kph): 17; Bale Type: Round; Minimal bale size (cm): 125; Maximal bale size (cm): 150)
- KRONE Comprima V 180 XC (Work speed (kph): 20; Bale Type: Round; Minimal bale size (cm): 125; Maximal bale size (cm): 180)
- KRONE VariPack V 190 XC Plus (Work speed (kph): 17; Bale Type: Round; Minimal bale size (cm): 125; Maximal bale size (cm): 180)
- KUHN VB 3190 (Work speed (kph): 17; Bale Type: Round; Minimal bale size (cm): 125; Maximal bale size (cm): 180)
- New Holland Pro-Belt 165 (Work speed (kph): 17; Bale Type: Round; Minimal bale size (cm): 125; Maximal bale size (cm): 150)

#### Baling > Round Balers > With wrapper (5)

- CLAAS ROLLANT 630 RC UNIWRAP (Work speed (kph): 17; Bale Type: Round; Minimal bale size (cm): 125; Maximal bale size (cm): 125; Minimal wrap size (cm): 125; Maximal wrap size (cm): 125)
- Fendt Rotana 160 V Combi (Work speed (kph): 17; Bale Type: Round; Minimal bale size (cm): 125; Maximal bale size (cm): 150; Minimal wrap size (cm): 125; Maximal wrap size (cm): 150)
- GÖWEIL G-1 F125 Kombi (Work speed (kph): 17; Bale Type: Round; Minimal bale size (cm): 125; Maximal bale size (cm): 125; Minimal wrap size (cm): 125; Maximal wrap size (cm): 125)
- John Deere C441R (Work speed (kph): 17; Bale Type: Round; Minimal bale size (cm): 125; Maximal bale size (cm): 125; Minimal wrap size (cm): 125; Maximal wrap size (cm): 125)
- Massey Ferguson MF RB 4160V Protec (Work speed (kph): 17; Bale Type: Round; Minimal bale size (cm): 125; Maximal bale size (cm): 150; Minimal wrap size (cm): 125; Maximal wrap size (cm): 150)

#### Baling > Round Balers > Stationary (1)

- GÖWEIL VARIO-Master V140 (Bale Type: Round; Minimal bale size (cm): 125; Maximal bale size (cm): 150; Minimal wrap size (cm): 125; Maximal wrap size (cm): 150)

#### Baling > Round Balers > Poplar Baler (1)

- Anderson Group BioBaler WB-55 (Work speed (kph): 10)

#### Baling > Round Balers > Self-Propelled (1)

- Vermeer ZR5-1200 (Minimal power (hp): 200; Maximal power (hp): 200; Fuel (l): 333; Work speed (kph): 18; Bale Type: Round; Minimal bale size (cm): 125; Maximal bale size (cm): 180)

#### Baling > Transport > Flatbed Trailers (2)

- Farmtech DPW 1800
- Kröger PWO 24

#### Baling > Transport > Automatic Bale Loaders (4)

- Anderson Group RBM2000 (Capacity (bales): 24)
- Arcusin FSX 63.72
- Arcusin Multipack D14
- Fliegl Schmetterling (Capacity (bales): 2)

#### Baling > Transport > Loader Tools (3)

- Bressel und Lade B50 AR-03
- Bressel und Lade B50 AR-05
- Lizard vGrab

#### Baling > Wrappers (5)

- Anderson Group HYBRID X XTRACTOR (Work speed (kph): 3; Bale Type: Round/Square; Minimal bale size (cm): 125/180; Maximal bale size (cm): 180/180)
- GÖWEIL G1015 (Work speed (kph): 0; Bale Type: Round; Minimal bale size (cm): 125; Maximal bale size (cm): 150)
- GÖWEIL G4010 Q Profi (Work speed (kph): 0; Bale Type: Round/Square; Minimal bale size (cm): 125/180; Maximal bale size (cm): 150/180)
- GÖWEIL G5020 (Work speed (kph): 0; Bale Type: Round; Minimal bale size (cm): 125; Maximal bale size (cm): 150)
- KUHN SW 4014 (Work speed (kph): 0; Bale Type: Round/Square; Minimal bale size (cm): 125/180; Maximal bale size (cm): 150/220)

#### Baling > Miscellaneous > BioBaler Front Bumper (1)

- Anderson Group Bumper

#### Baling > Miscellaneous > Pellet Harvester (1)

- KRONE Premos 5000

#### Baling > Miscellaneous > Premos Bale Shredder (1)

- KRONE Bale Shredder

#### Root Crops > Beet Harvesters > Haulm Topper (1)

- AMITYTECH 3750 Defoliator (Width (m): 6.0; Work speed (kph): 10; Required power (hp): 215)

#### Root Crops > Beet Harvesters > Trailed (1)

- AMITYTECH 2720 Harvester Scrub (Width (m): 6.4; Work speed (kph): 10; Required power (hp): 280; Minimal capacity (l): 6,500; Maximal capacity (l): 6,500)

#### Root Crops > Beet Harvesters > Self-Propelled (3)

- AGRIFAC LightTraxx (Minimum power HP: 469; Maximum power HP: 469; Capacity: 18,500)
- HOLMER Terra Dos 5-40 (Minimum power HP: 652; Maximum power HP: 652; Capacity: 45,000)
- Ropa Tiger 6S (Minimum power HP: 768; Maximum power HP: 768; Capacity: 43,000)

#### Root Crops > Beet Harvester Headers > Headers themselves (2)

- HOLMER HR 6 (Width (m): 2.7)
- Ropa RR-XL 9x45 (Width (m): 4.0)

#### Root Crops > Beet Harvester Headers > Header Trailers (1)

- Ropa RR-XL 9x45 Trailer

#### Root Crops > Beet Loading (1)

- Ropa Maus 5 (Minimum power HP: 354; Maximum power HP: 354)

#### Root Crops > Potato Planters (3)

- Grimme GL 420 (Width (m): 3.0; Work speed (kph): 12; Required power (hp): 150; Minimal capacity (l): 2,665; Maximal capacity (l): 2,665)
- Grimme GL 860 Compacta (Width (m): 6.0; Work speed (kph): 12; Required power (hp): 170; Minimal capacity (l): 8,000; Maximal capacity (l): 8,000)
- Grimme Prios 440 (Width (m): 3.0; Work speed (kph): 12; Required power (hp): 165; Minimal capacity (l): 8,150; Maximal capacity (l): 8,150)

#### Root Crops > Potato Harvesters > Trailed (2)

- Grimme Evo 290 (Width (m): 1.5; Work speed (kph): 10; Required power (hp): 200; Minimal capacity (l): 12,000; Maximal capacity (l): 12,000)
- Ropa KEILER 2 RK22 (Width (m): 1.5; Work speed (kph): 10; Required power (hp): 200; Minimal capacity (l): 9,600; Maximal capacity (l): 10,700)

#### Root Crops > Potato Harvesters > Self-Propelled (2)

- Grimme Ventor 4150 (Minimum power HP: 530; Maximum power HP: 530; Capacity: 22,500)
- Grimme Varitron 470 (Minimum power HP: 460; Maximum power HP: 460; Capacity: 9,600)

#### Vegetables > Vegetable Planters > Rotary Hillers (2)

- Grimme GF 400 (Width (m): 3.0; Work speed (kph): 12; Required power (hp): 160)
- Grimme GF 800 (Width (m): 6.0; Work speed (kph): 12; Required power (hp): 270)

#### Vegetables > Vegetable Planters > Vegetable Planters (2)

- Kverneland Miniair Nova Fold (Width (m): 3.0; Work speed (kph): 18; Required power (hp): 70; Minimal capacity (l): 32; Maximal capacity (l): 32)
- Kverneland Miniair Nova Rigid (Width (m): 3.0; Work speed (kph): 18; Required power (hp): 50; Minimal capacity (l): 16; Maximal capacity (l): 16)

#### Vegetables > Vegetable Harvesters > Pallet-working (2)

- Dewulf GCCI (Width (m): 0.8; Work speed (kph): 10; Required power (hp): 170)
- Dewulf P3CL Profi (Width (m): 0.8; Work speed (kph): 6; Required power (hp): 80)

#### Vegetables > Vegetable Harvesters > With pipe (1)

- Dewulf P3K Profi (Width (m): 0.8; Work speed (kph): 6; Required power (hp): 80)

#### Vegetables > Vegetable Harvesters > With tank (1)

- Dewulf GBC (Width (m): 0.8; Work speed (kph): 10; Required power (hp): 100; Minimal capacity (l): 5,500; Maximal capacity (l): 5,500)

#### Vegetables > Vegetable Harvesters > Self-Propelled (1)

- Dewulf ZKIVSE (Minimum power HP: 450; Maximum power HP: 450)

#### Vegetables > Spinach Harvesters (1)

- Oxbo MKB-4TR (Minimum power HP: 400; Maximum power HP: 400)

#### Vegetables > Green Bean Harvesters (1)

- Oxbo BP2140e (Minimum power HP: 315; Maximum power HP: 315)

#### Vegetables > Pea Harvesters (1)

- Oxbo EPD540e (Minimum power HP: 396; Maximum power HP: 396)

#### Vegetables > Onion Planters (1)

- Monosem MS Electron (Width (m): 4.5; Work speed (kph): 18; Required power (hp): 140; Minimal capacity (l): 27; Maximal capacity (l): 27)

#### Vegetables > Onion Harvesters > Onion Digging (2)

- Holaras UMR 300-FC (Width (m): 2.8; Work speed (kph): 10; Required power (hp): 125)
- Holaras UR 205 (Width (m): 2.8; Work speed (kph): 10; Required power (hp): 90)

#### Vegetables > Onion Harvesters > Onion Picking (2)

- Ropa KEILER 2 RK22 (Width (m): 1.5; Work speed (kph): 10; Required power (hp): 200; Minimal capacity (l): 9,600; Maximal capacity (l): 10,700)
- Grimme Varitron 470 (Minimum power HP: 460; Maximum power HP: 460; Capacity: 9,600)

#### Special Crops > Rice Planters (1)

- Iseki PRJ8D (Minimum power HP: 25; Maximum power HP: 25)

#### Special Crops > Rice Harvesters (1)

- Iseki HJ6130 (Minimum power HP: 130; Maximum power HP: 130)

#### Special Crops > Sugarcane Planters (3)

- Gessner Industries Single Row Billet Planter (Width (m): 1.0; Work speed (kph): 11; Required power (hp): 190; Minimal capacity (l): 4,990; Maximal capacity (l): 4,990)
- Gessner Industries Two Row Billet Planter (Width (m): 2.0; Work speed (kph): 11; Required power (hp): 200; Minimal capacity (l): 9,440; Maximal capacity (l): 9,440)
- TT X2 (Width (m): 3.2; Work speed (kph): 11; Required power (hp): 230; Minimal capacity (l): 17,100; Maximal capacity (l): 17,100)

#### Special Crops > Sugarcane Harvesters (3)

- Case IH Austoft 8800 Multi-Row
- Case IH Austoft 9900
- John Deere CH950

#### Special Crops > Sugarcane Transport (4)

- Massey Ferguson MF 3012 (Minimal capacity (l): 28,000; Maximal capacity (l): 28,000)
- TT Colossus 10.000 (Minimal capacity (l): 20,000; Maximal capacity (l): 20,000)
- TT Colossus 11.500 (Minimal capacity (l): 24,000; Maximal capacity (l): 24,000)
- TT RTB 6000 (Minimal capacity (l): 30,000; Maximal capacity (l): 30,000)

#### Special Crops > Cotton Harvesters (2)

- Case IH Module Express 635
- John Deere CP690

#### Special Crops > Cotton Transport (4)

- Lizard Module 4
- Lizard Module X Semi
- McCormack Cotton Tag Trailer
- McCormack Cotton Wheelie Grab

#### Special Crops > Coffee Cultivation > Harvesters (2)

- Case IH Coffee Express 200 Multi
- Oxbo 9240+

#### Special Crops > Coffee Cultivation > Fungicide Sprayer (1)

- KUHN AFS 600

#### Special Crops > Banana Cultivation > Fungicide Sprayer (1)

- KUHN AFS 600

#### Grapes & Olives > Olive Harvesters > Olive Only (1)

- New Holland Braud 9090X Olive

#### Grapes & Olives > Olive Harvesters > Grape/Olive (1)

- Grégoire GL

#### Grapes & Olives > Grape Harvesters > Grape Only (2)

- ERO Grapeliner Series 7000
- New Holland Braud 9070L

#### Grapes & Olives > Grape Harvesters > Grape/Olive (1)

- Grégoire GL

#### Grapes & Olives > Grape Trailers (2)

- Fuhrmann LWS 12000 (Minimal capacity (l): 12,000; Maximal capacity (l): 12,000)
- Fuhrmann MRWK 6000 (Minimal capacity (l): 6,000; Maximal capacity (l): 6,000)

#### Grapes & Olives > Grape Tools > Pre-pruner (1)

- Provitis MP 122 OCEA (Work speed (kph): 10)

#### Grapes & Olives > Grape Tools > Vineyard sprayer (2)

- Berthoud WinAir 1000 (Capacity (l): 1,000; Width (m): 9.5; Work speed (kph): 15)
- Hardi MERCURY 4000L (Capacity (l): 4,000; Width (m): 4.0; Work speed (kph): 15)

#### Grapes & Olives > Grape Tools > Mulcher (1)

- TMC Cancela TPN 140 (Width (m): 1.4; Work speed (kph): 11; Required power (hp): 70)

#### Grapes & Olives > Grape Tools > Subsoiler (1)

- AGRISEM Disc-O-Vigne V (Width (m): 1.5; Work speed (kph): 11; Required power (hp): 60)

#### Animals > Forage Mixers (5)

- FARESIN Leader PF 2.26 Plus Ecomode (Minimal capacity (l): 26,000; Maximal capacity (l): 26,000)
- FARESIN PF 2.24 Plus (Minimal capacity (l): 24,000; Maximal capacity (l): 24,000)
- KUHN RA 142 (Minimal capacity (l): 11,900; Maximal capacity (l): 11,900)
- KUHN SPW INTENSE 25.2 CL (Minimal capacity (l): 25,000; Maximal capacity (l): 25,000)
- SILOKING TrailedLine 4.0 System 1000+ (Minimal capacity (l): 35,000; Maximal capacity (l): 45,000)

#### Animals > Barrels (4)

- Abi 1600 (Minimal capacity (l): 6,050; Maximal capacity (l): 6,050)
- Abi 550 (Minimal capacity (l): 2,080; Maximal capacity (l): 2,080)
- Lizard MKS 32 (Minimal capacity (l): 32,000; Maximal capacity (l): 32,000)
- Lizard MKS 8 (Minimal capacity (l): 8,000; Maximal capacity (l): 8,000)

#### Animals > Animal Transport (3)

- Fliegl Noah TTW 140
- Kingston Trailers Belvedere
- Wilson Trailer Silverstar

#### Animals > Straw Blowers (2)

- Elmer's Manufacturing Ravage (Minimal capacity (l): 2; Maximal capacity (l): 2)
- KUHN PRIMOR 15070 M (Minimal capacity (l): 2; Maximal capacity (l): 2)

#### Miscellaneous > Weights (24)

- AGCO 1100 (Minimal weight (t): 1.1; Maximal weight (t): 1.1)
- AGCO 1500 (Minimal weight (t): 1.5; Maximal weight (t): 1.5)
- AGCO 2300 (Minimal weight (t): 2.3; Maximal weight (t): 2.3)
- AGCO 650 (Minimal weight (t): 0.65; Maximal weight (t): 0.65)
- Case IH 1000 (Minimal weight (t): 1.0; Maximal weight (t): 1.0)
- CLAAS W 1800 (Minimal weight (t): 1.8; Maximal weight (t): 1.8)
- CLAAS W 600 (Minimal weight (t): 0.6; Maximal weight (t): 0.6)
- CLAAS W 900 (Minimal weight (t): 0.9; Maximal weight (t): 0.9)
- Fendt 3300 (Minimal weight (t): 3.3; Maximal weight (t): 3.3)
- John Deere Front Weight (8R) (Minimal weight (t): 0.98; Maximal weight (t): 2.4)
- John Deere Laforge EZ 1700
- John Deere PickUp 1150 (Minimal weight (t): 1.15; Maximal weight (t): 1.15)
- John Deere PickUp 1800 (Minimal weight (t): 1.8; Maximal weight (t): 1.8)
- John Deere PickUp 900 (Minimal weight (t): 0.9; Maximal weight (t): 0.9)
- Lizard Bull Bar Weight (Minimal weight (t): 0.65; Maximal weight (t): 0.65)
- New Holland 1000 (Minimal weight (t): 1.0; Maximal weight (t): 1.0)
- STEYR 1000 (Minimal weight (t): 1.0; Maximal weight (t): 1.0)
- Tenwinkel B2500 (Minimal weight (t): 2.5; Maximal weight (t): 2.5)
- Tenwinkel FGB 600 (Minimal weight (t): 0.6; Maximal weight (t): 0.6)
- Tenwinkel GUSSCOM 1250 (Minimal weight (t): 1.25; Maximal weight (t): 1.25)
- Tenwinkel PAC-1000 (Minimal weight (t): 1.0; Maximal weight (t): 1.0)
- Tenwinkel PAC-1500 (Minimal weight (t): 1.5; Maximal weight (t): 1.5)
- Tenwinkel PAC-750 (Minimal weight (t): 0.75; Maximal weight (t): 0.75)
- Tenwinkel Top 450 (Minimal weight (t): 0.45; Maximal weight (t): 0.45)

#### Miscellaneous > Belt Systems (11)

- AGI Batco BCX³ 1549
- AGI STORM FX Seed Treater
- AGI Westfield MKX 13-94
- AGI Westfield STX² 10-51
- AGI Westfield UTX 44
- Convey-All 1690
- Grimme RH 24-60
- Grimme SL 80-22 Quantum
- Grimme TC 816
- Lizard S-710
- MERIDIAN TL 12-39

#### Miscellaneous > Winter Equipment > Snow Plows (2)

- Samasz JUMP 320
- Samasz Tornado 252

#### Miscellaneous > Winter Equipment > Salt Spreader (1)

- BREDAL SG2000

#### Miscellaneous > NEXAT > Carrier Vehicle (1)

- NEXAT Carrier Vehicle

#### Miscellaneous > NEXAT > Slurry Module (1)

- Wienhoff Slurry Module

#### Miscellaneous > NEXAT > Distributor (1)

- Evers Agro Toric NX 1400

#### Miscellaneous > NEXAT > Seed Tank (1)

- NEXAT Seedhopper

#### Miscellaneous > NEXAT > Cultivator (1)

- Väderstad Carrier NX

#### Miscellaneous > NEXAT > Seeder (1)

- Väderstad Inspire NX

#### Miscellaneous > NEXAT > Planter (1)

- Väderstad Tempo NX27

#### Miscellaneous > NEXAT > Weeder (1)

- Einböck CHOPSTAR-MAX

#### Miscellaneous > NEXAT > Sprayer (1)

- Dammann SFP22056 - PROFI-CLASS

#### Miscellaneous > NEXAT > Harvester (1)

- NEXAT NEXCO

#### Miscellaneous > NEXAT > Headers (3)

- GERINGHOFF Patriot RotaDisc 2030“B
- GERINGHOFF Xtremeflex Razor 50FT
- MacDon FD250 FlexDraper®

#### Miscellaneous > Miscellaneous > Car Trailer (1)

- STEMA TRIUS

#### Miscellaneous > Miscellaneous > Pallet Lifter (1)

- WIFO HMZ 340/3000

#### Miscellaneous > Miscellaneous > Dolly (1)

- Krampe Dolly 10L

#### Miscellaneous > Miscellaneous > Fuel Transport Trailer (1)

- Thunder Creek Equipment FST 990

#### Miscellaneous > Miscellaneous > Protection Bumper (1)

- Mercedes-Benz Bumper

