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

## Key Features (`v1.6.0` — Expanded Infection & Bio-Evolution)

### 1. New Living Infection Organs, Units & Stage 4 `Hive Sovereign` Boss (`v1.6.0`)
- **Spore Cyst (`2×2`, Stage 2+):** Ore-fed forward spore launcher that arcs pressurized Living Spore Pods over walls and gaps, splashing corrosion and rooting a fresh `Caustic Cord` on clean, un-cauterized ground!
- **Digestive Maw (`2×2`, Stage 2+):** Animated snapping frontline acid pit that dissolves touching enemy walls/units and reclaims raw base ore into connected arteries whenever enemies fall within `96px`.
- **Hive Sovereign (`5×5`, Stage 4 Boss — Max 1 Per Colony):** Monumental 3-layer animated Overmind pacemaker (`4,200 HP`) with telegraphed dual spore mortar barrages and a gentle guardian mend aura. Slaying it triggers a **12-second colony-wide Vascular Shock** that halts adrenal surges and stalls enemy spread!
- **2 New Animated Bio-Units (15 Total):** **Blight Mite** (fast 4-legged base-ore flanker skitterer) & **Venom Weaver** (6-legged Stage 2–3 corrosive arachnid with a pulsing dorsal venom sac and friendly mend aura) — plus **Living Ground Creep** organically pulsing beneath mature colony hubs.

### 2. Earned 3-Tier Mutation Tree & Rival Colony Bio-Wars (`v1.6.0`)
- **Balanced Stage 2 / 3 / 4 Mutations (Clear Counterable Trade-Offs):**
  - **Stage 2:** *Hydrophobic Bark* (`-40%` water penalty, `-12%` cord spread) vs. *Vascular Overdrive* (`+18%` ore pulse tempo, `+15%` cord damage taken).
  - **Stage 3:** *Volatile Spores* (fallen ground troops pop acid splash, `+10%` incubation time) vs. *Chitin Symbiosis* (`+35%` Synapse mend & `+2` relay reach, `+15%` thermal burn vulnerability).
  - **Stage 4:** *Deep-Root Mycelium* (bridges shallow water & faster firebreak recovery, `+2` rally threshold) vs. *Apex Broodlink* (`-2` rally threshold for tighter apex waves, `+8%` idle Heart interval).
- **Player Choice & AI Adaptation:** Play-As-Neoplasm players pick unlocked mutations directly on any `Cardius Heart` or `Hive Sovereign`; AI colonies auto-pick whichever mutation counters your defenses!
- **Independent Rival Bio-Strains:** Multiple Neoplasm teams on the same map automatically run distinct strains, clash over vents/ores, and appear on the Live Colony Intel HUD.

### 3. Extreme-Yet-Balanced 5-Axis Adaptation, Bio-Strains & Live Intel HUD (`v1.5.0`)
- **5-Axis Tactical Adaptation (Zero Unfair Stat Inflation):** Instead of inflating HP or spamming free units, Neoplasm colonies track real-time player counterplay across 5 axes (`Air Pivot`, `Ground Siege`, `Anti-Turret`, `Anti-Water`, `Anti-Fire`) and adapt their strictly ore-fed brood mix with fair counterable trade-offs.
- **4 Balanced Bio-Strains (Mod Settings):** **Adaptive** *(default dynamic stance)*, **Mycelial Swarm**, **Armored Chitin**, and **Spore Plague**.
- **Collapsible Live Colony Intel HUD:** Compact top-left panel (toggleable live in Settings, auto-hides on non-Neoplasm maps) displaying Colony Stage, Bio-Strain, active Adaptation stance, active Mutation Tree (`H/S/R`), Sovereign/Shock status, rival colony count, Hearts/Organs, and Assault Wave status.
- **Stage 3–4 Heart Death-Throe:** Destroying a mature Cardius Heart triggers a dramatic `64px` corrosive shockwave and pushes surviving Hearts into a frenzy surge — with strictly zero free combat spawns.

### 4. Play-As-Neoplasm Hivemind Directives (`v1.5.0–v1.6.0`)
- **Configurable Cardius Hearts, Hive Sovereign & Forward Synapse Rally Beacons:** When playing as the Neoplasm team (on **`Neoplasm: Containment Breach`** or in Sandbox/Custom), tap any **Cardius Heart** to toggle **Auto-Spread (`ON / HOLD`)**, steer **Assault Waves (`AUTO / HOLD / ASSAULT`)**, override **Brood Focus (`Adaptive / Siege / Air / Anti-Turret`)**, pin a custom **Rally Point**, or select unlocked **Stage 2 / 3 / 4 Mutations** — and tap any forward **Synapse Node** to shift your swarm's rally point straight to the frontline!

### 5. 1-to-1 Native Neoplasm Artstyle & Full Living Animations (`v1.4.1–v1.6.0`)
- **Every Single Organ & Unit Animated:** All **28** biological structures and **15** units (`88` audited sprites) are rendered in the exact 16-color lineless native Mindustry Neoplasm pixel-art style with zero black outlines.

### 6. Fair & Balanced Pacing, Death Avoidance, Elemental Counterplay & Save/Load v3
- **Playable Early-Game Window & Difficulty Tiers:** Normal / Hard / Nightmare scaling, biological refractory period, vascular pressure falloff, and strict ore-only troop production (zero free combat troops).
- **Global Ground & Air Death Avoidance:** Split `groundThreat` and `airThreat` killzone grids reroute tendrils, swarms, and multi-probe flanking flyers around fortified choke points.
- **Water/Cryo Caustic Reactions & Fire/Slag Thermal Cauterization:** Water/cryo slows & damages organs; fire/slag cauterizes tiles to block regrowth.
- **Mobile-Optimized Performance, Save/Load (v3) & Multiplayer Sync:** Persists colony stage, threat grids, all 5 adaptation channels, per-team strains, 3-tier Mutation Tree selections, Sovereign Vascular Shock, player directives, cauterized tiles, and organ timers via native Mindustry `CustomChunk` & building serializers.

---

## Bundled Playable Maps

All 6 maps are bundled inside the mod JAR and work out of the box in **Attack**, **Survival**, and **Sandbox** modes:

1. **`Neoplasm: Canyon Containment`** *(Erekir, 140×110)* — Twin canyon corridors + northern flank ridge designed to showcase global death-avoidance rerouting and assault waves.
2. **`Neoplasm: Shattered Atolls`** *(Erekir, 140×120)* — Volcanic island archipelago separated by deep water and slag trenches showcasing ore-fed **Matte** airlifts across barriers.
3. **`Neoplasm: Serpulo Outbreak`** *(Serpulo, 140×120)* — Classic Serpulo river valley showcasing Serpulo ore mining, river water caustic turrets, and thermal firebreaks.
4. **`Neoplasm: Obsidian Caldera`** *(Erekir, 150×130)* — Massive volcanic caldera ring with a central tungsten crater, slag moats, and long siege lanes showcasing Stage 3–4 `Goliath Behemoth` & `Pallium` clashes.
5. **`Neoplasm: Containment Breach`** *(Erekir, 140×120 — Play-As-Neoplasm!)* — Reverse-outbreak scenario where **YOU command the Neoplasm** breaking out of a fortified human quarantine basin guarded by 5 live self-sustaining human bunkers!
6. **`Neoplasm: Symbiont Rift`** *(Erekir, 150×130 — 3-Way Bio-War!)* — Two rival Neoplasm colonies running independent Bio-Strains clash across a central Tungsten & Steam Vent Rift while threatening your southern citadel!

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

- **28 Biological Structures:** `Cardius Heart`, `Hive Sovereign` *(5×5 Boss)*, `Caustic Cord`, `Caustic Extractor`, `Oxide Vat`, `Synapse Node`, `Chitin Carapace`, `Spore Cyst`, `Digestive Maw`, `Tole Spitter`, `Bloom Nest`, `Mortar Sac`, `Pore Missile Nest`, `Caustic Mine`, `Renale Brood Pod`, `Worm Brood Sac`, `Blight Mite Pod`, `Mire Mule Pod`, `Rift Squid Pod`, `Immitis Arc Pod`, `Kalyx Hive Pod`, `Immitis Hydro Pod`, `Matte Airlift Pod`, `Spore Leech Pod`, `Spire Lancer Pod`, `Venom Weaver Pod`, `Apex Pallium Incubator`, `Apex Behemoth Incubator`.
- **15 Biological Units:** `Vesicle`, `Matte Carrier`, `Caustic Worm`, `Blight Mite`, `Mire Mule`, `Immitis Stalker`, `Rift Squid`, `Kalyx Swarmer`, `Hydroclast`, `Spore Leech`, `Spire Lancer`, `Venom Weaver`, `Pallium`, `Goliath Behemoth`, `Pore Missile` (plus threat-aware AI hooks for vanilla `Renale` & `Latum`).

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