// Neoplasm: Living Infection + Apex - Full-On 8-Sector Ashveil Campaign (v2.0.0)
// Branching Moon Campaign with Tiered Tech Progression, Heart-Purge Milestones,
// Victory Debriefings, and Campaign-Only Neoplasm Spread Pacing:
//   1.  Canyon Containment (12, Diff 2) — Tier 1 Kit, Stage 2, Evo I, 0.36x spread
//   2.  Shattered Atolls   (26, Diff 4) — Tier 2 Kit, Stage 3, Evo II, Assimilation, 0.45x spread
//   3A. Sub-Zero Refinery  (34, Diff 5) — Side Branch: Cryo plateau -> unlocks Cryo-Mortar & Scanner (0.50x)
//   3B. Obsidian Caldera   (44, Diff 6) — Main Path: Magma bridges + Drop Pods -> unlocks Pyro-Cauterizer (0.54x)
//   4.  Vascular Rift      (52, Diff 8) — Twin Slag/Arkycite Hearts + Bosses -> unlocks Thermal Lance (0.64x)
//   5.  Biomass Trench     (60, Diff 9) — 3-Heart Outer Ashgate Fortress -> unlocks Endgame Tech (0.68x)
//   6.  Fall of Ashgate    (68, Diff 10)— 500x500 Continent Finale against Lab Zero & Red Caldera (0.72x)
//   +   Containment Breach (18, Diff 4) — Always-Unlocked Play-As-Neoplasm Hive Branch!
// Strictly ES5, zero RegExp, zero circular requires, Android 14+ Rhino safe.

var techWired = false;
var activeProfile = null;
var briefingShown = false;
var briefingTimer = 0;
var heartShieldAccum = 0;
var shieldWarnCooldown = 0;
var lastCoreHpById = {};
var prevLiveHearts = -1;
var victoryDebriefSent = false;

// Campaign-only Neoplasm spread pacing state (NEVER affects Custom Games, Sandbox, or Play-As-Neoplasm!)
var campaignElapsedSec = 0;
var paceSyncAccum = 0;
var javaPaceApplied = false;
var javaSettingsRef = {
    resolved: false,
    cls: null,
    fSpeed: null,
    fBudget: null,
    mRefresh: null,
    fVesicleCd: null
};

var DEFAULT_CAMPAIGN_PACING = {
    graceSec: 60,
    graceSpeedMult: 0.30,
    spreadSpeedMult: 0.50,
    budgetScaleMult: 0.52,
    paceDivisor: 2.0,
    maxHeartsCap: 4,
    vesicleGraceSec: 150,
    creepTileCap: 650
};

// ==============================================================================
// TIERED CAMPAIGN TECH UNLOCKS (Genuine progression without ever soft-locking!)
// ==============================================================================
var TIER1_BLOCKS = [
    "core-bastion",
    "duct",
    "duct-router",
    "overflow-duct",
    "underflow-duct",
    "duct-bridge",
    "duct-unloader",
    "plasma-bore",
    "cliff-crusher",
    "turbine-condenser",
    "beam-node",
    "silicon-arc-furnace",
    "electrolyzer",
    "atmospheric-concentrator",
    "oxidation-chamber",
    "reinforced-conduit",
    "reinforced-liquid-junction",
    "reinforced-liquid-router",
    "reinforced-pump",
    "reinforced-bridge-conduit",
    "reinforced-liquid-container",
    "reinforced-liquid-tank",
    "beryllium-wall",
    "beryllium-wall-large",
    "breach",
    "diffuse",
    "tank-fabricator",
    "ship-fabricator",
    "mech-fabricator",
    "restored-mind-bio-containment-wall",
    "restored-mind-cryo-washer"
];

var TIER2_BLOCKS = [
    "armored-duct",
    "large-plasma-bore",
    "impact-drill",
    "chemical-combustion-chamber",
    "beam-tower",
    "tungsten-wall",
    "tungsten-wall-large",
    "disperse",
    "sublimate",
    "radar",
    "build-tower",
    "regen-projector",
    "restored-mind-uv-disruptor",
    "restored-mind-quarantine-pylon",
    "restored-mind-arc-sterilizer",
    "restored-mind-skyguard-flak",
    "restored-mind-quarantine-fabricator"
];

var TIER3A_CRYO_BLOCKS = [
    "vent-condenser",
    "reinforced-container",
    "reinforced-vault",
    "restored-mind-quarantine-scanner",
    "restored-mind-cryo-mortar",
    "restored-mind-cryo-dome",
    "restored-mind-antigen-synthesizer"
];

var TIER3B_THERMAL_BLOCKS = [
    "pyrolysis-generator",
    "slag-incinerator",
    "slag-heater",
    "electric-heater",
    "heat-redirect",
    "heat-router",
    "titan",
    "tank-refabricator",
    "ship-refabricator",
    "mech-refabricator",
    "restored-mind-pyro-cauterizer",
    "restored-mind-bio-containment-wall-large",
    "restored-mind-nanite-dispenser"
];

var TIER4_ENDGAME_BLOCKS = [
    "core-citadel",
    "beam-link",
    "surge-conveyor",
    "surge-router",
    "carbide-crucible",
    "carbide-wall",
    "carbide-wall-large",
    "surge-crucible",
    "cyanogen-synthesizer",
    "afflict",
    "lustre",
    "reinforced-payload-conveyor",
    "reinforced-payload-router",
    "payload-loader",
    "payload-unloader",
    "payload-mass-driver",
    "restored-mind-thermal-lance",
    "restored-mind-plasma-incinerator",
    "restored-mind-quarantine-drydock",
    "restored-mind-orbital-sterilizer"
];

var STARTER_EREKIR_ITEMS = [
    "beryllium",
    "graphite",
    "silicon",
    "tungsten",
    "oxide",
    "carbide",
    "surge-alloy",
    "thorium",
    "sand"
];

var STARTER_EREKIR_LIQUIDS = [
    "water",
    "arkycite",
    "slag",
    "ozone",
    "hydrogen",
    "nitrogen",
    "cyanogen",
    "neoplasm"
];

var SECTOR_PROFILES = {
    "restored-mind-neoplasm_canyon_containment": {
        id: "canyon",
        title: "Canyon Containment",
        tier: 1,
        maxStage: 2,
        maxEvoTier: 1,
        allowBosses: false,
        allowDropPods: false,
        allowAssimilate: false,
        allowRifts: false,
        allowTrojanUnits: false,
        allowConduitSabotage: false,
        podIntervalMult: 1.35,
        isHivePlay: false,
        graceSec: 90, graceSpeedMult: 0.22, spreadSpeedMult: 0.36, budgetScaleMult: 0.38,
        paceDivisor: 2.8, maxHeartsCap: 2, vesicleGraceSec: 210, creepTileCap: 350,
        loadout: [["beryllium", 1600], ["graphite", 1100], ["silicon", 900], ["tungsten", 450]],
        briefing: "[#92dd7e]SECTOR 1 — CANYON CONTAINMENT:[] Quarantine the Stage 2 outbreak. Build Bio-Containment Bulkheads & Cryo-Washers (Nitrogen via Atmospheric Concentrator). Purge the Cardius Heart to unlock Tier 2 tech & Shattered Atolls!",
        victory: "[#92dd7e]CANYON CONTAINMENT SECURED![] Unlocked Tier 2 Arsenal (Impact Drill, Disperse, UV Disruptor, Skyguard Flak, Quarantine Pylon). Next sector: [#fbc0ff]Shattered Atolls[]!"
    },
    "restored-mind-neoplasm_containment_breach": {
        id: "breach",
        title: "Containment Breach (Hive)",
        tier: 4,
        maxStage: 4,
        maxEvoTier: 3,
        allowBosses: true,
        allowDropPods: true,
        allowAssimilate: true,
        allowRifts: true,
        allowTrojanUnits: true,
        allowConduitSabotage: true,
        podIntervalMult: 1.0,
        isHivePlay: true,
        graceSec: 0, graceSpeedMult: 1.0, spreadSpeedMult: 1.0, budgetScaleMult: 1.0,
        paceDivisor: 1.0, maxHeartsCap: 99, vesicleGraceSec: 0, creepTileCap: 1400,
        loadout: [["beryllium", 1800], ["graphite", 1000], ["oxide", 600], ["tungsten", 450]],
        briefing: "[#fbc0ff]BONUS HIVE SECTOR — CONTAINMENT BREACH:[] Command the living Neoplasm! Expand Caustic Cords through the water-fueled aquifer and crush the human quarantine core.",
        victory: "[#fbc0ff]CONTAINMENT SHATTERED![] Lab Zero's perimeter has fallen to your living hive."
    },
    "restored-mind-neoplasm_shattered_atolls": {
        id: "atolls",
        title: "Shattered Atolls",
        tier: 2,
        maxStage: 3,
        maxEvoTier: 2,
        allowBosses: false,
        allowDropPods: false,
        allowAssimilate: true,
        allowRifts: false,
        allowTrojanUnits: true,
        allowConduitSabotage: false,
        podIntervalMult: 1.20,
        isHivePlay: false,
        graceSec: 75, graceSpeedMult: 0.26, spreadSpeedMult: 0.45, budgetScaleMult: 0.46,
        paceDivisor: 2.2, maxHeartsCap: 3, vesicleGraceSec: 180, creepTileCap: 550,
        loadout: [["beryllium", 1800], ["graphite", 1200], ["silicon", 1000], ["tungsten", 550]],
        briefing: "[#92dd7e]SECTOR 2 — SHATTERED ATOLLS:[] Stage 3 airborne outbreak! Use Disperse, Skyguard Flak & UV Disruptors against airlifts and shield turrets from Spore Infectors with Quarantine Pylons.",
        victory: "[#92dd7e]SHATTERED ATOLLS PURGED![] Two routes opened: raid [#82e0ff]Sub-Zero Refinery[] for Cryo-Mortars & Antigen Labs or push [#ffa448]Obsidian Caldera[] for Pyro-Cauterizers & Nanite Hives!"
    },
    "restored-mind-neoplasm_subzero_refinery": {
        id: "subzero",
        title: "Sub-Zero Refinery",
        tier: 3,
        branch: "cryo",
        maxStage: 3,
        maxEvoTier: 2,
        allowBosses: false,
        allowDropPods: false,
        allowAssimilate: true,
        allowRifts: true,
        allowTrojanUnits: true,
        allowConduitSabotage: false,
        podIntervalMult: 1.18,
        isHivePlay: false,
        graceSec: 65, graceSpeedMult: 0.28, spreadSpeedMult: 0.50, budgetScaleMult: 0.50,
        paceDivisor: 2.0, maxHeartsCap: 3, vesicleGraceSec: 165, creepTileCap: 650,
        loadout: [["beryllium", 1850], ["graphite", 1250], ["silicon", 1050], ["tungsten", 600]],
        briefing: "[#82e0ff]SECTOR 3A — SUB-ZERO REFINERY:[] Frozen cryofluid plateau! Pump local pooled cryofluid into Cryo-Washers & Cryo-Mortars, watch for Burrow Rifts, and purge both eastern Cardius Hearts.",
        victory: "[#82e0ff]SUB-ZERO REFINERY RECLAIMED![] Cryo-Mortar, Antigen Lab & Quarantine Scanner blueprints secured for the Ashveil campaign!"
    },
    "restored-mind-neoplasm_obsidian_caldera": {
        id: "caldera",
        title: "Obsidian Caldera",
        tier: 3,
        branch: "thermal",
        maxStage: 3,
        maxEvoTier: 2,
        allowBosses: false,
        allowDropPods: true,
        allowAssimilate: true,
        allowRifts: true,
        allowTrojanUnits: true,
        allowConduitSabotage: false,
        podIntervalMult: 1.15,
        isHivePlay: false,
        graceSec: 60, graceSpeedMult: 0.30, spreadSpeedMult: 0.54, budgetScaleMult: 0.56,
        paceDivisor: 1.8, maxHeartsCap: 4, vesicleGraceSec: 150, creepTileCap: 750,
        loadout: [["beryllium", 2000], ["graphite", 1300], ["silicon", 1100], ["tungsten", 650]],
        briefing: "[#ffa448]SECTOR 3B — OBSIDIAN CALDERA:[] Orbital Drop Pods & Subterranean Rifts active! Shield your core with Skyguard Flak & Quarantine Pylons and burn across the magma bridges.",
        victory: "[#ffa448]OBSIDIAN CALDERA STERILIZED![] Pyro-Cauterizer, Nanite Swarm Hive & T3 Refabricators online. Next sector: [#c370c9]Vascular Rift[]!"
    },
    "restored-mind-neoplasm_vascular_rift": {
        id: "rift",
        title: "Vascular Rift",
        tier: 4,
        maxStage: 4,
        maxEvoTier: 3,
        allowBosses: true,
        allowDropPods: true,
        allowAssimilate: true,
        allowRifts: true,
        allowTrojanUnits: true,
        allowConduitSabotage: true,
        podIntervalMult: 1.08,
        isHivePlay: false,
        graceSec: 52, graceSpeedMult: 0.35, spreadSpeedMult: 0.64, budgetScaleMult: 0.64,
        paceDivisor: 1.5, maxHeartsCap: 5, vesicleGraceSec: 125, creepTileCap: 950,
        loadout: [["beryllium", 2200], ["graphite", 1450], ["silicon", 1200], ["tungsten", 750]],
        briefing: "[#c370c9]SECTOR 4 — VASCULAR RIFT:[] Twin Slag & Arkycite Cardius Hearts! Tier III Evolution, Conduit Sabotage, Burrow Rifts and Apex Bosses are active—pair Thermal Lances with Antigen Labs and purge both Hearts!",
        victory: "[#c370c9]VASCULAR RIFT CLEARED![] Thermal Lance & Endgame Arsenal unlocked. Advance to the outer Ashgate line: [#ff88aa]Biomass Trench[]!"
    },
    "restored-mind-neoplasm_biomass_trench": {
        id: "trench",
        title: "Biomass Trench",
        tier: 4,
        maxStage: 4,
        maxEvoTier: 3,
        allowBosses: true,
        allowDropPods: true,
        allowAssimilate: true,
        allowRifts: true,
        allowTrojanUnits: true,
        allowConduitSabotage: true,
        podIntervalMult: 1.04,
        isHivePlay: false,
        graceSec: 48, graceSpeedMult: 0.38, spreadSpeedMult: 0.68, budgetScaleMult: 0.68,
        paceDivisor: 1.4, maxHeartsCap: 6, vesicleGraceSec: 115, creepTileCap: 1100,
        loadout: [["beryllium", 2400], ["graphite", 1550], ["silicon", 1300], ["tungsten", 800]],
        briefing: "[#ff88aa]SECTOR 5 — BIOMASS TRENCH:[] Outer Ashgate defense line overrun by 3 Cardius Hearts! Salvage the mid-trench ruins, intercept Spore Scavengers, and shatter all 3 Hearts to open Ashgate!",
        victory: "[#ff88aa]BIOMASS TRENCH BREACHED![] The path to Lab Zero is open—launch the final assault on [#ff6b6b]Fall of Ashgate[]!"
    },
    "restored-mind-neoplasm_fall_of_ashgate": {
        id: "ashgate",
        title: "Fall of Ashgate",
        tier: 5,
        maxStage: 4,
        maxEvoTier: 3,
        allowBosses: true,
        allowDropPods: true,
        allowAssimilate: true,
        allowRifts: true,
        allowTrojanUnits: true,
        allowConduitSabotage: true,
        podIntervalMult: 1.0,
        isHivePlay: false,
        graceSec: 45, graceSpeedMult: 0.40, spreadSpeedMult: 0.72, budgetScaleMult: 0.72,
        paceDivisor: 1.3, maxHeartsCap: 7, vesicleGraceSec: 105, creepTileCap: 1200,
        loadout: [["beryllium", 2600], ["graphite", 1700], ["silicon", 1400], ["tungsten", 900]],
        briefing: "[#ff6b6b]FINALE — FALL OF ASHGATE:[] Full Apex outbreak across Ashveil! Reclaim Ashgate's ruins, fortify against Leviathans, Rift Sovereigns and Drop Pods, and purge every Cardius Heart in Lab Zero and the Red Caldera.",
        victory: "[#92dd7e]ASHVEIL LIBERATED![] Lab Zero and the Red Caldera Hive have been purged — quarantine complete!"
    }
};

function safePlanet(name) {
    try { return Vars.content.planet(name); } catch (e) { return null; }
}

function safeSector(name) {
    try { return Vars.content.sector(name); } catch (e) { return null; }
}

function safeBlock(name) {
    try { return Vars.content.block(name); } catch (e) { return null; }
}

function safeItem(name) {
    try { return Vars.content.item(name); } catch (e) { return null; }
}

function createPlanetGenerator() {
    try { if (typeof ErekirPlanetGenerator !== "undefined") return new ErekirPlanetGenerator(); } catch (e1) {}
    try { return new Packages.mindustry.maps.planet.ErekirPlanetGenerator(); } catch (e2) {}
    try { if (typeof BlankPlanetGenerator !== "undefined") return new BlankPlanetGenerator(); } catch (e3) {}
    try { return new Packages.mindustry.maps.generators.BlankPlanetGenerator(); } catch (e4) {}
    return null;
}

function syncShownPlanetsForSeq(seq, erekir, serpulo, ashveil) {
    if (!seq || !ashveil) return;
    for (var i = 0; i < seq.size; i++) {
        var c = seq.get(i);
        if (!c) continue;
        try {
            var nm = String(c.name || "");
            var isMod = (nm.indexOf("restored-mind-") === 0);
            if (!c.shownPlanets) {
                if (isMod && c.databaseTabs) {
                    c.databaseTabs.add(ashveil);
                    if (erekir) c.databaseTabs.add(erekir);
                }
                continue;
            }
            var isEmpty = (c.shownPlanets.size === 0);

            if (isMod) {
                if (!isEmpty) {
                    c.shownPlanets.add(ashveil);
                    if (erekir) c.shownPlanets.add(erekir);
                    if (serpulo) c.shownPlanets.add(serpulo);
                }
                // Always register mod units, organs, infested blocks & statuses under Ashveil + Erekir Database tabs!
                if (c.databaseTabs) {
                    c.databaseTabs.add(ashveil);
                    if (erekir) c.databaseTabs.add(erekir);
                }
                continue;
            }

            if (!isEmpty && erekir && c.shownPlanets.contains(erekir)) {
                c.shownPlanets.add(ashveil);
                if (c.databaseTabs && c.databaseTabs.contains(erekir)) {
                    c.databaseTabs.add(ashveil);
                }
            }
        } catch (e) {}
    }
}

function syncAshveilContentVisibility(ashveil, erekir, serpulo) {
    if (!ashveil) return;
    try {
        if (erekir && erekir.techTree && typeof erekir.techTree.addPlanet === "function") {
            erekir.techTree.addPlanet(ashveil);
        }
    } catch (eAdd) {
        Log.err("[NeoplasmCampaign] techTree.addPlanet error: " + eAdd);
    }
    try {
        syncShownPlanetsForSeq(Vars.content.blocks(), erekir, serpulo, ashveil);
        syncShownPlanetsForSeq(Vars.content.items(), erekir, serpulo, ashveil);
        syncShownPlanetsForSeq(Vars.content.liquids(), erekir, serpulo, ashveil);
        syncShownPlanetsForSeq(Vars.content.units(), erekir, serpulo, ashveil);
        if (typeof Vars.content.statusEffects === "function") {
            syncShownPlanetsForSeq(Vars.content.statusEffects(), erekir, serpulo, ashveil);
        }
    } catch (eSeq) {
        Log.err("[NeoplasmCampaign] shownPlanets sync error: " + eSeq);
    }
}

function configureAshveilPlanet(ashveil, erekir) {
    if (!ashveil) return;
    try {
        var curGenName = ashveil.generator ? String(ashveil.generator.getClass().getSimpleName()) : "";
        if (!ashveil.generator || curGenName.indexOf("Erekir") < 0) {
            var gen = createPlanetGenerator();
            if (gen) ashveil.generator = gen;
        }
    } catch (eGen) {}

    try {
        if (erekir && !ashveil.techTree && erekir.techTree) {
            ashveil.techTree = erekir.techTree;
        }
        ashveil.accessible = true;
        ashveil.visible = true;
        ashveil.alwaysUnlocked = true;
        ashveil.allowCampaignRules = true;
        ashveil.allowLaunchLoadout = true;
        ashveil.defaultEnv = 17;
        ashveil.clearSectorOnLose = true;
        ashveil.allowLaunchToNumbered = false;
        ashveil.allowSectorInvasion = false;

        if (ashveil.defaultAttributes && typeof Attribute !== "undefined" && Attribute.heat) {
            ashveil.defaultAttributes.set(Attribute.heat, 0.8);
        }

        ashveil.ruleSetter = cons(function(r) {
            try {
                r.waveTeam = Team.get(6);
                r.placeRangeCheck = false;
                r.hideSpawns = false;
                r.fog = false;
                r.staticFog = false;
                r.lighting = false;
                r.coreDestroyClear = true;
                r.onlyDepositCore = true;
                r.env = 17;
                r.attackMode = true;
                r.waveTimer = false;
                if (r.attributes && typeof Attribute !== "undefined" && Attribute.heat) {
                    r.attributes.set(Attribute.heat, 0.8);
                }
            } catch (eRule) {}
        });

        // Unlock Tier 1 kit on first landing; higher tiers unlock as sectors are conquered!
        if (ashveil.unlockedOnLand) {
            for (var i = 0; i < TIER1_BLOCKS.length; i++) {
                var sb = safeBlock(TIER1_BLOCKS[i]);
                if (sb && !ashveil.unlockedOnLand.contains(sb)) ashveil.unlockedOnLand.add(sb);
            }
            for (var j = 0; j < STARTER_EREKIR_ITEMS.length; j++) {
                var si = safeItem(STARTER_EREKIR_ITEMS[j]);
                if (si && !ashveil.unlockedOnLand.contains(si)) ashveil.unlockedOnLand.add(si);
            }
            for (var lq = 0; lq < STARTER_EREKIR_LIQUIDS.length; lq++) {
                try {
                    var sl = Vars.content.liquid(STARTER_EREKIR_LIQUIDS[lq]);
                    if (sl && !ashveil.unlockedOnLand.contains(sl)) ashveil.unlockedOnLand.add(sl);
                } catch (eLq) {}
            }
        }
    } catch (eCfg) {
        Log.err("[NeoplasmCampaign] Planet config error: " + eCfg);
    }
}

function findTechNode(root, content) {
    if (!root || !content) return null;
    if (root.content === content) return root;
    var children = root.children;
    if (!children) return null;
    for (var i = 0; i < children.size; i++) {
        var found = findTechNode(children.get(i), content);
        if (found) return found;
    }
    return null;
}

function makeJavaItemStacks(pairs) {
    try {
        var list = [];
        for (var i = 0; i < pairs.length; i++) {
            var it = safeItem(pairs[i][0]);
            if (it) list.push(new ItemStack(it, pairs[i][1]));
        }
        if (list.length === 0) return ItemStack.empty;
        var jArr = java.lang.reflect.Array.newInstance(ItemStack, list.length);
        for (var k = 0; k < list.length; k++) jArr[k] = list[k];
        return jArr;
    } catch (e) {
        return ItemStack.empty;
    }
}

function attachTechNode(parentNode, content, reqStacks, objectivesList) {
    if (!parentNode || !content) return null;
    var existing = findTechNode(parentNode, content);
    if (existing) return existing;
    try {
        var req = reqStacks || content.researchRequirements();
        var node = new TechTree.TechNode(parentNode, content, req);
        if (objectivesList && objectivesList.length > 0 && node.objectives) {
            for (var i = 0; i < objectivesList.length; i++) {
                if (objectivesList[i]) node.objectives.add(objectivesList[i]);
            }
        }
        return node;
    } catch (e) {
        Log.err("[NeoplasmCampaign] TechNode attach error for " + content.name + ": " + e);
        return null;
    }
}

function verifySectorGenerator(preset, expectedMapTitle) {
    if (!preset) return;
    try {
        if (preset.generator && preset.generator.map != null) return;
        if (!Vars.maps) return;
        var allMaps = Vars.maps.all();
        if (!allMaps) return;
        for (var i = 0; i < allMaps.size; i++) {
            var m = allMaps.get(i);
            if (!m || !m.name) continue;
            if (String(m.name()) === expectedMapTitle) {
                if (typeof FileMapGenerator !== "undefined") preset.generator = new FileMapGenerator(m, preset);
                else preset.generator = new Packages.mindustry.maps.generators.FileMapGenerator(m, preset);
                return;
            }
        }
    } catch (e) {
        Log.err("[NeoplasmCampaign] Sector map fallback failed for " + expectedMapTitle + ": " + e);
    }
}

function sectorObj(sec) {
    return (sec && typeof Objectives !== "undefined" && Objectives.SectorComplete)
        ? [new Objectives.SectorComplete(sec)] : [];
}

function initCampaign() {
    var ashveil = safePlanet("restored-mind-ashveil");
    var erekir = safePlanet("erekir");
    var serpulo = safePlanet("serpulo");
    if (!ashveil) return;

    configureAshveilPlanet(ashveil, erekir);

    if (!techWired) {
        techWired = true;

        var secCanyon  = safeSector("restored-mind-neoplasm_canyon_containment");
        var secBreach  = safeSector("restored-mind-neoplasm_containment_breach");
        var secAtolls  = safeSector("restored-mind-neoplasm_shattered_atolls");
        var secSubzero = safeSector("restored-mind-neoplasm_subzero_refinery");
        var secCaldera = safeSector("restored-mind-neoplasm_obsidian_caldera");
        var secRift    = safeSector("restored-mind-neoplasm_vascular_rift");
        var secTrench  = safeSector("restored-mind-neoplasm_biomass_trench");
        var secAshgate = safeSector("restored-mind-neoplasm_fall_of_ashgate");

        verifySectorGenerator(secCanyon,  "Neoplasm: Canyon Containment");
        verifySectorGenerator(secBreach,  "Neoplasm: Containment Breach");
        verifySectorGenerator(secAtolls,  "Neoplasm: Shattered Atolls");
        verifySectorGenerator(secSubzero, "Neoplasm: Sub-Zero Refinery");
        verifySectorGenerator(secCaldera, "Neoplasm: Obsidian Caldera");
        verifySectorGenerator(secRift,    "Neoplasm: Vascular Rift");
        verifySectorGenerator(secTrench,  "Neoplasm: Biomass Trench");
        verifySectorGenerator(secAshgate, "Neoplasm: Fall of Ashgate");

        try {
            var root = (ashveil.techTree) ? ashveil.techTree : (erekir ? erekir.techTree : null);
            if (root) {
                // Full 8-sector branching Ashveil campaign tree:
                // Canyon -> [Containment Breach (Bonus Hive)] + Shattered Atolls
                // Shattered Atolls -> [Sub-Zero Refinery (Cryo Branch)] + Obsidian Caldera
                // Obsidian Caldera -> Vascular Rift -> Biomass Trench -> Fall of Ashgate
                var nCanyon = attachTechNode(root, secCanyon, ItemStack.empty, []);
                if (nCanyon) {
                    if (secBreach) attachTechNode(nCanyon, secBreach, ItemStack.empty, []);

                    var nAtolls = attachTechNode(nCanyon, secAtolls, ItemStack.empty, sectorObj(secCanyon));
                    if (nAtolls) {
                        if (secSubzero) attachTechNode(nAtolls, secSubzero, ItemStack.empty, sectorObj(secAtolls));

                        var nCaldera = attachTechNode(nAtolls, secCaldera, ItemStack.empty, sectorObj(secAtolls));
                        if (nCaldera) {
                            var nRift = attachTechNode(nCaldera, secRift, ItemStack.empty, sectorObj(secCaldera));
                            var nTrench = attachTechNode(nRift || nCaldera, secTrench, ItemStack.empty, sectorObj(secRift || secCaldera));
                            attachTechNode(nTrench || nRift || nCaldera, secAshgate, ItemStack.empty, sectorObj(secTrench || secRift || secCaldera));
                        }
                    }
                }

                // Player Bio-Containment Tech Branch tied to real Ashveil Sector milestones!
                var wallBlk    = safeBlock("restored-mind-bio-containment-wall");
                var cryoBlk    = safeBlock("restored-mind-cryo-washer");
                var pyroBlk    = safeBlock("restored-mind-pyro-cauterizer");
                var uvBlk      = safeBlock("restored-mind-uv-disruptor");
                var pylonBlk   = safeBlock("restored-mind-quarantine-pylon");
                var scannerBlk = safeBlock("restored-mind-quarantine-scanner");
                var lanceBlk   = safeBlock("restored-mind-thermal-lance");
                var mortarBlk  = safeBlock("restored-mind-cryo-mortar");
                var wallLBlk   = safeBlock("restored-mind-bio-containment-wall-large");
                var arcBlk     = safeBlock("restored-mind-arc-sterilizer");
                var domeBlk    = safeBlock("restored-mind-cryo-dome");
                var heliosBlk  = safeBlock("restored-mind-plasma-incinerator");
                var qFabBlk    = safeBlock("restored-mind-quarantine-fabricator");
                var qDryBlk    = safeBlock("restored-mind-quarantine-drydock");
                var orbBlk     = safeBlock("restored-mind-orbital-sterilizer");
                var qDroneU = null; var qTankU = null; var qPurifU = null;
                try { qDroneU = Vars.content.unit("restored-mind-sterilizer-drone"); } catch (eU1) {}
                try { qTankU  = Vars.content.unit("restored-mind-cleanser-tank"); } catch (eU2) {}
                var qSovU = null;
                try { qPurifU = Vars.content.unit("restored-mind-ashgate-purifier"); } catch (eU3) {}
                try { qSovU   = Vars.content.unit("restored-mind-aegis-sovereign"); } catch (eU4) {}

                var nWall = attachTechNode(root, wallBlk, makeJavaItemStacks([["beryllium", 100], ["graphite", 60]]), []);
                if (nWall) {
                    var nCryo = attachTechNode(nWall, cryoBlk, makeJavaItemStacks([["graphite", 140], ["silicon", 120]]), []);
                    var nUv   = attachTechNode(nCryo || nWall, uvBlk, makeJavaItemStacks([["graphite", 160], ["silicon", 180]]), sectorObj(secCanyon));
                    var nPyl  = attachTechNode(nUv || nWall, pylonBlk, makeJavaItemStacks([["graphite", 180], ["silicon", 180]]), sectorObj(secCanyon));
                    attachTechNode(nPyl || nWall, scannerBlk, makeJavaItemStacks([["graphite", 180], ["silicon", 220]]), sectorObj(secAtolls));
                    attachTechNode(nCryo || nWall, mortarBlk, makeJavaItemStacks([["graphite", 220], ["silicon", 240], ["tungsten", 160]]), sectorObj(secSubzero || secAtolls));
                    var nPyro = attachTechNode(nWall, pyroBlk, makeJavaItemStacks([["graphite", 220], ["silicon", 180], ["tungsten", 100]]), sectorObj(secAtolls));
                    var nLance = attachTechNode(nPyro || nWall, lanceBlk, makeJavaItemStacks([["graphite", 260], ["silicon", 280], ["tungsten", 200]]), sectorObj(secCaldera));
                    attachTechNode(nWall, wallLBlk, makeJavaItemStacks([["graphite", 240], ["silicon", 180], ["tungsten", 140], ["carbide", 60]]), sectorObj(secAtolls));
                    attachTechNode(nUv || nWall, arcBlk, makeJavaItemStacks([["graphite", 180], ["silicon", 200], ["tungsten", 80]]), sectorObj(secCanyon));
                    attachTechNode(nPyl || nWall, domeBlk, makeJavaItemStacks([["graphite", 260], ["silicon", 280], ["tungsten", 180]]), sectorObj(secSubzero || secAtolls));
                    attachTechNode(nLance || nPyro || nWall, heliosBlk, makeJavaItemStacks([["graphite", 360], ["silicon", 380], ["tungsten", 280], ["carbide", 160], ["surge-alloy", 120]]), sectorObj(secRift || secCaldera));
                    var nQFab = attachTechNode(nWall, qFabBlk, makeJavaItemStacks([["beryllium", 240], ["graphite", 180], ["silicon", 200], ["tungsten", 100]]), sectorObj(secCanyon));
                    if (nQFab) {
                        var nDrone = attachTechNode(nQFab, qDroneU, makeJavaItemStacks([["beryllium", 160], ["graphite", 120], ["silicon", 140]]), sectorObj(secCanyon));
                        var nTank  = attachTechNode(nDrone || nQFab, qTankU, makeJavaItemStacks([["graphite", 260], ["silicon", 280], ["tungsten", 200]]), sectorObj(secAtolls));
                        var nPurif = attachTechNode(nTank || nQFab, qPurifU, makeJavaItemStacks([["silicon", 380], ["tungsten", 340], ["carbide", 200], ["oxide", 140]]), sectorObj(secCaldera));
                        var nDry = attachTechNode(nPurif || nQFab, qDryBlk, makeJavaItemStacks([["silicon", 480], ["tungsten", 420], ["carbide", 260], ["surge-alloy", 180]]), sectorObj(secRift || secCaldera));
                        if (nDry) attachTechNode(nDry, qSovU, makeJavaItemStacks([["silicon", 520], ["tungsten", 460], ["carbide", 300], ["surge-alloy", 220], ["oxide", 180]]), sectorObj(secRift || secCaldera));
                    }
                    attachTechNode(nLance || nPyro || nWall, orbBlk, makeJavaItemStacks([["silicon", 500], ["tungsten", 440], ["carbide", 300], ["surge-alloy", 220], ["oxide", 160]]), sectorObj(secRift || secCaldera));
                }
            }
        } catch (eTree) {
            Log.err("[NeoplasmCampaign] TechTree registration error: " + eTree);
        }
    }

    syncAshveilContentVisibility(ashveil, erekir, serpulo);
}

function isSectorCaptured(presetName) {
    var sec = safeSector(presetName);
    if (!sec) return false;
    try {
        if (sec.sector && typeof sec.sector.isCaptured === "function" && sec.sector.isCaptured()) return true;
        if (typeof sec.unlocked === "function" && sec.unlocked() && sec.sector && sec.sector.hasBase && sec.sector.hasBase()) return true;
    } catch (e) {}
    return false;
}

function unlockContentList(names, getter) {
    for (var i = 0; i < names.length; i++) {
        var obj = getter(names[i]);
        if (!obj) continue;
        try {
            if (typeof obj.unlocked === "function" && !obj.unlocked()) {
                if (typeof obj.quietUnlock === "function") obj.quietUnlock();
                else if (typeof obj.unlock === "function") obj.unlock();
            }
        } catch (eU) {}
    }
}

function ensureCampaignTierUnlocks(profile) {
    unlockContentList(TIER1_BLOCKS, safeBlock);
    unlockContentList(STARTER_EREKIR_ITEMS, safeItem);
    unlockContentList(STARTER_EREKIR_LIQUIDS, function(nm) {
        try { return Vars.content.liquid(nm); } catch (e) { return null; }
    });

    var tier = profile ? (profile.tier | 0) : 1;
    var branch = profile ? (profile.branch || "") : "";

    var doneCanyon  = isSectorCaptured("restored-mind-neoplasm_canyon_containment");
    var doneAtolls  = isSectorCaptured("restored-mind-neoplasm_shattered_atolls");
    var doneSubzero = isSectorCaptured("restored-mind-neoplasm_subzero_refinery");
    var doneCaldera = isSectorCaptured("restored-mind-neoplasm_obsidian_caldera");

    if (tier >= 2 || doneCanyon) {
        unlockContentList(TIER2_BLOCKS, safeBlock);
        unlockContentList(["restored-mind-sterilizer-drone"], function(nm) { try { return Vars.content.unit(nm); } catch (e) { return null; } });
    }
    if (tier >= 4 || branch === "cryo" || doneSubzero) {
        unlockContentList(TIER3A_CRYO_BLOCKS, safeBlock);
    }
    if (tier >= 4 || branch === "thermal" || doneCaldera || (tier >= 3 && doneAtolls)) {
        unlockContentList(TIER3B_THERMAL_BLOCKS, safeBlock);
        unlockContentList(["restored-mind-cleanser-tank"], function(nm) { try { return Vars.content.unit(nm); } catch (e) { return null; } });
    }
    if (tier >= 4 || doneCaldera) {
        unlockContentList(TIER4_ENDGAME_BLOCKS, safeBlock);
        unlockContentList(["restored-mind-ashgate-purifier", "restored-mind-aegis-sovereign"], function(nm) { try { return Vars.content.unit(nm); } catch (e) { return null; } });
    }

    // In Containment Breach (Hive), unlock all buildable Neoplasm organs for Team 6!
    if (profile && profile.isHivePlay && Vars.content && Vars.content.blocks) {
        try {
            var blks = Vars.content.blocks();
            for (var i = 0; i < blks.size; i++) {
                var b = blks.get(i);
                if (!b || !b.name) continue;
                var bn = String(b.name);
                if (bn.indexOf("restored-mind-") === 0 && bn.indexOf("restored-mind-infested-") !== 0) {
                    if (typeof b.unlocked === "function" && !b.unlocked()) {
                        if (typeof b.quietUnlock === "function") b.quietUnlock();
                        else if (typeof b.unlock === "function") b.unlock();
                    }
                }
            }
        } catch (eNeoU) {}
    }
}

function ensureCoreStarterLoadout(team, profile) {
    try {
        if (!team || !team.core) return;
        var core = team.core();
        if (!core || !core.items) return;

        var pairs = (profile && profile.loadout) ? profile.loadout : [
            ["beryllium", 1600],
            ["graphite", 1100],
            ["silicon", 900],
            ["tungsten", 450]
        ];
        if (core.items.total() < 500) {
            for (var i = 0; i < pairs.length; i++) {
                var item = safeItem(pairs[i][0]);
                var target = pairs[i][1];
                if (!item) continue;
                var cur = core.items.get(item);
                if (cur < target) core.items.add(item, target - cur);
            }
        }
    } catch (eLoad) {
        Log.err("[NeoplasmCampaign] Core starter loadout check error: " + eLoad);
    }
}

function rebuildBuildHudSafely() {
    try {
        if (typeof Core !== "undefined" && Core.app && Core.app.post) {
            Core.app.post(run(function() {
                try {
                    if (Vars.ui && Vars.ui.hudfrag && Vars.ui.hudfrag.blockfrag && Vars.ui.hudfrag.blockfrag.rebuild) {
                        Vars.ui.hudfrag.blockfrag.rebuild();
                    }
                } catch (eHud) {}
            }));
        }
    } catch (ePost) {}
}

function detectActiveSectorProfile() {
    try {
        if (Vars.state && Vars.state.getSector && Vars.state.getSector()) {
            var sec = Vars.state.getSector();
            if (sec && sec.preset && sec.preset.name) {
                var pName = String(sec.preset.name);
                if (SECTOR_PROFILES[pName]) return SECTOR_PROFILES[pName];
            }
        }
        if (Vars.state && Vars.state.map && Vars.state.map.name) {
            var mName = String(Vars.state.map.name());
            if (mName === "Neoplasm: Canyon Containment") return SECTOR_PROFILES["restored-mind-neoplasm_canyon_containment"];
            if (mName === "Neoplasm: Containment Breach") return SECTOR_PROFILES["restored-mind-neoplasm_containment_breach"];
            if (mName === "Neoplasm: Shattered Atolls")   return SECTOR_PROFILES["restored-mind-neoplasm_shattered_atolls"];
            if (mName === "Neoplasm: Sub-Zero Refinery")  return SECTOR_PROFILES["restored-mind-neoplasm_subzero_refinery"];
            if (mName === "Neoplasm: Obsidian Caldera")   return SECTOR_PROFILES["restored-mind-neoplasm_obsidian_caldera"];
            if (mName === "Neoplasm: Vascular Rift")      return SECTOR_PROFILES["restored-mind-neoplasm_vascular_rift"];
            if (mName === "Neoplasm: Biomass Trench")     return SECTOR_PROFILES["restored-mind-neoplasm_biomass_trench"];
            if (mName === "Neoplasm: Fall of Ashgate")    return SECTOR_PROFILES["restored-mind-neoplasm_fall_of_ashgate"];
        }
    } catch (e) {}
    return null;
}

function getSectorProfile() {
    return activeProfile;
}

function showCampaignBanner(msg) {
    try {
        if (Vars.ui && Vars.ui.announce) {
            Vars.ui.announce(msg);
            return;
        }
    } catch (e1) {}
    try {
        if (Vars.ui && Vars.ui.showInfoFade) Vars.ui.showInfoFade(msg);
    } catch (e2) {}
}

// ==============================================================================
// CAMPAIGN-ONLY NEOPLASM SPREAD PACING (ZERO EFFECT ON CUSTOM / SANDBOX / HIVE!)
// ==============================================================================
function loadClassicClassSafe(fullName) {
    try {
        if (Vars.mods && Vars.mods.mainLoader) return java.lang.Class.forName(fullName, true, Vars.mods.mainLoader());
    } catch (e1) {}
    try {
        if (Vars.mods && Vars.mods.getMod) {
            var m = Vars.mods.getMod("restored-mind");
            if (m && m.loader) return java.lang.Class.forName(fullName, true, m.loader);
        }
    } catch (e2) {}
    try { return java.lang.Class.forName(fullName); } catch (e3) {}
    return null;
}

function ensureJavaSettingsRef() {
    if (javaSettingsRef.resolved) return;
    javaSettingsRef.resolved = true;
    try {
        var cls = loadClassicClassSafe("classicMod.content.NeoplasmSettings");
        if (cls) {
            javaSettingsRef.cls = cls;
            try { javaSettingsRef.fSpeed = cls.getDeclaredField("infectionSpeed"); javaSettingsRef.fSpeed.setAccessible(true); } catch (e1) {}
            try { javaSettingsRef.fBudget = cls.getDeclaredField("unitBudgetScale"); javaSettingsRef.fBudget.setAccessible(true); } catch (e2) {}
            try { javaSettingsRef.mRefresh = cls.getMethod("refreshFromSettings"); } catch (e3) {}
        }
        var heartCls = loadClassicClassSafe("classicMod.library.blocks.neoplasiaBlocks.CausticHeart$HeartBuilding");
        if (heartCls) {
            try { javaSettingsRef.fVesicleCd = heartCls.getDeclaredField("vesicleCooldown"); javaSettingsRef.fVesicleCd.setAccessible(true); } catch (e4) {}
        }
    } catch (e) {}
}

function isCampaignPacingActive() {
    try {
        if (!Vars.state || !Vars.state.isCampaign || !Vars.state.isCampaign()) return false;
    } catch (e) {
        return false;
    }
    if (activeProfile && activeProfile.isHivePlay) return false;
    return true;
}

function getEffectivePacing() {
    if (!isCampaignPacingActive()) return null;
    if (activeProfile && typeof activeProfile.spreadSpeedMult === "number") return activeProfile;
    return DEFAULT_CAMPAIGN_PACING;
}

function getCampaignPaceDivisor() {
    var p = getEffectivePacing();
    if (!p) return 1.0;
    return p.paceDivisor || 1.0;
}

function isInCampaignGrace() {
    var p = getEffectivePacing();
    if (!p) return false;
    return campaignElapsedSec < (p.graceSec || 0);
}

function getCampaignCreepCap() {
    var p = getEffectivePacing();
    if (!p) return 1400;
    return p.creepTileCap || 650;
}

function restoreJavaSettings() {
    if (!javaPaceApplied) return;
    javaPaceApplied = false;
    ensureJavaSettingsRef();
    try {
        if (javaSettingsRef.mRefresh) {
            javaSettingsRef.mRefresh.invoke(null);
            return;
        }
    } catch (e1) {}
    try {
        var userSpd = Math.max(50, Math.min(200, Core.settings.getInt("neoplasm-infection-speed", 100))) / 100.0;
        var userBud = Math.max(50, Math.min(200, Core.settings.getInt("neoplasm-brood-cap", 100))) / 100.0;
        if (javaSettingsRef.fSpeed) javaSettingsRef.fSpeed.setFloat(null, userSpd);
        if (javaSettingsRef.fBudget) javaSettingsRef.fBudget.setFloat(null, userBud);
    } catch (e2) {}
}

function applyCampaignJavaPacing() {
    var p = getEffectivePacing();
    if (!p) {
        restoreJavaSettings();
        return;
    }
    ensureJavaSettingsRef();
    try {
        var userSpd = Math.max(50, Math.min(200, Core.settings.getInt("neoplasm-infection-speed", 100))) / 100.0;
        var userBud = Math.max(50, Math.min(200, Core.settings.getInt("neoplasm-brood-cap", 100))) / 100.0;
        var spdMult = (campaignElapsedSec < p.graceSec) ? p.graceSpeedMult : p.spreadSpeedMult;
        var budMult = p.budgetScaleMult;

        if (javaSettingsRef.fSpeed) javaSettingsRef.fSpeed.setFloat(null, Math.max(0.15, userSpd * spdMult));
        if (javaSettingsRef.fBudget) javaSettingsRef.fBudget.setFloat(null, Math.max(0.35, userBud * budMult));
        javaPaceApplied = true;
    } catch (eApply) {}
}

function throttleCampaignHeartVesicles(snap, p) {
    if (!p || !snap || !snap.teamList || !javaSettingsRef.fVesicleCd) return;
    var inVesGrace = (campaignElapsedSec < (p.vesicleGraceSec || 0));
    var maxH = p.maxHeartsCap || 4;
    var playerTeam = null;
    try { if (Vars.player && Vars.player.team) playerTeam = Vars.player.team(); } catch (eP) {}

    for (var i = 0; i < snap.teamList.length; i++) {
        var col = snap.teamList[i];
        if (!col || col.hearts <= 0) continue;
        if (playerTeam && col.team === playerTeam) continue;
        if (!inVesGrace && col.hearts < maxH) continue;

        for (var ci = 0; ci < col.components.length; ci++) {
            var hearts = col.components[ci].hearts || [];
            for (var h = 0; h < hearts.length; h++) {
                var hb = hearts[h];
                if (!hb || hb.dead) continue;
                try {
                    var curCd = javaSettingsRef.fVesicleCd.getInt(hb);
                    if (curCd < 45) javaSettingsRef.fVesicleCd.setInt(hb, 45);
                } catch (eV) {}
            }
        }
    }
}


var SERPULO_ORE_NAMES = {
    "ore-copper": true,
    "ore-lead": true,
    "ore-coal": true,
    "ore-titanium": true,
    "ore-thorium": true,
    "ore-scrap": true
};

function scrubSerpuloOresOnAshveil() {
    if (!Vars.world || !Vars.world.tiles) return;
    var airBlk = safeBlock("air");
    if (!airBlk) return;
    try {
        var w = Vars.world.width();
        var h = Vars.world.height();
        var scrubbed = 0;
        for (var y = 0; y < h; y++) {
            for (var x = 0; x < w; x++) {
                var tile = Vars.world.tile(x, y);
                if (!tile) continue;
                var ov = tile.overlay();
                if (ov && ov.name && SERPULO_ORE_NAMES[String(ov.name)]) {
                    tile.setOverlayQuiet(airBlk);
                    scrubbed++;
                }
            }
        }
        if (scrubbed > 0) {
            if (Vars.renderer && Vars.renderer.blocks && typeof Vars.renderer.blocks.floor !== "undefined" && Vars.renderer.blocks.floor.clearTiles) {
                try { Vars.renderer.blocks.floor.clearTiles(); } catch (eR1) {}
            }
            Log.info("[NeoplasmCampaign] Scrubbed " + scrubbed + " stray Serpulo ore tiles on Ashveil.");
        }
    } catch (eScrub) {
        Log.err("[NeoplasmCampaign] Ashveil ore scrub error: " + eScrub);
    }
}

function onWorldLoad() {
    activeProfile = null;
    briefingShown = false;
    briefingTimer = 0;
    heartShieldAccum = 0;
    shieldWarnCooldown = 0;
    lastCoreHpById = {};
    prevLiveHearts = -1;
    victoryDebriefSent = false;
    campaignElapsedSec = 0;
    paceSyncAccum = 0;

    var ashveil = safePlanet("restored-mind-ashveil");
    var erekir = safePlanet("erekir");
    var serpulo = safePlanet("serpulo");
    if (!ashveil || !Vars.state || !Vars.state.rules) return;

    var rules = Vars.state.rules;
    var detected = detectActiveSectorProfile();
    var isAshveil = (rules.planet === ashveil) || (detected != null);
    try {
        if (!isAshveil && Vars.state.getSector && Vars.state.getSector() && Vars.state.getSector().planet === ashveil) {
            isAshveil = true;
        }
    } catch (eSec) {}

    if (!isAshveil) {
        if (isCampaignPacingActive()) applyCampaignJavaPacing();
        else restoreJavaSettings();
        return;
    }

    activeProfile = detected;
    if (isCampaignPacingActive()) applyCampaignJavaPacing();
    else restoreJavaSettings();

    syncAshveilContentVisibility(ashveil, erekir, serpulo);

    try {
        rules.planet = ashveil;
        rules.env = 17;
        rules.placeRangeCheck = false;
        rules.coreDestroyClear = true;
        rules.onlyDepositCore = true;
        rules.hideSpawns = false;
        if (activeProfile && activeProfile.isHivePlay) {
            rules.defaultTeam = Team.get(6);
            rules.waveTeam = Team.get(1);
        } else {
            rules.waveTeam = Team.get(6);
        }
        if (rules.buildSpeedMultiplier <= 0) rules.buildSpeedMultiplier = 1.0;
        if (rules.bannedBlocks && rules.bannedBlocks.size > 0) rules.bannedBlocks.clear();
    } catch (eR) {}

    var isCamp = !!(Vars.state.isCampaign && Vars.state.isCampaign());
    if (isCamp || (activeProfile && activeProfile.isHivePlay)) {
        ensureCampaignTierUnlocks(activeProfile);
        if (!Vars.net || !(Vars.net && Vars.net.client())) {
            var pTeam = (activeProfile && activeProfile.isHivePlay) ? Team.get(6) : (rules.defaultTeam || Team.sharded);
            ensureCoreStarterLoadout(pTeam, activeProfile);
        }
    }

    scrubSerpuloOresOnAshveil();
    rebuildBuildHudSafely();
}

function updateCampaign(snap, metaMod) {
    if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isEditor()) {
        if (javaPaceApplied) restoreJavaSettings();
        return;
    }
    if (Vars.state.isPaused()) return;

    var dt = Time.delta / 60.0;

    if (!(Vars.net && Vars.net.client())) {
        if (isCampaignPacingActive()) {
            campaignElapsedSec += dt;
            paceSyncAccum += dt;
            if (paceSyncAccum >= 2.5) {
                paceSyncAccum = 0;
                applyCampaignJavaPacing();
                throttleCampaignHeartVesicles(snap, getEffectivePacing());
            }
        } else if (javaPaceApplied) {
            restoreJavaSettings();
        }
    }

    if (!activeProfile) return;

    if (!briefingShown && activeProfile.briefing) {
        briefingTimer += dt;
        if (briefingTimer >= 2.5) {
            briefingShown = true;
            showCampaignBanner(activeProfile.briefing);
        }
    }

    if (Vars.net && Vars.net.client()) return;
    if (activeProfile.isHivePlay) return;

    if (shieldWarnCooldown > 0) shieldWarnCooldown = Math.max(0, shieldWarnCooldown - dt);

    heartShieldAccum += dt;
    if (heartShieldAccum < 0.65) return;
    heartShieldAccum = 0;

    if (!snap) return;

    try {
        var neoTeam = Team.get(6);
        if (!neoTeam || !neoTeam.cores) return;
        var cores = neoTeam.cores();
        if (!cores || cores.size === 0) return;

        var col = snap.teams ? snap.teams[String(neoTeam.id)] : null;
        var liveHearts = col ? (col.hearts | 0) : 0;

        // Live Heart-Purge Mission Milestones!
        if (prevLiveHearts > 0 && liveHearts > 0 && liveHearts < prevLiveHearts) {
            showCampaignBanner("[#92dd7e]Cardius Heart purged! " + liveHearts + " remaining to collapse the Hive Core![]");
        }
        prevLiveHearts = liveHearts;

        var metaActive = !!(metaMod && typeof metaMod.isMetastasisActive === "function" && metaMod.isMetastasisActive(neoTeam));
        if (liveHearts > 0 || metaActive) {
            for (var i = 0; i < cores.size; i++) {
                var c = cores.get(i);
                if (!c || c.dead) continue;
                var cid = String(c.id);
                var prevHp = lastCoreHpById[cid];
                if (prevHp !== undefined && c.health < prevHp - 15) {
                    if (shieldWarnCooldown <= 0) {
                        shieldWarnCooldown = 14.0;
                        var shMsg = (liveHearts > 0)
                            ? ("[#fbc0ff]Hive Core bio-shielded! Purge all " + liveHearts + " remaining Cardius Heart(s) first![]")
                            : "[#ff6b88]Hive Core bio-shielded — Metastasis active! Eliminate fleeing Escape Vesicles & mutating nodes![]";
                        showCampaignBanner(shMsg);
                    }
                }
                if (c.health < c.maxHealth) c.health = c.maxHealth;
                lastCoreHpById[cid] = c.health;
            }
        } else if (snap.version >= 3) {
            if (!victoryDebriefSent) {
                victoryDebriefSent = true;
                // Unlock next tier immediately on victory so player sees their new campaign blueprints!
                if (activeProfile.id === "canyon") {
                    unlockContentList(TIER2_BLOCKS, safeBlock);
                    unlockContentList(["restored-mind-sterilizer-drone"], function(nm) { try { return Vars.content.unit(nm); } catch (e) { return null; } });
                }
                if (activeProfile.id === "atolls") {
                    unlockContentList(TIER3B_THERMAL_BLOCKS, safeBlock);
                    unlockContentList(["restored-mind-cleanser-tank"], function(nm) { try { return Vars.content.unit(nm); } catch (e) { return null; } });
                }
                if (activeProfile.id === "subzero") unlockContentList(TIER3A_CRYO_BLOCKS, safeBlock);
                if (activeProfile.id === "caldera" || activeProfile.id === "rift" || activeProfile.id === "trench") {
                    unlockContentList(TIER4_ENDGAME_BLOCKS, safeBlock);
                    unlockContentList(["restored-mind-ashgate-purifier", "restored-mind-aegis-sovereign"], function(nm) { try { return Vars.content.unit(nm); } catch (e) { return null; } });
                }
                rebuildBuildHudSafely();
                showCampaignBanner(activeProfile.victory || "[#92dd7e]All Cardius Hearts purged — Neoplasm Hive Core collapsing![]");
            }
            for (var j = cores.size - 1; j >= 0; j--) {
                var c2 = cores.get(j);
                if (c2 && !c2.dead) c2.kill();
            }
        }
    } catch (eH) {}
}

function resetWorld() {
    activeProfile = null;
    briefingShown = false;
    briefingTimer = 0;
    heartShieldAccum = 0;
    shieldWarnCooldown = 0;
    lastCoreHpById = {};
    prevLiveHearts = -1;
    victoryDebriefSent = false;
    campaignElapsedSec = 0;
    paceSyncAccum = 0;
    restoreJavaSettings();
}

module.exports = {
    SECTOR_PROFILES: SECTOR_PROFILES,
    initCampaign: initCampaign,
    onWorldLoad: onWorldLoad,
    updateCampaign: updateCampaign,
    getSectorProfile: getSectorProfile,
    isCampaignPacingActive: isCampaignPacingActive,
    getCampaignPaceDivisor: getCampaignPaceDivisor,
    isInCampaignGrace: isInCampaignGrace,
    getCampaignCreepCap: getCampaignCreepCap,
    resetWorld: resetWorld
};
