# Dust & Daybreak

An original third person western adventure prototype built with Vite, strict TypeScript, Three.js, Cannon-es, and the Web Audio API. The existing Godot project in `../game` is left intact.

## Play

From this directory, run:

```powershell
npm install
npm run dev
```

Open the local URL printed by Vite. For a production build, run `npm run build`; to serve that build locally, run `npm run preview`.

The production build registers a service worker that caches the shell and same-origin assets as they are used. After the game has been opened online once and its assets have loaded, the browser can launch the cached single-player build offline. Browser storage must remain enabled for saves and graphics preferences. Vite development mode intentionally skips service-worker caching so hot reload does not serve stale code.

## Controls

- `I` opens the satchel and crafting recipes.
- Visit the Willow Kitchen Garden in the west clearing (or use its map travel marker) and press `E` at a bed to plant, water, or harvest. Crops take about 90 seconds of active play to mature.
- Press `E` at the garden workbench to open crafting. Garden progress and supplies are saved locally.

- `WASD` or arrow keys move, `Shift` sprint or gallop
- Hold `C` to crouch and move quietly at a reduced speed
- Mouse move to look, right mouse to aim, left mouse to fire
- `E` interact, `R` reload, `1`–`3` switch weapons
- `4` field dressing, `5` provisions, `6` stamina tonic (`Z` and `X` also use dressings and provisions)
- `Tab` weapon wheel with dual revolvers, rolling-block rifle, hunting bow and dynamite
- `Q` focus mode, `V` trail sense, `H` whistle for your horse
- `M` county map and mission journal, `Esc` pause
- Open **Graphics** from the title screen or pause menu to choose Ultra, High, Medium or Low, then adjust render scale, FXAA, shadow resolution, texture filtering, draw distance, foliage density, atmospheric fog, adaptive resolution and frame-rate cap. Settings save locally. VSync remains controlled by the browser and display.
- `E` at the Willow Camp ledger for ammo, medical and stew supplies
- Visit the Clothier in Cinderwash (near the chapel) and press `E` to buy or equip six reference-inspired western outfits: Daybreak Duster, Blackwood Ranger, Whitewater Scout, Fringed Trailcoat, Shadow Rider and High Country Vest. Ownership and the equipped outfit are saved locally; old outfit save IDs map to the replacement catalog.
- At the Cinderwash Stables, press `E` to purchase and select horse variants or browse repeatable paid deliveries. Follow the amber delivery marker and press `E` at the destination to collect payment.
- Residents appear at home or on train journeys, and children play near the schoolhouse. Town and station crowds draw from the scanned male player rig, two separate CC0 male/female rigs with authored walk and run clips, and the Michelle civilian model. Western hats attach to each rig's head bone.
- The Willow Kitchen Garden has additional planted beds ready to harvest. Use `E` at a bed to inspect it.

## Public railway

The county train serves Red Wash Canyon, Willow Camp, Cinderwash Junction and South Mesa, then connects to the wider regional rail network. Open the map with `M` to see the route, train position and live timetable. The HUD shows the next arrival or departure countdown. The timetable advances during active play.

Walk to a station platform and press `E` beside an open passenger door to board. Press `E` near a seat to sit or stand, and at a door during a stop to leave. Town chairs and station benches also support sitting.

Visit a station office to accept the freight heist or passenger rescue. Collect the gold and silver shipments from the rear freight cars for the heist, then deliver them to a freight desk. For the rescue, help three passengers step onto the platform during the longer Cinderwash Junction stop and report to a passenger aid desk. Mission progress is saved locally.

## Valley and ridge

The county map includes travel buttons for the hotel, bank, Willowwater Lodge, both cable stations and Blackstone Coal Mine. Travel is available while on foot.

The county map also provides direct travel to Willow Camp and Red Wash Canyon. The Willow Camp ledger funds ammo wagon resupply, medical supplies and stew. Stew restores the cores and temporarily fortifies them against damage.

Cinderwash now includes a saloon, blacksmith, chapel and ranch house. Talk to the saloon keeper to play blackjack for a $5 stake. The CC0 horse model now uses a runtime four-leg skeletal rig with separate walk, trot, gallop, jump, head and tail motion, plus body bounce and saddle bags.

Accept the river cleanup at the lodge, inspect the ridge cableway from the valley station, or load and dispatch the mine cart for the foreman. Press `E` at a docked cable car to ride and again at a terminal to exit. The journal tracks each assignment.

Rent an upstairs hotel room from the clerk or at its bedside. Order room service in the rented room and collect the meal when the attendant arrives. Bank services at the teller or safe support deposits, withdrawals and a stolen-funds recovery assignment. Balances and mission progress are saved locally.

Right-click narrows the camera view and enables a small target assist near the reticle. Shots use a visible tracer, stop at solid cover, and damage targets at the reticle. Caliber-specific Web Audio gunshots gain a filtered echo near Red Wash Canyon, and reloads have metallic handling sounds. The quick bar shows three weapon slots and three supply slots; bandit loot can replenish ammunition, food, dressings, and tonics. The canvas follows the browser viewport and device pixel ratio; a 1920×1080 fullscreen viewport renders at Full HD. Walking and riding accelerate and brake, characters and the horse track terrain height, and buildings have walkable door openings with solid wall collision.

Read the bounty board in Cinderwash, follow the marker into Red Wash Canyon, then return to Sheriff Bell for the reward. After that, the board opens five recovery contracts across the county. Pick up each marked cache and bring it back for payment. The map journal tracks contract progress. Try the three-plate shooting range beside Willow Camp for a repeatable accuracy activity. Progress is saved in local storage.

## Scope and known limitations

This is an original playable browser-game vertical slice, not a finished AAA production. It includes a third-person player, an original six-outfit wardrobe, horse riding, revolver/rifle/bow combat, a scripted multi-chapter story, county contracts, train journeys, streamed frontier regions, local wildlife, day/night lighting, HUD/map/journal, and browser saves. Town and station populations use multiple rigged human assets with authored locomotion clips. The world map groups the streamed destinations into four macroregions: Golden Valley, Snowbound Frontier, Western Heartland and Desert Frontier. The playable valley has a winding river, surrounding alpine terrain, a snow-touched northern slope, instanced pines and a deer/elk clearing; the streamed forest and desert regions also have denser layered conifers and procedural dunes. The supplied landscape GIFs guide the title artwork and environment design; live terrain is generated in 3D.

Known limitations: the app uses TypeScript/Vite with direct DOM UI rather than React, and Cannon-es rather than Rapier. The player and story cast still share the Nathan face mesh; the crude projected beard pieces have been removed, so facial variation remains limited. Outfits are fitted skinned layers rather than bespoke cloth meshes. Terrain and vegetation are procedural and stylized rather than high-resolution scanned assets. The graphics panel controls renderer resolution, FXAA, shadow-map size, anisotropic texture filtering, draw distance, instanced foliage count, fog and frame pacing; it does not yet change source texture resolution or provide motion blur/VSync switches. Fog is not volumetric, weather is limited, there are no footprints, fishing is not implemented, and browser-device performance has not been benchmarked. The four macroregions currently group seven streamed destination zones; this is not yet the full expanded map and activity density in the final production specification.

## Verification

`npm run build` runs TypeScript checking and creates the Vite production bundle. A live browser render has not been verified in this environment because the available computer-use browser tool rejected the local URL as unsupported by its URL policy. No claim of a 60 FPS target or full AAA feature completion is made.

## Asset credit

See [ASSET_SOURCES.txt](./ASSET_SOURCES.txt) for the required credit for the bundled Renderpeople character model and the CC0 Poly Haven material maps.
