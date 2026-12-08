<p align="center">
  <img width="128" height="128" src="assets/icon.png" alt="Neoplasm: Living Infection">
</p>
<h1 align="center">Neoplasm: Living Infection</h1>
<p align="center"><strong>Standalone Living Neoplasm Faction Overhaul for Mindustry v160.7 (Desktop &amp; Android)</strong></p>

<p align="center">
  <a href="https://github.com/moterpro403-cmd/Project-Restoration/releases/latest">
    <img src="https://img.shields.io/github/v/release/moterpro403-cmd/Project-Restoration?style=for-the-badge&label=Latest%20Release" alt="Latest Release">
  </a>
  <a href="https://github.com/moterpro403-cmd/Project-Restoration/releases">
    <img src="https://img.shields.io/github/downloads/moterpro403-cmd/Project-Restoration/total?style=for-the-badge&label=Downloads" alt="Downloads">
  </a>
  <a href="https://github.com/moterpro403-cmd/Project-Restoration/actions">
    <img src="https://img.shields.io/github/actions/workflow/status/moterpro403-cmd/Project-Restoration/commitTest.yml?style=for-the-badge&label=Build" alt="Build Status">
  </a>
</p>

---

## Overview

**Neoplasm: Living Infection** transforms Mindustry's prototype Neoplasm into a self-sustaining, adaptive biological superorganism. Every colony anchors on Steam Vents via **Cardius Hearts**, spreads vascular **Caustic Cords**, mines **Erekir & Serpulo floor and wall ores**, refines **Oxide**, incubates specialized combat broods strictly from mined ore, and learns from every defeat.

---

## Key Features (`v1.5.0` — Living Intelligence & Playable Outbreak)

### 1. Extreme-Yet-Balanced 5-Axis Adaptation, Bio-Strains & Live Intel HUD (`v1.5.0`)
- **5-Axis Tactical Adaptation (Zero Unfair Stat Inflation):** Instead of inflating HP or spamming free units, Neoplasm colonies track real-time player counterplay across 5 axes and adapt their strictly ore-fed brood mix with fair counterable trade-offs:
  - **Air Pivot** *(heavy ground losses)* → shifts to `Rift Squid`, `Kalyx`, `Spore Leech`, and `Pallium`.
  - **Ground Siege** *(heavy AA losses)* → shifts to `Mire Mule`, `Spire Lancer`, `Chitin Carapace`, and `Goliath Behemoth`.
  - **Anti-Turret** *(dense turret killbox)* → shifts to `Hydroclast` busters, `Mortar Sacs`, `Pore Nests`, `Chitin Carapaces`, and `Goliath Behemoths`.
  - **Anti-Water** *(heavy Water/Cryo sprayers)* → grows forward `Synapse Nodes` earlier and shifts to long-range `Spire Lancers` & `Mortar Sacs` that outrange sprayers.
  - **Anti-Fire** *(heavy Fire/Slag firebreaks)* → detours cords around scorched firebreaks and mutates aerial broods to soar straight over thermal trenches.
- **4 Balanced Bio-Strains (Mod Settings):** **Adaptive** *(default dynamic stance)*, **Mycelial Swarm** *(+10% spread / +1 spawner cap / −2 carapace cap)*, **Armored Chitin** *(+2 carapace cap / −8% spread)*, and **Spore Plague** *(+1 Oxide Vat cap / aerial & mortar focus)*.
- **Collapsible Live Colony Intel HUD:** Compact top-left panel (toggleable live in Settings, auto-hides on non-Neoplasm maps) displaying Colony Stage, Bio-Strain, active Adaptation stance, Cardius Hearts, organ count, and Assault Wave / Adrenal timer.
- **Stage 3–4 Heart Death-Throe:** Destroying a mature Cardius Heart triggers a dramatic `64px` corrosive shockwave and pushes surviving Hearts into a frenzy surge — with strictly zero free combat spawns.

### 2. Play-As-Neoplasm Hivemind Directives & 5th Bundled Map (`v1.5.0`)
- **Configurable Cardius Hearts & Forward Synapse Rally Beacons:** When playing as the Neoplasm team (on **`Neoplasm: Containment Breach`** or in Sandbox/Custom), tap any **Cardius Heart** to toggle **Auto-Spread (`ON / HOLD`)**, steer **Assault Waves (`AUTO / HOLD / ASSAULT`)**, override **Brood Focus (`Adaptive / Siege / Air / Anti-Turret`)**, or pin a custom **Rally Point** — and tap any forward **Synapse Node** to shift your swarm's rally point straight to the frontline!

### 3. 1-to-1 Native Neoplasm Artstyle & Full Living Animations (`v1.4.1–v1.5.0`)
- **Every Single Organ & Unit Animated:** All 23 biological structures (including `Synapse Node`, `Chitin Carapace`, `Mortar Sac`, `Oxide Vat`, `Tole`, `Bloom`, `Pore`, all 11 Brood Pods, and directional nutrient flow along active `Caustic Cords`) and all new units (`Spore Leech` flapping fins + pulsing healing sac, `Spire Lancer` recoiling crystal spire, `Goliath Behemoth` snapping mandibles + pulsing dorsal mortars) are rendered in the exact 16-color lineless native Mindustry Neoplasm pixel-art style.

### 4. Fair & Balanced Pacing (Normal / Hard / Nightmare)
- **Playable Early-Game Window:** Balanced Cardius heartbeat tempo (`52f` base / `34f` adrenal), biological **refractory period** (multi-Heart colonies expand reach and resilience without multiplying pulse speed by $N\times$), and **vascular pressure falloff** with distance give players a real early-game window to build drills, walls, and turrets.
- **Realistic Ore Economy & Organ Caps:** Extractors mine at a fair 2-beat cadence with clean 4-tile spacing; brood pods consume realistic ore amounts (`2–6` ore) with proper incubation times (`5s–16s`), and per-Heart organ/brood caps keep swarms challenging yet beatable.
- **Meaningful Difficulty Tiers:** **Normal** (fair balanced strategy), **Hard** (`1.2×` tempo, `1.25×` brood cap), and **Nightmare** (`1.45×` tempo, `1.55×` brood cap) plus live speed/cap sliders in Settings.

### 5. True Global Ground & Air Death Avoidance
- **Split Threat Memory:** Colonies maintain separate `groundThreat` and `airThreat` killzone grids (`160px` diameter radial falloff) so fortified ground chokes don't deter flyers and anti-air nests don't stall ground armor.
- **Global Flowfield Rerouting:** Ground death killzones feed directly into custom colony flowfields, rerouting swarms, Vesicles, and spreading cords around fortified lanes from across the map.
- **Multi-Probe AA Flanking:** Flying units (`Rift Squid`, `Kalyx`, `Spore Leech`, `Pallium`, `Matte`) sample a 7-angle × 2-depth probe fan to weave around anti-air clusters.
- **Live Tactical Threat Overlay:** Toggleable in Mod Settings to visualize live Ground vs. Air heatmaps, assault rally beacons, and 5-axis adaptation badges right on the map.

### 6. Strictly Ore-Fed Biological Economy & Elemental Counterplay
- **Zero Free Combat Spawns:** Hearts only produce non-combat **Vesicles** (paced by a colonization cooldown) to claim open Steam Vents. Every combat unit — and every **Matte Carrier** — requires mined ore pumped through vascular cords into brood pods.
- **Floor & 4-Side Wall Ore Drilling:** **Caustic Extractors** automatically grow on and mine both floor ores (`beryllium`, `tungsten`, `copper`, `lead`, `coal`, `titanium`, `thorium`) and solid wall ores (`graphiticWall`, etc.).
- **Water/Cryo Caustic Reactions & Fire/Slag Thermal Cauterization:** Water/cryofluid puddles and turrets slow and damage Neoplasm organs; destroying Neoplasm with fire/slag cauterizes tiles for 15 seconds to block regrowth; severing supply veins visibly darkens and withers downstream branches.

### 7. Mobile-Optimized Performance, Save/Load & Multiplayer Sync
- **Frame-Rate-Independent Heartbeats & Android-Ready CPU Budget:** Staggered radar scans, O(1) ore checks, 5Hz throttled turret targeting, and cached rendering keep **1,800+ active cords at `~0.23 ms/tick`** (tested down to 10 FPS).
- **Full Save/Load (v2) & Multiplayer Sync:** Persists colony stage, threat grids, all 5 adaptation telemetry channels, player hivemind directives, adrenal/assault timers, cauterized tiles, incubation progress, Synapse heal cycles, and turret veteran combat beats via Mindustry's native `CustomChunk` & building serializers.

---

## Bundled Playable Maps

All 5 maps are bundled inside the mod JAR and work out of the box in **Attack**, **Survival**, and **Sandbox** modes:

1. **`Neoplasm: Canyon Containment`** *(Erekir, 140×110)* — Twin canyon corridors + northern flank ridge designed to showcase global death-avoidance rerouting and assault waves.
2. **`Neoplasm: Shattered Atolls`** *(Erekir, 140×120)* — Volcanic island archipelago separated by deep water and slag trenches showcasing ore-fed **Matte** airlifts across barriers.
3. **`Neoplasm: Serpulo Outbreak`** *(Serpulo, 140×120)* — Classic Serpulo river valley showcasing Serpulo ore mining, river water caustic turrets, and thermal firebreaks.
4. **`Neoplasm: Obsidian Caldera`** *(Erekir, 150×130)* — Massive volcanic caldera ring with a central tungsten crater, slag moats, and long siege lanes showcasing Stage 3–4 `Goliath Behemoth` & `Pallium` clashes.
5. **`Neoplasm: Containment Breach`** *(Erekir, 140×120 — Play-As-Neoplasm!)* — Reverse-outbreak scenario where **YOU command the Neoplasm** breaking out of a fortified human quarantine basin using Cardius Heart directives, forward Synapse rally beacons, and living vascular arteries!

---

## Live Mod Settings

Open **Settings → Neoplasm: Living Infection** in-game to tune everything live:
- **Infection Speed** (`50% – 200%`)
- **Brood Cap Multiplier** (`50% – 200%`)
- **Infection Aggression** (`Normal / Hard / Nightmare`)
- **Biological Strain** (`Adaptive / Mycelial Swarm / Armored Chitin / Spore Plague`)
- **Global Death Avoidance** (`ON / OFF`)
- **Coordinated Assault Waves** (`ON / OFF`)
- **Elemental Counterplay** (`ON / OFF`)
- **Mine Serpulo Ores** (`ON / OFF`)
- **Colony Intel HUD** (`ON / OFF`)
- **Tactical Threat Overlay** (`ON / OFF`)
- **Colony Event Alerts** (`ON / OFF`)

---

## Roster

- **23 Biological Structures:** `Cardius Heart`, `Caustic Cord`, `Caustic Extractor`, `Oxide Vat`, `Synapse Node`, `Chitin Carapace`, `Tole Spitter`, `Bloom Nest`, `Mortar Sac`, `Pore Missile Nest`, `Caustic Mine`, `Renale Brood Pod`, `Worm Brood Sac`, `Mire Mule Pod`, `Rift Squid Pod`, `Immitis Arc Pod`, `Kalyx Hive Pod`, `Immitis Hydro Pod`, `Matte Airlift Pod`, `Spore Leech Pod`, `Spire Lancer Pod`, `Apex Pallium Incubator`, `Apex Behemoth Incubator`.
- **13 Biological Units:** `Vesicle`, `Matte Carrier`, `Caustic Worm`, `Mire Mule`, `Immitis Stalker`, `Rift Squid`, `Kalyx Swarmer`, `Hydroclast`, `Spore Leech`, `Spire Lancer`, `Pallium`, `Goliath Behemoth`, `Pore Missile` (plus threat-aware AI hooks for vanilla `Renale` & `Latum`).

---

## Installation & Building

### Install (Desktop & Android)
1. Download the latest `Project-Restoration.jar` from [Releases](https://github.com/moterpro403-cmd/Project-Restoration/releases/latest) (pre-dexed with Android D8 for mobile compatibility).
2. In Mindustry: **Mods → Import Mod → Import File** and select `Project-Restoration.jar`.

### Build from Source
```bash
# Desktop JAR
./gradlew jar

# Combined Desktop + Android (D8 dexed) JAR (requires ANDROID_HOME)
./gradlew deploy
```

---

## Credits

Built upon the original **Project-Restoration** v8 Neoplasm prototype by **VvSeanGtvV** and contributors, refactored and overhauled into a standalone living-faction mod for Mindustry `v160.7`.