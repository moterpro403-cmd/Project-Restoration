// Neoplasm: Living Infection + Apex - Core Database Bestiary & Kill-Unlock System (v1.16.2)
// Automatically unlocks defeated enemy units, destroyed Neoplasm organs/spawners/infested structures,
// and encountered status effects in Mindustry's Core Database (works in Campaign, Custom & Multiplayer).
// Strictly ES5/Rhino/Android 14+ safe.

var colonyMod = require("na-colony");
var campaignMod = require("na-campaign");

var hooked = false;
var retroDone = false;
var statusScanAccum = 0;
var toastCooldown = 0;
var trackedStatuses = null;

var RETRO_TIER_UNLOCKS = {
    canyon: {
        units: ["restored-mind-vesicle", "restored-mind-worm", "restored-mind-blight-mite", "restored-mind-mule", "restored-mind-walky"],
        blocks: [
            "restored-mind-neoplasm-cardius", "restored-mind-cord", "restored-mind-drill",
            "restored-mind-neoplasm-oxide", "restored-mind-neoplasm-carapace", "restored-mind-neoplasm-tole",
            "restored-mind-blob_spawner", "restored-mind-neoplasm-mite-pod", "restored-mind-neoplasm-blight-vent",
            "restored-mind-neoplasm-acid-sprayer", "restored-mind-neoplasm-carapace-gate"
        ],
        statuses: ["restored-mind-bio-rot", "restored-mind-thermal-sterilized", "restored-mind-adrenal-frenzy", "restored-mind-creep-surge", "restored-mind-creep-mire"]
    },
    atolls: {
        units: ["restored-mind-matte", "restored-mind-flying-neoplasm-squid", "restored-mind-kalyx", "restored-mind-viper-siphon", "restored-mind-spore-infector", "restored-mind-carrion-ram", "restored-mind-blight-wasp"],
        blocks: [
            "restored-mind-neoplasm-synapse", "restored-mind-neoplasm-bloom", "restored-mind-neoplasm-mortar",
            "restored-mind-neoplasm-viper-pod", "restored-mind-neoplasm-infector-pod", "restored-mind-neoplasm-matte-pod",
            "restored-mind-neoplasm-ram-pod", "restored-mind-neoplasm-wasp-pod", "restored-mind-neoplasm-spore-beacon",
            "restored-mind-neoplasm-storage-sac", "restored-mind-neoplasm-tendril-snare", "restored-mind-neoplasm-flak-polyp"
        ],
        statuses: ["restored-mind-snared-web", "restored-mind-bio-shocked", "restored-mind-evo-carapace", "restored-mind-evo-chitin-wing"]
    },
    subzero: {
        units: ["restored-mind-neoplasm-lancer", "restored-mind-neoplasm-leech"],
        blocks: ["restored-mind-neoplasm-lancer-pod", "restored-mind-neoplasm-leech-pod", "restored-mind-neoplasm-spine-lance"],
        statuses: ["restored-mind-evo-antifreeze"]
    },
    caldera: {
        units: ["restored-mind-hydro-bomber", "restored-mind-spore-matriarch", "restored-mind-plague-colossus"],
        blocks: [
            "restored-mind-neoplasm-chitin-bastion", "restored-mind-neoplasm-aegis-gland",
            "restored-mind-neoplasm-drop-launcher", "restored-mind-neoplasm-drop-husk",
            "restored-mind-neoplasm-matriarch-pod", "restored-mind-neoplasm-colossus-pod",
            "restored-mind-neoplasm-spore-howitzer"
        ],
        statuses: ["restored-mind-evo-thermo", "restored-mind-evo-predator"]
    },
    rift: {
        units: ["restored-mind-spore-scavenger", "restored-mind-brood-weaver", "restored-mind-spore-lurker", "restored-mind-neoplasm-behemoth", "restored-mind-pallium", "restored-mind-abyssal-leviathan", "restored-mind-rift-sovereign"],
        blocks: [
            "restored-mind-neoplasm-bio-pump", "restored-mind-neoplasm-arkyic-digestor", "restored-mind-neoplasm-magma-spitter",
            "restored-mind-neoplasm-burrow-maw", "restored-mind-neoplasm-siphon-maw",
            "restored-mind-neoplasm-weaver-pod", "restored-mind-neoplasm-lurker-pod",
            "restored-mind-neoplasm-behemoth-pod", "restored-mind-neoplasm-agrili-pod",
            "restored-mind-neoplasm-leviathan-pod", "restored-mind-neoplasm-rift-pod"
        ],
        statuses: ["restored-mind-hemato-drain", "restored-mind-antigen-purged", "restored-mind-nanite-dissolution", "restored-mind-dormant-spores"]
    }
};

function isPlayerTeam(team) {
    if (!team) return false;
    try {
        if (Vars.player && Vars.player.team && Vars.player.team() === team) return true;
    } catch (e1) {}
    try {
        if (Vars.state && Vars.state.rules && Vars.state.rules.defaultTeam === team) return true;
    } catch (e2) {}
    return false;
}

function ensureModDatabaseVisibility(content) {
    if (!content) return;
    try {
        var ashveil = Vars.content.planet("restored-mind-ashveil");
        var erekir = Vars.content.planet("erekir");
        if (content.databaseTabs) {
            if (ashveil) content.databaseTabs.add(ashveil);
            if (erekir) content.databaseTabs.add(erekir);
        }
        if (typeof content.hidden === "boolean" && content.hidden) {
            var nm = String(content.name || "");
            if (nm.indexOf("restored-mind-") === 0) {
                content.hidden = false;
            }
        }
    } catch (e) {}
}

function unlockBestiaryEntry(content, quiet) {
    if (!content) return false;
    try {
        if (typeof content.unlocked === "function" && content.unlocked()) return false;
        ensureModDatabaseVisibility(content);

        if (quiet && typeof content.quietUnlock === "function") {
            content.quietUnlock();
        } else if (typeof content.unlock === "function") {
            content.unlock();
        } else if (typeof content.quietUnlock === "function") {
            content.quietUnlock();
        } else {
            return false;
        }

        if (!quiet && toastCooldown <= 0 && Vars.ui && Vars.ui.hudfrag && Vars.ui.hudfrag.showToast) {
            var label = content.localizedName || content.name || "Entry";
            if (content.uiIcon) {
                try {
                    Vars.ui.hudfrag.showToast(content.uiIcon, "[#92dd7e]Database Logged:[] " + label);
                    toastCooldown = 3.5;
                } catch (eT) {}
            }
        }
        return true;
    } catch (e) {
        return false;
    }
}

function ensureTrackedStatuses() {
    if (trackedStatuses) return trackedStatuses;
    trackedStatuses = [];
    try {
        var seq = Vars.content.statusEffects();
        if (seq) {
            for (var i = 0; i < seq.size; i++) {
                var st = seq.get(i);
                if (!st || !st.name) continue;
                if (String(st.name).indexOf("restored-mind-") === 0) {
                    trackedStatuses.push(st);
                }
            }
        }
    } catch (e) {}
    return trackedStatuses;
}

function unlockActiveStatusesOnUnit(u) {
    if (!u || typeof u.hasEffect !== "function") return;
    var list = ensureTrackedStatuses();
    for (var i = 0; i < list.length; i++) {
        var st = list[i];
        try {
            if (!st.unlocked() && u.hasEffect(st)) {
                unlockBestiaryEntry(st, false);
            }
        } catch (e) {}
    }
}

function checkSectorCapturedSafe(presetName) {
    try {
        var sec = Vars.content.sector(presetName);
        if (!sec) return false;
        if (sec.sector && typeof sec.sector.isCaptured === "function" && sec.sector.isCaptured()) return true;
        if (sec.sector && sec.sector.hasBase && sec.sector.hasBase()) return true;
    } catch (e) {}
    return false;
}

function unlockRetroGroup(group) {
    if (!group) return;
    var i, c;
    for (i = 0; i < group.units.length; i++) {
        try { c = Vars.content.unit(group.units[i]); if (c) unlockBestiaryEntry(c, true); } catch (e1) {}
    }
    for (i = 0; i < group.blocks.length; i++) {
        try { c = Vars.content.block(group.blocks[i]); if (c) unlockBestiaryEntry(c, true); } catch (e2) {}
    }
    for (i = 0; i < group.statuses.length; i++) {
        try { c = Vars.content.statusEffect(group.statuses[i]); if (c) unlockBestiaryEntry(c, true); } catch (e3) {}
    }
}

function syncRetroactiveSectorUnlocks() {
    if (checkSectorCapturedSafe("restored-mind-neoplasm_canyon_containment")) unlockRetroGroup(RETRO_TIER_UNLOCKS.canyon);
    if (checkSectorCapturedSafe("restored-mind-neoplasm_shattered_atolls"))   unlockRetroGroup(RETRO_TIER_UNLOCKS.atolls);
    if (checkSectorCapturedSafe("restored-mind-neoplasm_subzero_refinery"))   unlockRetroGroup(RETRO_TIER_UNLOCKS.subzero);
    if (checkSectorCapturedSafe("restored-mind-neoplasm_obsidian_caldera"))   unlockRetroGroup(RETRO_TIER_UNLOCKS.caldera);
    if (checkSectorCapturedSafe("restored-mind-neoplasm_vascular_rift") ||
        checkSectorCapturedSafe("restored-mind-neoplasm_biomass_trench") ||
        checkSectorCapturedSafe("restored-mind-neoplasm_fall_of_ashgate")) {
        unlockRetroGroup(RETRO_TIER_UNLOCKS.rift);
    }
}

function initBestiary() {
    if (hooked) return;
    hooked = true;

    // 1. Defeated Enemy Units -> Permanently unlock in Core Database!
    try {
        if (typeof UnitDestroyEvent !== "undefined") {
            Events.on(UnitDestroyEvent, function(e) {
                if (!e || !e.unit || !e.unit.type) return;
                if (Vars.state && Vars.state.isEditor && Vars.state.isEditor()) return;
                var u = e.unit;
                if (isPlayerTeam(u.team)) {
                    // Still log any custom debuffs the enemy inflicted on our unit!
                    unlockActiveStatusesOnUnit(u);
                    return;
                }
                unlockBestiaryEntry(u.type, false);
                unlockActiveStatusesOnUnit(u);
            });
        }
    } catch (eU) {
        Log.err("[NeoplasmBestiary] UnitDestroyEvent hook error: " + eU);
    }

    // 2. Destroyed Enemy Blocks / Organs / Spawners / Infested Structures -> Unlock in Core Database!
    try {
        if (typeof BlockDestroyEvent !== "undefined") {
            Events.on(BlockDestroyEvent, function(e) {
                if (!e || !e.tile) return;
                if (Vars.state && Vars.state.isEditor && Vars.state.isEditor()) return;
                var blk = null;
                var team = null;
                if (e.tile.build) {
                    blk = e.tile.build.block;
                    team = e.tile.build.team;
                } else if (typeof e.tile.block === "function") {
                    blk = e.tile.block();
                }
                if (!blk) return;
                if (team && isPlayerTeam(team)) return;
                if (typeof Team !== "undefined" && team === Team.derelict) return;
                unlockBestiaryEntry(blk, false);
            });
        }
    } catch (eB) {
        Log.err("[NeoplasmBestiary] BlockDestroyEvent hook error: " + eB);
    }

    // Ensure all 15 Infested Erekir units + all 13 Ferro-Swarm units appear in both Erekir & Ashveil Core Database tabs
    var infDbUnits = [
        "restored-mind-infested-stell", "restored-mind-infested-merui", "restored-mind-infested-elude",
        "restored-mind-infested-locus", "restored-mind-infested-cleroi", "restored-mind-infested-avert",
        "restored-mind-infested-precept", "restored-mind-infested-anthicus", "restored-mind-infested-obviate",
        "restored-mind-infested-vanquish", "restored-mind-infested-tecta", "restored-mind-infested-quell",
        "restored-mind-infested-conquer", "restored-mind-infested-collaris", "restored-mind-infested-disrupt",
        "restored-mind-neoplasm-larva", "restored-mind-brood-weaver", "restored-mind-spore-lurker",
        "restored-mind-rift-sovereign",
        "restored-mind-bulwark-warden", "restored-mind-cordon-drone",
        "restored-mind-quarantine-nanite", "restored-mind-nanite-swarm",
        "restored-mind-ferro-mite", "restored-mind-ferro-drone", "restored-mind-ferro-volt",
        "restored-mind-ferro-constructor", "restored-mind-ferro-strider", "restored-mind-ferro-harvester",
        "restored-mind-ferro-hacker", "restored-mind-ferro-disassembler", "restored-mind-ferro-wraith",
        "restored-mind-ferro-reaper", "restored-mind-ferro-prism", "restored-mind-ferro-aegis",
        "restored-mind-ferro-tachyon", "restored-mind-ferro-overseer", "restored-mind-ferro-colossus"
    ];
    for (var iu = 0; iu < infDbUnits.length; iu++) {
        try {
            var uObj = Vars.content.unit(infDbUnits[iu]);
            if (uObj) ensureModDatabaseVisibility(uObj);
        } catch (eDbU) {}
    }

    var ferroDbBlocks = [
        "restored-mind-ferro-nexus", "restored-mind-ferro-cable", "restored-mind-ferro-extractor",
        "restored-mind-ferro-smelter", "restored-mind-ferro-processor", "restored-mind-ferro-overclock-core",
        "restored-mind-ferro-matter-vault", "restored-mind-ferro-matter-forge", "restored-mind-ferro-blueprint-lab",
        "restored-mind-ferro-dyson-relay", "restored-mind-ferro-printer", "restored-mind-ferro-assembler-drone-bay",
        "restored-mind-ferro-air-hangar", "restored-mind-ferro-siege-works", "restored-mind-ferro-foundry",
        "restored-mind-ferro-singularity-bay", "restored-mind-ferro-orbital-uplink", "restored-mind-ferro-phase-breacher",
        "restored-mind-ferro-rail-turret", "restored-mind-ferro-tesla-pylon", "restored-mind-ferro-ion-cannon",
        "restored-mind-ferro-shield-projector", "restored-mind-ferro-warp-gate", "restored-mind-ferro-wall",
        "restored-mind-ferro-emp-mine", "restored-mind-ferro-jammer", "restored-mind-ferro-lidar-spire"
    ];
    for (var ib = 0; ib < ferroDbBlocks.length; ib++) {
        try {
            var bObj = Vars.content.block(ferroDbBlocks[ib]);
            if (bObj) ensureModDatabaseVisibility(bObj);
        } catch (eDbB) {}
    }

    syncRetroactiveSectorUnlocks();
}

function updateBestiary() {
    if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;

    var dt = Time.delta / 60.0;
    if (toastCooldown > 0) toastCooldown = Math.max(0, toastCooldown - dt);

    statusScanAccum += dt;
    if (statusScanAccum < 3.5) return;
    statusScanAccum = 0;

    var snap = colonyMod.getSnapshot();
    if (!snap) return;

    // Unlock custom Neoplasm / Containment status effects seen on live Neoplasm units
    var bio = snap.bioUnits || [];
    for (var i = 0; i < bio.length; i++) {
        var u = bio[i];
        if (!u || u.dead) continue;
        unlockActiveStatusesOnUnit(u);
    }
}

function onWorldLoad() {
    statusScanAccum = 0;
    toastCooldown = 0;
    if (!retroDone) {
        retroDone = true;
        syncRetroactiveSectorUnlocks();
    }
}

module.exports = {
    initBestiary: initBestiary,
    updateBestiary: updateBestiary,
    onWorldLoad: onWorldLoad
};
