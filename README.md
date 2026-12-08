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

## Key Features (`v1.4.0` — Bio-Evolution Expansion)

### 1. New Bio-Evolution Content (`v1.4.0`)
- **6 New Biological Structures (23 total):**
  - **`Synapse Node`** *(2×2 Living Vascular Relay)* — Grows along extended Stage 2+ arteries to refresh heartbeat pressure (`relayHopDist = 6`) and emit periodic bioluminescent mend pulses healing nearby Neoplasm structures & troops.
  - **`Chitin Carapace`** *(2×2 Armored Bio-Wall)* — Mutates along high-threat frontlines; absorbs lasers, regenerates on heartbeats, corrodes adjacent enemy blocks, and ruptures into a caustic neoplasm splash when broken.
  - **`Mortar Sac`** *(3×3 Caustic Artillery)* — Stage 2+ siege organ that arcs corrosive bile shells over walls with automatic range scaling to bombard enemy turrets and ground defenses.
  - **3 Strictly Ore-Fed Brood Pods:** `Spore Leech Pod` (`beryllium + oxide`), `Spire Lancer Pod` (`graphite + oxide`), and `Apex Behemoth Incubator` (`graphite + tungsten`).
- **3 New Biological Units (13 total):**
  - **`Spore Leech`** *(Stage 2+ Flying Bio-Medic)* — Escorts wounded assault broods with a `RepairFieldAbility` pulse while draining hostiles with a caustic `SapBulletType` beam.
  - **`Spire Lancer`** *(Stage 2+ Four-Legged Piercing Sniper)* — Long-range ground-and-air crystalline walker firing piercing violet needles (`pierceCap = 3`) that punish clustered formations and flyers.
  - **`Goliath Behemoth`** *(Stage 3–4 Six-Legged Ground Apex Juggernaut)* — Heavily armored ground counterpart to aerial `Pallium`, featuring twin dorsal caustic siege mortars, close-range incendiary magma-bile bursts, leg trample splash, and adaptive Apex counter-picking when AA shreds aerial swarms.

### 2. Fair & Balanced Pacing (Normal / Hard / Nightmare)
- **Playable Early-Game Window:** Balanced Cardius heartbeat tempo (`52f` base / `34f` adrenal), biological **refractory period** (multi-Heart colonies expand reach and resilience without multiplying pulse speed by $N\times$), and **vascular pressure falloff** with distance give players a real early-game window to build drills, walls, and turrets.
- **Realistic Ore Economy & Organ Caps:** Extractors mine at a fair 2-beat cadence with clean 4-tile spacing; brood pods consume realistic ore amounts (`2–6` ore) with proper incubation times (`5s–16s`), and per-Heart organ/brood caps keep swarms challenging yet beatable.
- **Meaningful Difficulty Tiers:** **Normal** (fair balanced strategy), **Hard** (`1.2×` tempo, `1.25×` brood cap), and **Nightmare** (`1.45×` tempo, `1.55×` brood cap) plus live speed/cap sliders in Settings.

### 3. True Global Ground & Air Death Avoidance
- **Split Threat Memory:** Colonies maintain separate `groundThreat` and `airThreat` killzone grids (`160px` diameter radial falloff) so fortified ground chokes don't deter flyers and anti-air nests don't stall ground armor.
- **Global Flowfield Rerouting:** Ground death killzones feed directly into custom colony flowfields, rerouting swarms, Vesicles, and spreading cords around fortified lanes from across the map.
- **Multi-Probe AA Flanking:** Flying units (`Rift Squid`, `Kalyx`, `Spore Leech`, `Pallium`, `Matte`) sample a 7-angle × 2-depth probe fan to weave around anti-air clusters.
- **Live Tactical Threat Overlay:** Toggleable in Mod Settings to visualize live Ground vs. Air heatmaps, assault rally beacons, and brood adaptation tags right on the map.

### 4. Strictly Ore-Fed Biological Economy
- **Zero Free Combat Spawns:** Hearts only produce non-combat **Vesicles** (paced by a colonization cooldown) to claim open Steam Vents. Every combat unit — and every **Matte Carrier** — requires mined ore pumped through vascular cords into brood pods.
- **Floor & 4-Side Wall Ore Drilling:** **Caustic Extractors** automatically grow on and mine both floor ores (`beryllium`, `tungsten`, `copper`, `lead`, `coal`, `titanium`, `thorium`) and solid wall ores (`graphiticWall`, etc.).
- **Omnidirectional Demand Routing:** Cords propagate shortest-hop demand gradients across all 4 biological tiers (**Base**, **Heavy**, **Oxide**, **Apex**) and swap deadlocked items cleanly.

### 5. Adaptive Colony Intelligence & Tactics
- **4-Stage Colony Evolution:** Colonies mature organically from Stage 1 (T1 skirmishers & Tole spitters) to Stage 2 (Synapse Nodes, Mortar Sacs, Bloom Nests, Spore Leeches, Spire Lancers, Kalyx, Hydroclast), Stage 3 (Pore Missile Nests, Apex Pallium & Goliath Behemoth Incubators), and Stage 4 as real infrastructure scales up.
- **Coordinated Assault Waves:** Skirmishers rally at a forward frontier point and push together in synchronized waves instead of trickling in solo.
- **Adaptive Brood Counter-Picking:** Heavy ground casualties pivot mutations toward air and anti-turret broods (`Rift Squid`, `Kalyx`, `Spore Leech`, `Hydroclast`, `Pallium`); heavy AA casualties pivot toward armored ground siege (`Mire Mule`, `Spire Lancer`, `Immitis Stalker`, `Goliath Behemoth`).
- **Ore-Fed `Matte` Airlifts:** When distant or cliff/water-blocked Steam Vents exist, colonies mutate a **Matte Airlift Pod** from mined heavy ore to ferry stranded Vesicles over barriers.
- **Adrenal Surges & Artery Self-Healing:** Combat damage charges Adrenal Surges that spike heartbeat tempo, brood aggression, and regeneration; destroyed cord arteries leave heal hints that stitch back once threat subsides.

### 6. Elemental Counterplay & Living-World Mechanics
- **Water & Cryofluid Caustic Reactions:** Water/cryofluid puddles and Wave/Tsunami turrets trigger caustic reactions on Neoplasm structures, dealing bonus damage and slowing pulse & incubation speed.
- **Fire & Slag Thermal Cauterization:** Destroying Neoplasm with fire, slag, or burning weapons cauterizes the scorched tile for 15 seconds, visibly blocking instant cord regrowth and steering cord flowfields around firebreaks.
- **Vein Severing Necrosis:** Cutting a supply cord visibly darkens and withers starved downstream branches before they die off, rewarding surgical strikes on ore arteries.

### 7. Mobile-Optimized Performance, Save/Load & Multiplayer Sync
- **Frame-Rate-Independent Heartbeats:** Monotonic pulse-wave handoff keeps colonies thriving even at low mobile FPS (tested down to 10 FPS).
- **Android-Ready CPU Budget:** Staggered radar scans, O(1) ore checks, 5Hz throttled turret targeting, and cached rendering keep **3,000+ active cords under `0.6 ms/tick`**.
- **Full Save/Load & Multiplayer Support:** Persists colony stage, threat grids, adrenal/assault timers, cauterized tiles, incubation progress, Synapse heal cycles, and turret veteran combat beats via Mindustry's native `CustomChunk` & building serializers, plus live host→client binary sync.

---

## Bundled Playable Maps

All 4 maps are bundled inside the mod JAR and work out of the box in **Attack**, **Survival**, and **Sandbox** modes:

1. **`Neoplasm: Canyon Containment`** *(Erekir, 140×110)* — Twin canyon corridors + northern flank ridge designed to showcase global death-avoidance rerouting and assault waves.
2. **`Neoplasm: Shattered Atolls`** *(Erekir, 140×120)* — Volcanic island archipelago separated by deep water and slag trenches showcasing ore-fed **Matte** airlifts across barriers.
3. **`Neoplasm: Serpulo Outbreak`** *(Serpulo, 140×120)* — Classic Serpulo river valley showcasing Serpulo ore mining, river water caustic turrets, and thermal firebreaks.
4. **`Neoplasm: Obsidian Caldera`** *(Erekir, 150×130)* — Massive volcanic caldera ring with a central tungsten crater, dual arterial land bridges, slag moats, and long-range siege lanes designed to showcase `Synapse Nodes`, `Chitin Carapaces`, `Mortar Sacs`, `Spire Lancers`, `Spore Leeches`, and Stage 3–4 `Goliath Behemoth` / `Pallium` apex clashes.

---

## Live Mod Settings

Open **Settings → Neoplasm: Living Infection** in-game to tune everything live:
- **Infection Speed** (`50% – 200%`)
- **Brood Cap Multiplier** (`50% – 200%`)
- **Infection Aggression** (`Normal / Hard / Nightmare`)
- **Global Death Avoidance** (`ON / OFF`)
- **Coordinated Assault Waves** (`ON / OFF`)
- **Elemental Counterplay** (`ON / OFF`)
- **Mine Serpulo Ores** (`ON / OFF`)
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