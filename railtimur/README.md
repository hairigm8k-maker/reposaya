# Railtimur

A browser train simulator for the Gombak – Kota Bharu ECRL corridor. The static release is served from /railtimur/ on Cloudflare Pages. Keep game.js, style.css, mark.svg, index.html and assets/ together. No remote script or game service is required. Open through an HTTP server with WebGL 2 and DecompressionStream support.

## Driving

Choose a departure, destination, service, time and weather. The reverse direction uses the same mapped line. Boarding lasts 120 seconds at the origin and each intermediate stop. The doors close automatically before departure. D operates them during the closing announcement until the final four seconds. The train stays at the terminus. Pause, incomplete track loading and an emergency hold suspend the countdown.

Journey starts with driver assistance enabled. A toggles it outside challenge mode. Press the arrow keys to take over and select a power or brake notch. 0 coasts. Space applies the emergency brake and releases it at rest. Stop within 6 metres of the platform marker. The doors open on the platform side.

The recorded announcements play before departure, on approach and at arrival. A browser voice announces individual station names where available. The HUD also displays the station name. Audio uses the supplied recordings, including an excerpt from the Kota Bharu recording as a general reminder on approach and a single blast from the horn recording.

C changes view. Drag to look around and double click to recenter. H sounds the horn, W controls the wiper, L changes lights, R controls announcements and T cycles the time scale. The skip button moves to the approach outside challenge mode. Skipped kilometres do not count towards the driver's distance. Esc opens pause and save. Progress and settings are local to this browser.

The supplied 150 m six-car EMU is the only available consist. The train selector also chooses its initial camera. Challenge scoring awards 1,000 per stop and a 250-point bonus within 2 metres, with penalties for speeding, lateness, emergency braking and retries.

## Maintenance

Use Node.js and npm in this directory. Run npm ci and npm run build to compile main.mjs and its modules. Commit game.js together with the source. Run npm test to check the compressed asset references, emergency brake and assisted stops in both directions. The release assets are already packed. To rebuild them, run npm run assets -- <source-directory> with the original ECRL_MALAYSIA_523KM_AAA_WORLD, AUDIO and ECRL_150m_6Car_FullInterior.glb in that folder. A .bin file contains gzip data. The loader inflates the data locally before parsing GLB or the track spline. Keep the textures folder under assets.

The v1.1 packer also needs tree.glb, pokoktepi.glb, realistic_grass.glb, horn.mp3, trainriding(inside).mp3 and bila, train sampai.mp3 at the source root. Install FFmpeg or set FFMPEG to its executable. Atlas baking uses Edge by default or the Playwright channel in BROWSER_CHANNEL. [Plant credits](assets/plants.txt) cover the new foliage and grass. Only the adapted game assets belong in the release.

## Scope and attribution

The world uses the supplied environment prototype 0.3.0. The measured path is 518.518 km between mapped station anchors. The 523 km figure refers to the original project extent. Architecture, clearance, grades, vehicles, scenery, driver assistance and signalling are approximations for entertainment. This simulator has no operational or training approval. Passenger and road activity is animated scenery. The simulation does not model dispatch, other train movements, individual passenger journeys or a certified train protection system.

Map data © OpenStreetMap contributors under ODbL 1.0. See [data credits](assets/credits.txt), [alignment data](assets/alignment.json), and [software and font notices](assets/licenses.txt). The development asset packer uses the supplied railway and sound files. The menu artwork was prepared with the built-in ImageGen tool and encoded as assets/menu.webp.

## Menu artwork prompt

Edit the supplied GAME MENU screenshot into a clean, full-bleed, photorealistic cinematic game background plate. Remove ALL UI overlay, logo in corner, lettering overlays, profile box, buttons, borders, footer and dark filter, restoring the natural environment behind. Retain ECRL lettering on the actual train. Keep the beautiful Malaysian tropical jungle mountains at sunrise, misty golden layered mountain ridges, sun reflected in winding river at right, curving railway viaduct and gleaming blue and white ECRL electric train. Preserve the composition with the train nose at 66% across and 66% down and the train receding left on rails, dynamic three-quarter view, crisp physical detail, realistic reflections and track, generous scenery extending to all four edges, 16:9 landscape wallpaper. No interface, no text except train livery, no watermark.
