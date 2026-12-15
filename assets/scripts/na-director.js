// Neoplasm: Living Infection + Apex - True Evolution Pod Director (v1.12.0)
// Consumes na-colony.js snapshot + na-evolution.js live evolutionary pressures:
// - Respects Play-As-Neoplasm Spread (autoExpand) toggle.
// - Dynamically shifts Apex brood pod caps, spawn chances & growth tempo to counter player tactics.
// - Uses na-planner.js for resource-matched, zoned, corridor-spaced pod placement.

var config = require("na-config");
var colonyMod = require("na-colony");
var planner = require("na-planner");
var evoMod = require("na-evolution");
var campaignMod = require("na-campaign");

var growthTimerSec = 0;
var bossCooldownByTeam = {};
var prevBossAliveByTeam = {};

function showAlert(msg) {
    if (!config.alertsEnabled()) return;
    try {
        if (Vars.ui && Vars.ui.announce) {
            Vars.ui.announce(msg);
            return;
        }
    } catch (e) {
        // Fallback
    }
    try {
        if (Vars.ui && Vars.ui.showInfoFade) {
            Vars.ui.showInfoFade(msg);
        }
    } catch (e2) {
        // Ignore
    }
}

function concatLists(a, b) {
    var out = [];
    if (a) {
        for (var i = 0; i < a.length; i++) out.push(a[i]);
    }
    if (b) {
        for (var j = 0; j < b.length; j++) out.push(b[j]);
    }
    return out;
}

function placePodAtSpot(podBlock, team, spot) {
    if (!podBlock || !team || !spot) return null;
    try {
        var tile = Vars.world.tile(spot.x, spot.y);
        if (!tile) return null;
        colonyMod.setTileNet(tile, podBlock, team, 0);
        var pFx = colonyMod.getHatchEffect();
        if (pFx) {
            pFx.at(spot.x * Vars.tilesize, spot.y * Vars.tilesize);
        }
        return spot;
    } catch (e) {
        Log.err("[NeoplasmApex] Pod placement error: " + e);
        return null;
    }
}

function trySmartGrowPod(podBlock, colony, zonePref, reqBase, reqHeavy, reqOxide, reqApex) {
    if (!podBlock || !colony || !colony.components || colony.components.length === 0) return null;
    var team = colony.team;
    var enforceSmart = config.smartFactoriesEnabled();

    for (var i = 0; i < colony.components.length && i < 4; i++) {
        var comp = colony.components[i];
        if (comp.hearts.length === 0 || comp.cords.length === 0) continue;

        if (enforceSmart) {
            if (reqBase && comp.drillsByTier[0] <= 0) continue;
            if (reqHeavy && comp.drillsByTier[1] <= 0 && comp.carbonDigestors.length <= 0) continue;
            if (reqOxide && comp.oxideVats.length <= 0) continue;
            if (reqApex && comp.drillsByTier[3] <= 0 && comp.tungstenCalcifiers.length <= 0) continue;
        }

        var anchors = [];
        if (reqApex) {
            anchors = concatLists(anchors, comp.apexDrills);
            anchors = concatLists(anchors, comp.tungstenCalcifiers);
        }
        if (reqOxide) anchors = concatLists(anchors, comp.oxideVats);
        if (reqHeavy && anchors.length === 0) {
            anchors = concatLists(anchors, comp.heavyDrills);
            anchors = concatLists(anchors, comp.carbonDigestors);
        }
        if (reqBase && anchors.length === 0) anchors = concatLists(anchors, comp.baseDrills);

        var spot = planner.findSmartPlacementSpot(podBlock, comp, team, zonePref, anchors);
        if (spot) {
            return placePodAtSpot(podBlock, team, spot);
        }
    }

    return null;
}

function computePodCapsAndChances(colony) {
    var team = colony.team;
    var fortT = evoMod.getTraitTier(team, "fortress");
    var thermT = evoMod.getTraitTier(team, "thermal");
    var cryoT = evoMod.getTraitTier(team, "cryo");
    var aaT = evoMod.getTraitTier(team, "antiAir");
    var swT = evoMod.getTraitTier(team, "swarm");
    var contT = evoMod.getTraitTier(team, "containment");

    var bMite = evoMod.getUnitCompositionBias(team, "mite");
    var bVip  = evoMod.getUnitCompositionBias(team, "viper");
    var bMat  = evoMod.getUnitCompositionBias(team, "matriarch");
    var bInf  = evoMod.getUnitCompositionBias(team, "infector");
    var bRam  = evoMod.getUnitCompositionBias(team, "ram");
    var bWasp = evoMod.getUnitCompositionBias(team, "wasp");
    var bCol  = evoMod.getUnitCompositionBias(team, "colossus");
    var bWeav = evoMod.getUnitCompositionBias(team, "weaver");
    var bLurk = evoMod.getUnitCompositionBias(team, "lurker");

    var miteCap = (swT >= 2 || bMite >= 1.25) ? 2 : 1;
    var viperCap = (fortT >= 2 || contT >= 2 || cryoT >= 2 || aaT >= 2) ? 2 : 1;
    var matriarchCap = (thermT >= 2 && bMat >= 1.0) ? 2 : 1;
    var infectorCap = (fortT >= 2 || contT >= 2) ? 2 : 1;
    var ramCap = (fortT >= 2 || aaT >= 2) ? 2 : 1;
    var waspCap = (bWasp >= 1.20) ? 2 : 1;

    return {
        miteCap: miteCap,
        viperCap: viperCap,
        matriarchCap: matriarchCap,
        infectorCap: infectorCap,
        ramCap: ramCap,
        waspCap: waspCap,
        matriarchChance: Math.max(0.20, Math.min(0.82, 0.42 * bMat)),
        viperChance:     Math.max(0.25, Math.min(0.85, 0.54 * bVip)),
        infectorChance:  Math.max(0.25, Math.min(0.85, 0.55 * bInf)),
        ramChance:       Math.max(0.25, Math.min(0.82, 0.50 * bRam)),
        waspChance:      Math.max(0.18, Math.min(0.78, 0.48 * bWasp)),
        colossusChance:  Math.max(0.22, Math.min(0.78, 0.45 * bCol)),
        weaverChance:    Math.max(0.22, Math.min(0.76, 0.44 * bWeav)),
        lurkerChance:    Math.max(0.24, Math.min(0.80, 0.48 * bLurk))
    };
}

function runGrowthForColony(colony) {
    var refs = colonyMod.refs;
    var team = colony.team;
    var tid = String(team.id);
    var stage = colony.stage;

    if (colony.hearts <= 0 || stage <= 0) return;
    // Respect Play-As-Neoplasm Spread toggle
    if (!colony.autoExpand) return;

    var caps = computePodCapsAndChances(colony);
    var bossAlive = (colony.apexUnits && ((colony.apexUnits.leviathan || 0) + (colony.apexUnits.rift || 0) > 0));
    var bossCd = bossCooldownByTeam[tid] || 0;

    var secProf = campaignMod.isCampaignPacingActive() ? campaignMod.getSectorProfile() : null;
    var allowBoss = config.bossesEnabled() && (!secProf || secProf.allowBosses !== false);
    var allowInf = (!secProf || secProf.allowAssimilate !== false);

    // 1. Stage 4+: Apex T5 Incubator (Abyssal Leviathan or Rift Sovereign — Backline, Oxide + Tungsten)
    var hasBossPod = (colony.leviathanPods > 0) || ((colony.riftPods || 0) > 0);
    if (stage >= 4 && allowBoss && !hasBossPod && !bossAlive && bossCd <= 0) {
        var preferRift = !!(refs.riftPod && (evoMod.getTraitTier(team, "fortress") >= 2 || evoMod.getTraitTier(team, "containment") >= 2 || Math.random() < 0.45));
        var chosenPod = (preferRift && refs.riftPod) ? refs.riftPod : (refs.leviathanPod || refs.riftPod);
        if (chosenPod) {
            var bossSpot = trySmartGrowPod(chosenPod, colony, "backline", false, false, true, true);
            if (bossSpot) {
                var podLabel = (chosenPod === refs.riftPod) ? "Rift Sovereign Pod" : "Apex Leviathan Incubator";
                showAlert("[#fbc0ff]Neoplasm Colony grew a " + podLabel + " at (" + bossSpot.x + ", " + bossSpot.y + ")![]");
                return;
            }
        }
    }

    // 1b. Stage 3+: Plague Colossus Pod (T4 Bio-Artillery Siege Walker — Backline, Graphite + Oxide + Tungsten)
    if (stage >= 3 && refs.colossusPod && (colony.colossusPods || 0) < 1 && Math.random() < caps.colossusChance) {
        var colSpot = trySmartGrowPod(refs.colossusPod, colony, "backline", false, true, true, true);
        if (colSpot) return;
    }

    // 1c. Stage 3+: Subterranean Lurker Pod (T3 Burrowing Predator — Frontline, Graphite + Oxide)
    if (stage >= 3 && refs.lurkerPod && (colony.lurkerPods || 0) < 1 && Math.random() < caps.lurkerChance) {
        var lurkSpot = trySmartGrowPod(refs.lurkerPod, colony, "frontline", false, true, true, false);
        if (lurkSpot) return;
    }

    // 1d. Stage 3+: Brood Weaver Pod (T3 Bio-Medic & Web-Trapper — Backline, Graphite + Oxide)
    if (stage >= 3 && refs.weaverPod && (colony.weaverPods || 0) < 1 && Math.random() < caps.weaverChance) {
        var weavSpot = trySmartGrowPod(refs.weaverPod, colony, "backline", false, true, true, false);
        if (weavSpot) return;
    }

    // 2. Stage 3+: Spore Matriarch Pod (Air Pivot / Anti-Fire / Plague boosted!)
    if (stage >= 3 && refs.matriarchPod && colony.matriarchPods < caps.matriarchCap && Math.random() < caps.matriarchChance) {
        var matSpot = trySmartGrowPod(refs.matriarchPod, colony, "backline", true, false, true, false);
        if (matSpot) return;
    }

    // 2b. Stage 2+: Spore Infector Pod (respects sector assimilation progression!)
    if (stage >= 2 && allowInf && refs.infectorPod && (colony.infectorPods || 0) < caps.infectorCap && Math.random() < caps.infectorChance) {
        var infSpot = trySmartGrowPod(refs.infectorPod, colony, "frontline", true, false, true, false);
        if (infSpot) return;
    }

    // 2c. Stage 2+: Carrion Ram Pod (Armored Wall-Breaker — Frontline, Graphite + Oxide)
    if (stage >= 2 && refs.ramPod && (colony.ramPods || 0) < caps.ramCap && Math.random() < caps.ramChance) {
        var ramSpot = trySmartGrowPod(refs.ramPod, colony, "frontline", false, true, true, false);
        if (ramSpot) return;
    }

    // 2d. Stage 2+: Blight Wasp Pod (Fast Air Interceptor — Backline, Beryllium + Oxide)
    if (stage >= 2 && refs.waspPod && (colony.waspPods || 0) < caps.waspCap && Math.random() < caps.waspChance) {
        var waspSpot = trySmartGrowPod(refs.waspPod, colony, "backline", true, false, true, false);
        if (waspSpot) return;
    }

    // 3. Stage 2+: Viper Siphon Pod (Siege / Anti-Turret / Anti-Water / Chitin boosted!)
    if (stage >= 2 && refs.viperPod && colony.viperPods < caps.viperCap && Math.random() < caps.viperChance) {
        var vipSpot = trySmartGrowPod(refs.viperPod, colony, "frontline", false, true, true, false);
        if (vipSpot) return;
    }

    // 4. Stage 1+: Blight Mite Brood Sac (Mycelial Swarm boosted!)
    if (stage >= 1 && refs.mitePod && colony.mitePods < caps.miteCap) {
        trySmartGrowPod(refs.mitePod, colony, "frontline", true, false, false, false);
    }
}

function updateDirector() {
    if (!Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;
    if ((Vars.net && Vars.net.client())) return;

    var snap = colonyMod.getSnapshot();
    if (!snap || snap.teamList.length === 0) return;

    var dtSec = Time.delta / 60.0;

    // Track per-team boss death cooldowns
    var bestSpeedMult = 1.0;
    for (var i = 0; i < snap.teamList.length; i++) {
        var c = snap.teamList[i];
        var tid = String(c.team.id);
        var aliveNow = !!(c.apexUnits && ((c.apexUnits.leviathan || 0) + (c.apexUnits.rift || 0) > 0));
        if (prevBossAliveByTeam[tid] && !aliveNow) {
            bossCooldownByTeam[tid] = 180;
        }
        prevBossAliveByTeam[tid] = aliveNow;

        if (!aliveNow && c.leviathanPods === 0 && (c.riftPods || 0) === 0 && bossCooldownByTeam[tid] > 0) {
            bossCooldownByTeam[tid] = Math.max(0, bossCooldownByTeam[tid] - dtSec);
        }
        var sm = evoMod.getGrowthSpeedMult(c.team);
        if (sm > bestSpeedMult) bestSpeedMult = sm;
    }

    if (!config.isEnabled()) return;

    growthTimerSec += dtSec;
    var baseInterval = config.getGrowthIntervalSec();
    var secProfD = campaignMod.isCampaignPacingActive() ? campaignMod.getSectorProfile() : null;
    var secMult = (secProfD && typeof secProfD.podIntervalMult === "number") ? secProfD.podIntervalMult : 1.0;
    var effectiveInterval = Math.max(28, Math.round((baseInterval * secMult) / bestSpeedMult));

    if (growthTimerSec >= effectiveInterval) {
        growthTimerSec = 0;
        for (var j = 0; j < snap.teamList.length; j++) {
            runGrowthForColony(snap.teamList[j]);
        }
    }
}

function resetWorld() {
    growthTimerSec = 0;
    bossCooldownByTeam = {};
    prevBossAliveByTeam = {};
}

module.exports = {
    updateDirector: updateDirector,
    resetWorld: resetWorld
};
