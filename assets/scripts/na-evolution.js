// Neoplasm: Living Infection + Apex - Intelligent Adaptive Evolution Engine (v2.0.4)
// Preserves all 6 core evolutionary axes while adding:
// 1. Adaptive Defense: diminishing-returns resistances (hard-capped <=55%) + kinetic/explosive/energy profiling
// 2. Adaptive Offense: counter-doctrines & dynamic army composition pivots against threats Neoplasm struggles with
// 3. Evolution Specialization: 6 emergent colony strains (Juggernaut, Pyrophile, Cryovore, Skyraider, Predator, Saboteur)
// 4. Trade-Offs: explicit biological weaknesses & Thermal<->Cryo antagonism so Neoplasm never becomes invincible
// 5. Adaptation Memory: dual-layer short-term pressure + slow-fading epigenetic memory with accelerated re-adaptation
// 6. Colony Intelligence: shared spatial threat hotspots, Synapse neural relays, allied cross-pollination & Colony Directives
// 7. Full AI Integration: drives Tactics, Planner, Director, Spawners, Drop Pods, Elemental, Containment & Assimilation
// 8. Large-Battle Balance & Optimization: total tier budget caps, batched unit mutations, zero per-tick proxy allocations
// Strictly ES5 / Rhino / Mindustry 160.7+ / Android 14+ safe.

var config = require("na-config");
var colonyMod = require("na-colony");
var campaignMod = require("na-campaign");

var AXES = ["thermal", "cryo", "antiAir", "fortress", "swarm", "containment"];

var AXIS_META = {
    thermal:     { name: "Ablative Heat-Scale",    shortName: "Heat-Scale",   colorHex: "#ffa448", statusKey: "thermo" },
    cryo:        { name: "Antifreeze Hemolymph",   shortName: "Antifreeze",   colorHex: "#82e0ff", statusKey: "antifreeze" },
    antiAir:     { name: "Evasive Aero-Chitin",    shortName: "Aero-Chitin",  colorHex: "#fbc0ff", statusKey: "chitinWing" },
    fortress:    { name: "Hardened Bio-Carapace",  shortName: "Bio-Carapace", colorHex: "#c370c9", statusKey: "carapace" },
    swarm:       { name: "Hyper-Mitosis Predator", shortName: "Predator",     colorHex: "#92dd7e", statusKey: "predator" },
    containment: { name: "Containment Overload",   shortName: "Overload",     colorHex: "#ff88cc", statusKey: null }
};

var SPECIALIZATIONS = {
    juggernaut: { axis: "fortress",    name: "Siege Carapace",     colorHex: "#c370c9", directive: "SIEGE_BREACH" },
    pyrophile:  { axis: "thermal",     name: "Thermophile",        colorHex: "#ffa448", directive: "ELEMENTAL_STANDOFF" },
    cryovore:   { axis: "cryo",        name: "Cryo-Metabolic",     colorHex: "#82e0ff", directive: "ELEMENTAL_STANDOFF" },
    skyraider:  { axis: "antiAir",     name: "Sky-Stalker",        colorHex: "#fbc0ff", directive: "WIDE_FLANK" },
    predator:   { axis: "swarm",       name: "Apex Swarm",         colorHex: "#92dd7e", directive: "SWARM_RUSH" },
    saboteur:   { axis: "containment", name: "Quarantine-Breaker", colorHex: "#ff88cc", directive: "PURGE_PYLONS" }
};

var AXIS_TO_SPEC = {
    fortress: "juggernaut",
    thermal: "pyrophile",
    cryo: "cryovore",
    antiAir: "skyraider",
    swarm: "predator",
    containment: "saboteur"
};

var TIER_THRESHOLDS = [28, 56, 86]; // Tier 1, Tier 2, Tier 3 (Apex)
var MAX_ELEM_RESIST = 0.55;         // Hard balance ceiling (never invincible!)
var MAX_CONT_RESIST = 0.40;
var MAX_MUTATE_PER_TICK = 72;       // Mobile-friendly batch cap for 200+ unit sieges
var MAX_HOTSPOTS = 8;

// Vanilla & mod turret damage-type hints for Adaptive Defense profiling
var ENERGY_TURRET_HINTS = {
    "sublimate": true, "lustre": true, "afflict": true, "malign": true,
    "lancer": true, "arc": true, "meltdown": true, "parallax": true,
    "restored-mind-uv-disruptor": true, "restored-mind-arc-sterilizer": true,
    "restored-mind-thermal-lance": true, "restored-mind-plasma-incinerator": true
};
var EXPLOSIVE_TURRET_HINTS = {
    "titan": true, "scathe": true, "smite": true, "ripple": true, "swarmer": true,
    "restored-mind-cryo-mortar": true
};

var evoStatuses = {
    ready: false,
    carapace: null,
    thermo: null,
    antifreeze: null,
    chitinWing: null,
    predator: null,
    burning: null,
    melting: null,
    freezing: null,
    snared: null,
    neoplasmLiq: null
};

var teamEvo = {};
var eventsHooked = false;
var senseAccum = 0;
var mutateAccum = 0;
var silenceAccum = 0;
var mutateCursor = 0;
var lastHpMap = {};
var killHealStampById = {};
var evoRings = [];
var eventScanStamp = -1;
var eventScanCount = 0;

function safeStatus(name) {
    try { return Vars.content.statusEffect(name); } catch (e) { return null; }
}

function safeLiquid(name) {
    try { return Vars.content.liquid(name); } catch (e) { return null; }
}

function ensureEvoRefs() {
    if (evoStatuses.ready) return;
    evoStatuses.carapace    = safeStatus("restored-mind-evo-carapace");
    evoStatuses.thermo      = safeStatus("restored-mind-evo-thermo");
    evoStatuses.antifreeze  = safeStatus("restored-mind-evo-antifreeze");
    evoStatuses.chitinWing  = safeStatus("restored-mind-evo-chitin-wing");
    evoStatuses.predator    = safeStatus("restored-mind-evo-predator");
    evoStatuses.snared      = safeStatus("restored-mind-snared-web");
    evoStatuses.burning     = safeStatus("burning");
    evoStatuses.melting     = safeStatus("melting");
    evoStatuses.freezing    = safeStatus("freezing");
    evoStatuses.neoplasmLiq = safeLiquid("neoplasm");
    evoStatuses.ready = true;
}

function showEvoAlert(msg) {
    if (!config.alertsEnabled()) return;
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

function makeZeroAxisMap() {
    return { thermal: 0, cryo: 0, antiAir: 0, fortress: 0, swarm: 0, containment: 0 };
}

function ensureTeamState(team) {
    if (!team) return null;
    var tid = String(team.id);
    if (!teamEvo[tid]) {
        teamEvo[tid] = {
            team: team,
            pressures: makeZeroAxisMap(),
            memory: makeZeroAxisMap(),        // Long-term epigenetic threat memory (0..100)
            effective: makeZeroAxisMap(),     // Blended pressure*0.80 + memory*0.20
            lastSeenTick: makeZeroAxisMap(),  // Time.time when axis was last reinforced
            tiers: makeZeroAxisMap(),
            dmgProfile: { kinetic: 0, explosive: 0, energy: 0 },
            synapseBonus: 1.0,
            activeList: [],
            dominant: null,
            dominantTier: 0,
            specialization: null,
            directive: "PROBE",
            hotspots: [],                     // Shared spatial threat intel [{ x, y, axis, weight, time }]
            lastAlertTime: {},
            lastSpecAlert: -9999,
            tagText: ""
        };
    }
    return teamEvo[tid];
}

function isBioUnitName(nm) {
    return colonyMod.isNeoplasmBioUnitName(nm);
}

// Diminishing-returns + memory-accelerated pressure recording (with Synapse neural relay!)
function recordPressure(team, axis, amount) {
    if (!config.evolutionEnabled()) return;
    if (!team || !axis || typeof amount !== "number" || amount <= 0) return;
    var st = ensureTeamState(team);
    if (!st || st.pressures[axis] === undefined) return;

    var cur = st.pressures[axis];
    var mem = st.memory[axis] || 0;

    // 1. Diminishing returns as pressure climbs toward 100 (prevents instant snap to Tier III)
    var dimMult = 1.0 / (1.0 + 0.014 * cur);
    // 2. Epigenetic memory accelerates re-adaptation to previously-fought threats (up to +70%)
    var memAccel = 1.0 + Math.min(0.70, (mem / 100.0) * 0.70);
    // 3. Synapse neural relay bonus (capped at 1.24x)
    var synMult = st.synapseBonus || 1.0;

    var delta = Math.min(18.0, amount * dimMult * memAccel * synMult);
    st.pressures[axis] = Math.min(100.0, cur + delta);
    st.lastSeenTick[axis] = (typeof Time !== "undefined" && typeof Time.time === "number") ? Time.time : 0;

    // Gently imprint sustained threat into long-term memory
    if (st.pressures[axis] > st.memory[axis]) {
        st.memory[axis] = Math.min(85.0, st.memory[axis] + delta * 0.22);
    }

    // Antagonistic Thermal <-> Cryo biological suppression: heavy exposure to one trims opposite pressure slightly
    if (axis === "thermal" && st.pressures.cryo > 20) {
        st.pressures.cryo = Math.max(0, st.pressures.cryo - delta * 0.16);
    } else if (axis === "cryo" && st.pressures.thermal > 20) {
        st.pressures.thermal = Math.max(0, st.pressures.thermal - delta * 0.16);
    }
}

function recordDamageProfile(team, kind, amount) {
    if (!config.evolutionEnabled() || !team || !kind || amount <= 0) return;
    var st = ensureTeamState(team);
    if (!st || st.dmgProfile[kind] === undefined) return;
    var cur = st.dmgProfile[kind];
    st.dmgProfile[kind] = Math.min(100.0, cur + amount / (1.0 + 0.015 * cur));
}

// Shared Colony Spatial Threat Hotspot Memory (bounded ring buffer, merges nearby reports!)
function recordThreatHotspot(team, wx, wy, axis, weight) {
    if (!config.evolutionEnabled() || !team || !axis) return;
    var st = ensureTeamState(team);
    if (!st) return;
    var now = (typeof Time !== "undefined" && typeof Time.time === "number") ? Time.time : 0;
    var list = st.hotspots;
    var mergeR2 = 136 * 136;

    for (var i = 0; i < list.length; i++) {
        var hs = list[i];
        var dx = hs.x - wx;
        var dy = hs.y - wy;
        if (dx * dx + dy * dy <= mergeR2 && hs.axis === axis) {
            hs.x = hs.x * 0.65 + wx * 0.35;
            hs.y = hs.y * 0.65 + wy * 0.35;
            hs.weight = Math.min(25.0, hs.weight + (weight || 2.0));
            hs.time = now;
            return;
        }
    }

    if (list.length >= MAX_HOTSPOTS) {
        var oldestIdx = 0;
        var oldestScore = list[0].weight - Math.max(0, (now - list[0].time) / 600.0);
        for (var j = 1; j < list.length; j++) {
            var sc = list[j].weight - Math.max(0, (now - list[j].time) / 600.0);
            if (sc < oldestScore) {
                oldestScore = sc;
                oldestIdx = j;
            }
        }
        list[oldestIdx].x = wx;
        list[oldestIdx].y = wy;
        list[oldestIdx].axis = axis;
        list[oldestIdx].weight = Math.min(25.0, weight || 2.0);
        list[oldestIdx].time = now;
    } else {
        list.push({ x: wx, y: wy, axis: axis, weight: Math.min(25.0, weight || 2.0), time: now });
    }
}

function getEvolutionState(team) {
    if (!team) return null;
    return ensureTeamState(team);
}

function getTraitTier(team, axis) {
    if (!config.evolutionEnabled() || !team || !axis) return 0;
    var st = teamEvo[String(team.id)];
    if (!st || st.tiers[axis] === undefined) return 0;
    return st.tiers[axis] | 0;
}

function getPressure(team, axis) {
    if (!config.evolutionEnabled() || !team || !axis) return 0;
    var st = teamEvo[String(team.id)];
    if (!st || st.pressures[axis] === undefined) return 0;
    return st.pressures[axis];
}

function getMemory(team, axis) {
    if (!config.evolutionEnabled() || !team || !axis) return 0;
    var st = teamEvo[String(team.id)];
    if (!st || st.memory[axis] === undefined) return 0;
    return st.memory[axis];
}

function getSpecialization(team) {
    if (!config.evolutionEnabled() || !team) return null;
    var st = teamEvo[String(team.id)];
    return st ? st.specialization : null;
}

function getColonyDirective(team) {
    if (!config.evolutionEnabled() || !team) return "PROBE";
    var st = teamEvo[String(team.id)];
    return (st && st.directive) ? st.directive : "PROBE";
}

function getThreatHotspots(team, axisFilter) {
    if (!config.evolutionEnabled() || !team) return [];
    var st = teamEvo[String(team.id)];
    if (!st || !st.hotspots || st.hotspots.length === 0) return [];
    if (!axisFilter) return st.hotspots;
    var out = [];
    for (var i = 0; i < st.hotspots.length; i++) {
        if (st.hotspots[i].axis === axisFilter) out.push(st.hotspots[i]);
    }
    return out;
}

// ==============================================================================
// 1. REAL-TIME BATTLEFIELD EVENT SENSING (DAMAGE TYPES, DEATHS, KILLS, WALL CLASHES)
// ==============================================================================
function inspectNearbyEnemyTurrets(u, snap, radiusPx) {
    var out = { nearGroundTurret: false, nearAirTurret: false, dmgKind: "kinetic" };
    if (!snap || !snap.enemyTurrets) return out;
    var list = snap.enemyTurrets;
    var bestD2 = 1e12;
    for (var i = 0; i < list.length; i++) {
        var et = list[i];
        if (!et || !et.build || et.build.dead || et.team === u.team) continue;
        var dx = et.x - u.x;
        var dy = et.y - u.y;
        var effR = Math.max(radiusPx, (et.range || 160) + 32);
        var d2 = dx * dx + dy * dy;
        if (d2 <= effR * effR) {
            if (et.targetGround) out.nearGroundTurret = true;
            if (et.targetAir) out.nearAirTurret = true;
            if (d2 < bestD2 && et.build.block && et.build.block.name) {
                bestD2 = d2;
                var bnm = String(et.build.block.name);
                if (ENERGY_TURRET_HINTS[bnm]) out.dmgKind = "energy";
                else if (EXPLOSIVE_TURRET_HINTS[bnm]) out.dmgKind = "explosive";
                else out.dmgKind = "kinetic";
            }
        }
    }
    return out;
}

var nearCntTeam = null;
var nearCntWx = 0;
var nearCntWy = 0;
var nearCntR2 = 0;
var nearCntVal = 0;
var cachedNearbyEnemyCons = null;
var cachedFallbackEnemyCons = null;

function getNearbyEnemyCons() {
    if (!cachedNearbyEnemyCons) {
        cachedNearbyEnemyCons = cons(function(other) {
            if (nearCntVal >= 4 || !other || other.dead) return;
            var dx = other.x - nearCntWx;
            var dy = other.y - nearCntWy;
            if (dx * dx + dy * dy <= nearCntR2) nearCntVal++;
        });
    }
    return cachedNearbyEnemyCons;
}

function getFallbackEnemyCons() {
    if (!cachedFallbackEnemyCons) {
        cachedFallbackEnemyCons = cons(function(other) {
            if (nearCntVal >= 4 || !other || other.dead || other.team === nearCntTeam) return;
            var dx = other.x - nearCntWx;
            var dy = other.y - nearCntWy;
            if (dx * dx + dy * dy <= nearCntR2) nearCntVal++;
        });
    }
    return cachedFallbackEnemyCons;
}

function countNearbyEnemyUnits(team, wx, wy, radiusPx) {
    // Throttle event-driven unit scans to max 6 per frame so mass explosions never stutter Android FPS
    var tNow = Math.floor(Time.time);
    if (tNow !== eventScanStamp) {
        eventScanStamp = tNow;
        eventScanCount = 0;
    }
    if (eventScanCount >= 6) return 0;
    eventScanCount++;

    nearCntTeam = team;
    nearCntWx = wx;
    nearCntWy = wy;
    nearCntR2 = radiusPx * radiusPx;
    nearCntVal = 0;
    try {
        if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
            Units.nearbyEnemies(team, wx - radiusPx, wy - radiusPx, radiusPx * 2, radiusPx * 2, getNearbyEnemyCons());
            return nearCntVal;
        }
        Groups.unit.each(getFallbackEnemyCons());
    } catch (e) {}
    return nearCntVal;
}

function hookEvolutionEvents() {
    if (eventsHooked) return;
    eventsHooked = true;

    // A. UnitDestroyEvent: learn damage types & hotspots from Neoplasm losses + bounded Predator kill-feeding!
    try {
        if (typeof UnitDestroyEvent !== "undefined") {
            Events.on(UnitDestroyEvent, function(e) {
                if (Vars.net && Vars.net.client()) return;
                if (!config.evolutionEnabled()) return;
                if (!e || !e.unit || !e.unit.type || !e.unit.team) return;

                var u = e.unit;
                var nm = String(u.type.name || "");
                var snap = colonyMod.getSnapshot();
                if (!snap) return;

                if (isBioUnitName(nm)) {
                    var weight = (nm === "restored-mind-neoplasm-larva") ? 0.8 : Math.min(13, Math.max(3.2, (u.maxHealth || 200) / 145.0));
                    var flying = !!(u.type.flying);

                    try {
                        if (evoStatuses.burning && u.hasEffect(evoStatuses.burning)) {
                            recordPressure(u.team, "thermal", weight * 1.30);
                            recordThreatHotspot(u.team, u.x, u.y, "thermal", weight * 0.45);
                        }
                        if (evoStatuses.melting && u.hasEffect(evoStatuses.melting)) {
                            recordPressure(u.team, "thermal", weight * 1.40);
                            recordThreatHotspot(u.team, u.x, u.y, "thermal", weight * 0.50);
                        }
                        if (colonyMod.refs.sterileStatus && u.hasEffect(colonyMod.refs.sterileStatus)) {
                            recordPressure(u.team, "thermal", weight * 1.45);
                            recordPressure(u.team, "containment", weight * 0.85);
                            recordThreatHotspot(u.team, u.x, u.y, "containment", weight * 0.50);
                        }
                        if (evoStatuses.freezing && u.hasEffect(evoStatuses.freezing)) {
                            recordPressure(u.team, "cryo", weight * 1.50);
                            recordThreatHotspot(u.team, u.x, u.y, "cryo", weight * 0.50);
                        }
                    } catch (eSt) {}

                    var turCtx = inspectNearbyEnemyTurrets(u, snap, 220);
                    if (turCtx.nearGroundTurret || turCtx.nearAirTurret) {
                        recordDamageProfile(u.team, turCtx.dmgKind, weight * 0.85);
                    }
                    if (flying) {
                        recordPressure(u.team, "antiAir", turCtx.nearAirTurret ? (weight * 1.40) : (weight * 0.90));
                        recordThreatHotspot(u.team, u.x, u.y, "antiAir", weight * 0.45);
                    } else if (turCtx.nearGroundTurret) {
                        recordPressure(u.team, "fortress", weight * 1.30);
                        recordThreatHotspot(u.team, u.x, u.y, "fortress", weight * 0.45);
                    }

                    var enemyNear = countNearbyEnemyUnits(u.team, u.x, u.y, 175);
                    if (enemyNear >= 1) {
                        recordPressure(u.team, "swarm", weight * Math.min(1.65, 0.65 + enemyNear * 0.32));
                        recordThreatHotspot(u.team, u.x, u.y, "swarm", weight * 0.40);
                        recordDamageProfile(u.team, "kinetic", weight * 0.55);
                    }
                    delete lastHpMap[u.id];
                    delete killHealStampById[u.id];
                } else {
                    // Enemy unit died -> Predator Tier 3 Biomass Feeding (bounded with 3.0s per-unit ICD!)
                    var bUnits = snap.bioUnits || [];
                    var healR2 = 128 * 128;
                    var nowT = Time.time;
                    for (var i = 0; i < bUnits.length; i++) {
                        var bu = bUnits[i];
                        if (!bu || bu.dead || bu.team === u.team) continue;
                        if (getTraitTier(bu.team, "swarm") < 3) continue;
                        var lastH = killHealStampById[bu.id] || -9999;
                        if (nowT - lastH < 180) continue;
                        var dx = bu.x - u.x;
                        var dy = bu.y - u.y;
                        if (dx * dx + dy * dy <= healR2) {
                            killHealStampById[bu.id] = nowT;
                            var heal = Math.min(200, (bu.maxHealth || 200) * 0.10);
                            if (bu.health < bu.maxHealth) bu.heal(heal);
                            if (colonyMod.refs.frenzyStatus && bu.apply) {
                                try { bu.apply(colonyMod.refs.frenzyStatus, 150); } catch (eFr) {}
                            }
                        }
                    }
                }
            });
        }
    } catch (eU) {
        Log.err("[NeoplasmEvolution] UnitDestroyEvent hook error: " + eU);
    }

    // B. BlockDestroyEvent: learn from destroyed Neoplasm organs + record breach hotspot
    try {
        if (typeof BlockDestroyEvent !== "undefined") {
            Events.on(BlockDestroyEvent, function(e) {
                if (Vars.net && Vars.net.client()) return;
                if (!config.evolutionEnabled()) return;
                if (!e || !e.tile || !e.tile.build || !e.tile.build.block) return;

                var b = e.tile.build;
                if (!colonyMod.isNeoplasmOrgan(b.block)) return;

                var val = (b.block === colonyMod.refs.heartBlock) ? 14 : (b.block === colonyMod.refs.cordBlock ? 1.1 : 4.2);
                var nearEnemies = countNearbyEnemyUnits(b.team, b.x, b.y, 190);
                if (nearEnemies >= 1) {
                    recordPressure(b.team, "swarm", val * 1.10);
                    if (val >= 4.0) recordThreatHotspot(b.team, b.x, b.y, "swarm", val * 0.5);
                } else {
                    recordPressure(b.team, "fortress", val * 0.85);
                    if (val >= 4.0) recordThreatHotspot(b.team, b.x, b.y, "fortress", val * 0.45);
                }
            });
        }
    } catch (eB) {
        Log.err("[NeoplasmEvolution] BlockDestroyEvent hook error: " + eB);
    }
}

// ==============================================================================
// 2. SILENCE LEGACY JAVA 5-AXIS ADAPTATION & BRIDGE LIVE EVOLUTION HUD
// ==============================================================================
var DIRECTIVE_LABELS = {
    SIEGE_BREACH: "Siege Breach",
    WIDE_FLANK: "Wide Flank",
    SWARM_RUSH: "Swarm Rush",
    PURGE_PYLONS: "Purge Pylons",
    ELEMENTAL_STANDOFF: "Standoff",
    PROBE: "Probing"
};

function pushHudBridge(team, st, existingJst) {
    if (!team) return;
    try {
        var jst = existingJst || colonyMod.getColonyStateObj(team);
        if (!jst) return;
        if (!st) st = ensureTeamState(team);
        var dirLabel = DIRECTIVE_LABELS[st.directive] || "Probing";
        var summary = "";
        if (st.specialization && SPECIALIZATIONS[st.specialization]) {
            var spInfo = SPECIALIZATIONS[st.specialization];
            summary = "[" + spInfo.colorHex + "]" + spInfo.name + "[] [gray]|[] [#82e0ff]" + dirLabel + "[]";
        } else {
            summary = "[#c370c9]Adaptive[] [gray]|[] [lightgray]" + dirLabel + "[]";
        }

        var act = st.activeList || [];
        var tParts = [];
        for (var i = 0; i < act.length && i < 3; i++) {
            var meta = AXIS_META[act[i].key];
            if (!meta) continue;
            tParts.push("[" + meta.colorHex + "]" + meta.shortName + " T" + (act[i].tier | 0) + "[]");
        }
        jst.evoSummaryLine = summary;
        jst.evoTiersLine = tParts.join("  ");
    } catch (eHud) {}
}

function silenceLegacyJavaAdaptation(snap) {
    if (!snap || !snap.teamList) return;
    for (var i = 0; i < snap.teamList.length; i++) {
        var col = snap.teamList[i];
        if (!col || !col.team) continue;
        try {
            var jst = colonyMod.getColonyStateObj(col.team);
            if (!jst) continue;
            jst.recentGroundLosses = 0;
            jst.recentAirLosses = 0;
            jst.recentWaterHits = 0;
            jst.recentThermalHits = 0;
            jst.recentTurretLosses = 0;
            if (typeof jst.lastAnnouncedAdapt === "number") jst.lastAnnouncedAdapt = 99;
            pushHudBridge(col.team, teamEvo[String(col.team.id)], jst);
        } catch (eSil) {}
    }
}

// ==============================================================================
// 3. CONTINUOUS PRESSURE SENSING, SHARED INTELLIGENCE & GENOME EVALUATION
// ==============================================================================
function senseLivePressures(snap, dtSec) {
    var units = snap.bioUnits || [];
    var seen = {};

    for (var i = 0; i < units.length; i++) {
        var u = units[i];
        if (!u || u.dead || !u.type || !u.team) continue;
        var uid = u.id;
        seen[uid] = true;

        var maxHp = Math.max(1, u.maxHealth || 100);
        var prev = lastHpMap[uid];
        lastHpMap[uid] = u.health;

        if (prev !== undefined && prev > u.health) {
            var lostFrac = (prev - u.health) / maxHp;
            if (lostFrac >= 0.08) {
                var amt = Math.min(4.8, 0.9 + lostFrac * 5.5);
                if (u.type.flying) {
                    recordPressure(u.team, "antiAir", amt);
                    recordDamageProfile(u.team, "kinetic", amt * 0.45);
                } else {
                    var tCtx = inspectNearbyEnemyTurrets(u, snap, 220);
                    if (tCtx.nearGroundTurret) {
                        recordPressure(u.team, "fortress", amt);
                        recordDamageProfile(u.team, tCtx.dmgKind, amt * 0.65);
                    } else {
                        recordPressure(u.team, "swarm", amt * 0.85);
                        recordDamageProfile(u.team, "kinetic", amt * 0.50);
                    }
                }
            }
        }
    }
    for (var k in lastHpMap) {
        if (!Object.prototype.hasOwnProperty.call(lastHpMap, k)) continue;
        if (!seen[k]) {
            delete lastHpMap[k];
            delete killHealStampById[k];
        }
    }

    var pylons = snap.pylons || [];
    var scanners = snap.scanners || [];
    var bulkheads = snap.bulkheads || [];
    var enemyTurList = snap.enemyTurrets || [];

    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var col = snap.teamList[ti];
        if (!col || col.hearts <= 0) continue;
        var main = col.components[0];
        if (!main) continue;

        var cTeam = col.team;
        var st = ensureTeamState(cTeam);

        // Colony Intelligence: Synapse nodes act as neural relays (up to +24% adaptation speed)
        var synCount = (main.synapses && main.synapses.length) ? main.synapses.length : 0;
        st.synapseBonus = 1.0 + Math.min(0.24, synCount * 0.06);

        var nearCont = 0;
        var cx = main.centerX * Vars.tilesize;
        var cy = main.centerY * Vars.tilesize;
        var checkR2 = (65 * Vars.tilesize) * (65 * Vars.tilesize);

        for (var p = 0; p < pylons.length; p++) {
            if (pylons[p] && pylons[p].team !== cTeam) {
                var pdx = pylons[p].x - cx;
                var pdy = pylons[p].y - cy;
                if (pdx * pdx + pdy * pdy <= checkR2) {
                    nearCont += 1.35;
                    recordThreatHotspot(cTeam, pylons[p].x, pylons[p].y, "containment", 1.2);
                }
            }
        }
        for (var sc = 0; sc < scanners.length; sc++) {
            if (scanners[sc] && scanners[sc].team !== cTeam) nearCont += 0.85;
        }
        if (bulkheads.length >= 4) nearCont += Math.min(1.8, bulkheads.length * 0.11);

        if (nearCont > 0) {
            recordPressure(cTeam, "containment", Math.min(2.0, nearCont * 0.42 * dtSec));
        }

        var enemyTurCount = 0;
        var enemyAirTurCount = 0;
        for (var et = 0; et < enemyTurList.length; et++) {
            if (enemyTurList[et] && enemyTurList[et].team !== cTeam) {
                enemyTurCount++;
                if (enemyTurList[et].targetAir && !enemyTurList[et].targetGround) enemyAirTurCount++;
            }
        }
        if (enemyTurCount >= 10) {
            recordPressure(cTeam, "fortress", Math.min(0.80, (enemyTurCount - 8) * 0.038 * dtSec));
        }
        if (enemyAirTurCount >= 4) {
            recordPressure(cTeam, "antiAir", Math.min(0.65, (enemyAirTurCount - 3) * 0.05 * dtSec));
        }

        evaluateColonyGenome(col, dtSec);
    }

    // Allied Hive Cross-Pollination: if 2+ Neoplasm teams exist, share 10% of strong threat memory!
    if (snap.teamList.length >= 2) {
        shareAlliedHiveIntelligence(snap, dtSec);
    }
}

function shareAlliedHiveIntelligence(snap, dtSec) {
    var list = snap.teamList;
    for (var i = 0; i < list.length; i++) {
        var cA = list[i];
        if (!cA || cA.hearts <= 0) continue;
        var stA = teamEvo[String(cA.team.id)];
        if (!stA) continue;
        for (var j = 0; j < list.length; j++) {
            if (i === j) continue;
            var cB = list[j];
            if (!cB || cB.hearts <= 0) continue;
            var stB = teamEvo[String(cB.team.id)];
            if (!stB) continue;
            for (var a = 0; a < AXES.length; a++) {
                var ax = AXES[a];
                if (stB.memory[ax] > stA.memory[ax] + 12) {
                    stA.memory[ax] = Math.min(75.0, stA.memory[ax] + (stB.memory[ax] - stA.memory[ax]) * 0.04 * dtSec);
                }
            }
        }
    }
}

function evaluateColonyGenome(col, dtSec) {
    var st = ensureTeamState(col.team);
    if (!st) return;

    var now = Time.time;

    // 1. Decay damage-type profile slowly
    st.dmgProfile.kinetic   = Math.max(0, st.dmgProfile.kinetic   - 0.45 * dtSec);
    st.dmgProfile.explosive = Math.max(0, st.dmgProfile.explosive - 0.45 * dtSec);
    st.dmgProfile.energy    = Math.max(0, st.dmgProfile.energy    - 0.45 * dtSec);

    // 2. Prune stale spatial hotspots (> 90 seconds old)
    for (var hi = st.hotspots.length - 1; hi >= 0; hi--) {
        st.hotspots[hi].weight -= 0.09 * dtSec;
        if (st.hotspots[hi].weight <= 0.25 || (now - st.hotspots[hi].time) > 5400) {
            st.hotspots.splice(hi, 1);
        }
    }

    // 3. Dual-layer decay: short-term pressure fades faster when threat disappears;
    //    long-term epigenetic memory holds onto recent threats, then gradually forgets outdated ones!
    for (var i = 0; i < AXES.length; i++) {
        var ax = AXES[i];
        var unseenSec = Math.max(0, (now - (st.lastSeenTick[ax] || 0)) / 60.0);
        var pDecay = (unseenSec > 45.0) ? (0.95 * dtSec) : (0.55 * dtSec);
        st.pressures[ax] = Math.max(0, st.pressures[ax] - pDecay);

        if (unseenSec > 60.0) {
            // Gradually forget outdated threats over time
            st.memory[ax] = Math.max(0, st.memory[ax] - 0.11 * dtSec);
        } else if (st.pressures[ax] > st.memory[ax] + 4.0) {
            // Consolidate active sustained threat into colony memory
            st.memory[ax] = Math.min(85.0, st.memory[ax] + 0.16 * dtSec);
        }

        // Effective adaptation score blends immediate pressure (80%) + retained memory (20%)
        st.effective[ax] = Math.min(100.0, st.pressures[ax] * 0.80 + st.memory[ax] * 0.20);
    }

    // 4. Dynamic Genome Slot Cap & Total Tier Budget Cap (prevents overpowered stacking!)
    var maxSlots = (col.stage >= 3) ? 3 : (col.stage >= 2 ? 2 : 1);
    var totalTierBudget = (col.stage >= 4) ? 7 : (col.stage === 3 ? 6 : (col.stage === 2 ? 4 : 2));
    var secProf = campaignMod.isCampaignPacingActive() ? campaignMod.getSectorProfile() : null;
    var sectorTierCap = (secProf && typeof secProf.maxEvoTier === "number") ? secProf.maxEvoTier : 3;

    var ranked = [];
    for (var j = 0; j < AXES.length; j++) {
        var key = AXES[j];
        var val = st.effective[key];
        var rawTier = 0;
        if (val >= TIER_THRESHOLDS[2]) rawTier = 3;
        else if (val >= TIER_THRESHOLDS[1]) rawTier = 2;
        else if (val >= TIER_THRESHOLDS[0]) rawTier = 1;
        if (rawTier > sectorTierCap) rawTier = sectorTierCap;
        ranked.push({ key: key, val: val, rawTier: rawTier });
    }
    ranked.sort(function(a, b) { return b.val - a.val; });

    var newActive = [];
    var usedBudget = 0;
    var thermalHigh = false;
    var cryoHigh = false;

    for (var r = 0; r < ranked.length; r++) {
        var ent = ranked[r];
        var prevTier = st.tiers[ent.key] | 0;
        var nextTier = (r < maxSlots) ? ent.rawTier : 0;

        // Hysteresis floor so active traits don't flicker on borderline values
        if (r < maxSlots && prevTier > nextTier) {
            var keepFloor = (prevTier === 3 ? 76 : (prevTier === 2 ? 46 : 18));
            if (ent.val >= keepFloor) nextTier = prevTier;
        }

        // Antagonistic Trade-Off Enforcement: Thermal and Cryo cannot BOTH be Tier II+ simultaneously!
        if (ent.key === "cryo" && thermalHigh && nextTier > 1) nextTier = 1;
        if (ent.key === "thermal" && cryoHigh && nextTier > 1) nextTier = 1;

        // Enforce Total Tier Budget Cap
        if (nextTier > 0) {
            var remBudget = Math.max(0, totalTierBudget - usedBudget);
            if (nextTier > remBudget) nextTier = remBudget;
            usedBudget += nextTier;
        }

        if (ent.key === "thermal" && nextTier >= 2) thermalHigh = true;
        if (ent.key === "cryo" && nextTier >= 2) cryoHigh = true;

        st.tiers[ent.key] = nextTier;
        if (nextTier > 0) {
            newActive.push({ key: ent.key, tier: nextTier, val: ent.val });
        }

        if (nextTier > prevTier) {
            var lastAt = st.lastAlertTime[ent.key] || -9999;
            if (now - lastAt >= 1500) {
                st.lastAlertTime[ent.key] = now;
                var meta = AXIS_META[ent.key];
                var tierTag = (nextTier === 3) ? "APEX TIER III" : (nextTier === 2 ? "TIER II" : "TIER I");
                showEvoAlert("[" + meta.colorHex + "]Neoplasm Evolved [" + tierTag + "] " + meta.name + "![]");
                var mainH = (col.components && col.components[0] && col.components[0].hearts && col.components[0].hearts[0]) ? col.components[0].hearts[0] : null;
                if (mainH && !mainH.dead && evoRings.length < 10) {
                    evoRings.push({ x: mainH.x, y: mainH.y, radius: 14, maxRadius: 150, alpha: 0.95, axis: ent.key });
                }
            }
        }
    }

    st.activeList = newActive;
    st.dominant = newActive.length > 0 ? newActive[0].key : null;
    st.dominantTier = (st.dominant ? (st.tiers[st.dominant] | 0) : 0);

    // 5. Evaluate Emergent Colony Specialization (with hysteresis so strain identity stays coherent!)
    var prevSpec = st.specialization;
    var nextSpec = prevSpec;
    if (st.dominant && st.dominantTier >= 2 && st.effective[st.dominant] >= 54) {
        var candSpec = AXIS_TO_SPEC[st.dominant];
        if (!prevSpec) {
            nextSpec = candSpec;
        } else if (prevSpec !== candSpec) {
            var prevAxis = SPECIALIZATIONS[prevSpec].axis;
            if (st.effective[st.dominant] >= (st.effective[prevAxis] + 14)) {
                nextSpec = candSpec;
            }
        }
    } else if (prevSpec) {
        var pAx = SPECIALIZATIONS[prevSpec].axis;
        if ((st.tiers[pAx] | 0) < 1 || st.effective[pAx] < 34) {
            nextSpec = null;
        }
    }
    st.specialization = nextSpec;

    if (nextSpec && nextSpec !== prevSpec && (now - st.lastSpecAlert) >= 2400) {
        st.lastSpecAlert = now;
        var spMeta = SPECIALIZATIONS[nextSpec];
        showEvoAlert("[" + spMeta.colorHex + "]Hive Specialized: " + spMeta.name + " Strain![]");
    }

    // 6. Synthesize Colony-Wide Tactical Directive
    if (nextSpec && SPECIALIZATIONS[nextSpec]) {
        st.directive = SPECIALIZATIONS[nextSpec].directive;
    } else if (st.dominant && st.dominantTier >= 1) {
        var dSpec = AXIS_TO_SPEC[st.dominant];
        st.directive = (dSpec && SPECIALIZATIONS[dSpec]) ? SPECIALIZATIONS[dSpec].directive : "PROBE";
    } else {
        st.directive = "PROBE";
    }

    // 7. Pre-format Heart Genome + Specialization Tag string (zero 60 FPS string churn!)
    if (newActive.length > 0) {
        var tagParts = [];
        if (nextSpec && SPECIALIZATIONS[nextSpec]) {
            var spInfo = SPECIALIZATIONS[nextSpec];
            tagParts.push("[" + spInfo.colorHex + "][" + spInfo.name + "][]");
        }
        for (var ai = 0; ai < newActive.length && ai < 3; ai++) {
            var act = newActive[ai];
            var metaA = AXIS_META[act.key];
            var romanA = (act.tier === 3) ? "III" : (act.tier === 2 ? "II" : "I");
            tagParts.push("[" + metaA.colorHex + "]" + metaA.shortName + " " + romanA + " " + Math.round(act.val) + "%[]");
        }
        st.tagText = tagParts.join("  ");
    } else {
        st.tagText = "";
    }
    pushHudBridge(col.team, st);
}

// ==============================================================================
// 4. PHYSICAL BIOLOGICAL MUTATION APPLICATION (BATCHED FOR LARGE BATTLES!)
// ==============================================================================
function applyPhysicalMutations(snap) {
    ensureEvoRefs();
    var units = snap.bioUnits || [];
    var uCount = units.length;

    if (uCount > 0) {
        var batch = Math.min(uCount, MAX_MUTATE_PER_TICK);
        for (var step = 0; step < batch; step++) {
            var idx = (mutateCursor + step) % uCount;
            var u = units[idx];
            if (!u || u.dead || !u.type || !u.team) continue;

            var st = teamEvo[String(u.team.id)];
            if (!st || st.activeList.length === 0) continue;

            var flying = !!(u.type.flying);
            var maxHp = Math.max(100, u.maxHealth || 200);
            var shEff = getShieldCapMult(u.team);

            // 1. FORTRESS ADAPTATION -> Hardened Bio-Carapace & bounded reactive shields on ground broods!
            var fortT = st.tiers.fortress | 0;
            if (fortT >= 1 && !flying) {
                if (fortT >= 2 && evoStatuses.carapace && u.apply) {
                    try { u.apply(evoStatuses.carapace, 240); } catch (e1) {}
                }
                var dmgBonus = 1.0 + Math.min(0.18, ((st.dmgProfile.explosive + st.dmgProfile.kinetic) / 200.0) * 0.18);
                var rawCap = (fortT >= 3) ? Math.min(380, maxHp * 0.14) : (fortT === 2 ? Math.min(230, maxHp * 0.10) : Math.min(110, maxHp * 0.055));
                var shieldCap = rawCap * shEff * dmgBonus;
                if (typeof u.shield === "number" && u.shield < shieldCap) {
                    u.shield = Math.min(shieldCap, u.shield + shieldCap * 0.14);
                }
            }

            // 2. THERMAL ADAPTATION -> Ablative Heat-Scale, rapid fire purge & fire-extinguishing secretion!
            var thermT = st.tiers.thermal | 0;
            if (thermT >= 2 && evoStatuses.thermo && u.apply) {
                try { u.apply(evoStatuses.thermo, 240); } catch (e2) {}
            }
            if (thermT >= 2 && u.unapply) {
                try {
                    if (evoStatuses.burning && u.hasEffect(evoStatuses.burning)) {
                        if (thermT >= 3 || Math.random() < 0.50) u.unapply(evoStatuses.burning);
                    }
                    if (evoStatuses.melting && u.hasEffect(evoStatuses.melting)) {
                        if (thermT >= 3 || Math.random() < 0.45) u.unapply(evoStatuses.melting);
                    }
                    // Trade-off: Thermal Tier 3 trims sterile duration instead of full immunity (fair counterplay)
                    if (thermT >= 3 && colonyMod.refs.sterileStatus && u.hasEffect(colonyMod.refs.sterileStatus) && Math.random() < 0.45) {
                        u.unapply(colonyMod.refs.sterileStatus);
                    }
                } catch (ePurgeT) {}
            }
            if (thermT >= 3 && typeof Fires !== "undefined" && Fires.has) {
                try {
                    var ut = u.tileOn();
                    if (ut && Fires.has(ut.x, ut.y)) {
                        if (typeof Fires.remove === "function") Fires.remove(ut);
                        if (evoStatuses.neoplasmLiq && typeof Puddles !== "undefined" && Puddles.deposit) {
                            Puddles.deposit(ut, evoStatuses.neoplasmLiq, 16);
                        }
                    }
                } catch (eExt) {}
            }

            // 3. CRYO ADAPTATION -> Antifreeze Hemolymph & rapid metabolic thaw!
            var cryoT = st.tiers.cryo | 0;
            if (cryoT >= 2 && evoStatuses.antifreeze && u.apply) {
                try { u.apply(evoStatuses.antifreeze, 240); } catch (e3) {}
            }
            if (cryoT >= 2 && evoStatuses.freezing && u.hasEffect && u.unapply) {
                try {
                    if (u.hasEffect(evoStatuses.freezing)) {
                        if (cryoT >= 3 || Math.random() < 0.55) u.unapply(evoStatuses.freezing);
                    }
                } catch (eThaw) {}
            }

            // 4. ANTI-AIR ADAPTATION -> Evasive Aero-Chitin & bounded aerial shields on flyers!
            var aaT = st.tiers.antiAir | 0;
            if (aaT >= 1 && flying) {
                if (aaT >= 2 && evoStatuses.chitinWing && u.apply) {
                    try { u.apply(evoStatuses.chitinWing, 240); } catch (e4) {}
                }
                var energyBoost = 1.0 + Math.min(0.15, (st.dmgProfile.energy / 100.0) * 0.15);
                var rawAirCap = (aaT >= 3) ? Math.min(310, maxHp * 0.14) : (aaT === 2 ? Math.min(185, maxHp * 0.09) : Math.min(85, maxHp * 0.045));
                var airShieldCap = rawAirCap * shEff * energyBoost;
                if (typeof u.shield === "number" && u.shield < airShieldCap) {
                    u.shield = Math.min(airShieldCap, u.shield + airShieldCap * 0.15);
                }
            }

            // 5. SWARM ADAPTATION -> Hyper-Mitosis Predator frenzy!
            var swT = st.tiers.swarm | 0;
            if (swT >= 2 && evoStatuses.predator && u.apply) {
                try { u.apply(evoStatuses.predator, 240); } catch (e5) {}
            }
        }
        mutateCursor = (mutateCursor + batch) % uCount;
    }

    // Organ-level mutations (Bastion/Carapace regen under Fortress, Bulkhead corrosion under Containment Tier 3!)
    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var col = snap.teamList[ti];
        if (!col || col.hearts <= 0) continue;
        var stC = teamEvo[String(col.team.id)];
        if (!stC) continue;
        var main = col.components[0];
        if (!main) continue;

        var fT = stC.tiers.fortress | 0;
        if (fT >= 2) {
            // Trade-off: Saboteur overclock slightly lowers passive wall regen
            var sabTrade = (stC.specialization === "saboteur") ? 0.80 : 1.0;
            var regenMult = ((fT >= 3) ? 0.025 : 0.015) * sabTrade;
            var walls = main.chitinBastions || [];
            for (var w = 0; w < walls.length; w++) {
                var wb = walls[w];
                if (wb && !wb.dead && wb.health < wb.maxHealth) wb.heal(Math.min(125, wb.maxHealth * regenMult));
            }
            var cars = main.carapaces || [];
            for (var c = 0; c < cars.length; c++) {
                var cb = cars[c];
                if (cb && !cb.dead && cb.health < cb.maxHealth) cb.heal(Math.min(68, cb.maxHealth * regenMult));
            }
        }

        var contT = stC.tiers.containment | 0;
        if (contT >= 3 && snap.bulkheads && snap.bulkheads.length > 0) {
            var acidDmg = (stC.specialization === "saboteur") ? 44 : 34;
            for (var bk = 0; bk < snap.bulkheads.length; bk++) {
                var bh = snap.bulkheads[bk];
                if (!bh || bh.dead || bh.team === col.team || !bh.tile) continue;
                var bx = bh.tile.x;
                var by = bh.tile.y;
                var sz = (bh.block && bh.block.size) ? bh.block.size : 2;
                var off = -Math.floor((sz - 1) / 2);
                var minC = off - 1;
                var maxC = off + sz;
                var touched = false;
                for (var ddx = minC; ddx <= maxC && !touched; ddx++) {
                    for (var ddy = minC; ddy <= maxC; ddy++) {
                        if (ddx >= off && ddx < off + sz && ddy >= off && ddy < off + sz) continue;
                        if ((ddx === minC || ddx === maxC) && (ddy === minC || ddy === maxC)) continue;
                        var nt = Vars.world.tile(bx + ddx, by + ddy);
                        if (nt && nt.build && !nt.build.dead && nt.build.team === col.team && colonyMod.isNeoplasmOrgan(nt.build.block)) {
                            touched = true;
                            break;
                        }
                    }
                }
                if (touched) bh.damage(acidDmg);
            }
        }
    }
}

// ==============================================================================
// 5. BALANCED QUERY HELPERS (DIMINISHING RETURNS, TRADE-OFFS & AI INTEGRATION!)
// ==============================================================================
function diminishingCurve(effVal, maxCap, halfPoint) {
    if (effVal <= 1.0) return 0.0;
    return Math.min(maxCap, maxCap * (effVal / (effVal + halfPoint)));
}

function getThermalResist(team) {
    if (!config.evolutionEnabled() || !team) return 0.0;
    var st = teamEvo[String(team.id)];
    if (!st) return 0.0;
    var t = st.tiers.thermal | 0;
    if (t <= 0) return 0.0;
    var base = diminishingCurve(st.effective.thermal, MAX_ELEM_RESIST, 44.0);
    if (st.specialization === "pyrophile") base = Math.min(MAX_ELEM_RESIST, base * 1.08);
    // Trade-off: Cryo adaptation undermines thermal resistance!
    var cryoT = st.tiers.cryo | 0;
    if (cryoT > 0) base = Math.max(0.0, base - cryoT * 0.10);
    return Math.min(MAX_ELEM_RESIST, base);
}

function getCryoResist(team) {
    if (!config.evolutionEnabled() || !team) return 0.0;
    var st = teamEvo[String(team.id)];
    if (!st) return 0.0;
    var t = st.tiers.cryo | 0;
    if (t <= 0) return 0.0;
    var base = diminishingCurve(st.effective.cryo, MAX_ELEM_RESIST, 44.0);
    if (st.specialization === "cryovore") base = Math.min(MAX_ELEM_RESIST, base * 1.08);
    // Trade-off: Thermal adaptation undermines cryo resistance!
    var thermT = st.tiers.thermal | 0;
    if (thermT > 0) base = Math.max(0.0, base - thermT * 0.10);
    return Math.min(MAX_ELEM_RESIST, base);
}

function getContainmentResist(team) {
    if (!config.evolutionEnabled() || !team) return 0.0;
    var st = teamEvo[String(team.id)];
    if (!st) return 0.0;
    var t = st.tiers.containment | 0;
    if (t <= 0) return 0.0;
    var base = diminishingCurve(st.effective.containment, MAX_CONT_RESIST, 50.0);
    if (st.specialization === "saboteur") base = Math.min(MAX_CONT_RESIST, base * 1.10);
    return Math.min(MAX_CONT_RESIST, base);
}

// Explicit Trade-Off Vulnerabilities (1.0 = neutral, >1.0 = takes EXTRA damage from counter-element!)
function getThermalVulnerability(team) {
    if (!config.evolutionEnabled() || !team) return 1.0;
    var st = teamEvo[String(team.id)];
    if (!st) return 1.0;
    var mult = 1.0;
    var cryoT = st.tiers.cryo | 0;
    var swT = st.tiers.swarm | 0;
    if (cryoT >= 3) mult += 0.34;
    else if (cryoT === 2) mult += 0.22;
    else if (cryoT === 1) mult += 0.10;
    if (swT >= 3) mult += 0.16;
    else if (swT === 2) mult += 0.08;
    return Math.min(1.45, mult);
}

function getCryoVulnerability(team) {
    if (!config.evolutionEnabled() || !team) return 1.0;
    var st = teamEvo[String(team.id)];
    if (!st) return 1.0;
    var mult = 1.0;
    var thermT = st.tiers.thermal | 0;
    var fortT = st.tiers.fortress | 0;
    if (thermT >= 3) mult += 0.34;
    else if (thermT === 2) mult += 0.22;
    else if (thermT === 1) mult += 0.10;
    if (fortT >= 3) mult += 0.16;
    else if (fortT === 2) mult += 0.08;
    return Math.min(1.45, mult);
}

function getContainmentVulnerability(team) {
    if (!config.evolutionEnabled() || !team) return 1.0;
    var st = teamEvo[String(team.id)];
    if (!st) return 1.0;
    var fortT = st.tiers.fortress | 0;
    var mult = 1.0;
    if (fortT >= 3) mult += 0.18;
    else if (fortT === 2) mult += 0.10;
    if (st.specialization === "juggernaut") mult += 0.06;
    return Math.min(1.30, mult);
}

function getShieldCapMult(team) {
    if (!config.evolutionEnabled() || !team) return 1.0;
    var st = teamEvo[String(team.id)];
    if (!st) return 1.0;
    var mult = 1.0;
    // Trade-off: Swarm hyper-mitosis & Saboteur overclock trade individual unit shield thickness!
    if ((st.tiers.swarm | 0) >= 2) mult *= 0.78;
    if (st.specialization === "predator") mult *= 0.90;
    if (st.specialization === "saboteur") mult *= 0.88;
    if (st.specialization === "juggernaut") mult *= 1.12;
    return Math.max(0.65, Math.min(1.18, mult));
}

function getGrowthSpeedMult(team) {
    if (!config.evolutionEnabled() || !team) return 1.0;
    var st = teamEvo[String(team.id)];
    if (!st) return 1.0;
    var swT = st.tiers.swarm | 0;
    var coT = st.tiers.containment | 0;
    var foT = st.tiers.fortress | 0;
    var mult = 1.0;
    if (swT >= 3) mult *= 1.26;
    else if (swT === 2) mult *= 1.16;
    else if (swT === 1) mult *= 1.08;
    if (coT >= 2) mult *= 1.08;
    // Trade-off: Heavy Siege Carapace slows biological reproduction cadence!
    if (foT >= 3) mult *= 0.88;
    else if (foT === 2) mult *= 0.94;
    return Math.max(0.82, Math.min(1.32, mult));
}

function getDropPodCooldownMult(team) {
    if (!config.evolutionEnabled() || !team) return 1.0;
    var st = teamEvo[String(team.id)];
    if (!st) return 1.0;
    var coT = st.tiers.containment | 0;
    var foT = st.tiers.fortress | 0;
    var aaT = st.tiers.antiAir | 0;
    var mult = 1.0;
    if (coT >= 3) mult *= 0.66;
    else if (coT === 2) mult *= 0.78;
    else if (coT === 1) mult *= 0.88;
    if (foT >= 3 || aaT >= 3) mult *= 0.88;
    if (st.specialization === "saboteur") mult *= 0.92;
    return Math.max(0.58, mult);
}

function getAssimilateMult(team) {
    if (!config.evolutionEnabled() || !team) return 1.0;
    var st = teamEvo[String(team.id)];
    if (!st) return 1.0;
    var mult = 1.0;
    if ((st.tiers.fortress | 0) >= 2) mult += 0.14;
    if ((st.tiers.containment | 0) >= 2) mult += 0.14;
    if (st.specialization === "saboteur") mult += 0.10;
    return Math.min(1.35, mult);
}

// Adaptive Offense: Dynamic Army Composition Bias (pivots AWAY from failing units, TOWARD counters!)
function getUnitCompositionBias(team, unitKey) {
    if (!config.evolutionEnabled() || !team || !unitKey) return 1.0;
    var st = teamEvo[String(team.id)];
    if (!st) return 1.0;

    var fortT = st.tiers.fortress | 0;
    var thermT = st.tiers.thermal | 0;
    var cryoT = st.tiers.cryo | 0;
    var aaT = st.tiers.antiAir | 0;
    var swT = st.tiers.swarm | 0;
    var contT = st.tiers.containment | 0;
    var spec = st.specialization;
    var bias = 1.0;

    if (unitKey === "ram" || unitKey === "colossus") {
        // Armored ground wall-breakers surge against Fortress & Anti-Air; trade-off down under Swarm/Skyraider
        if (fortT >= 2) bias += 0.28;
        if (aaT >= 2) bias += 0.22;
        if (spec === "juggernaut") bias += 0.18;
        if (spec === "predator" || spec === "skyraider") bias -= 0.18;
    } else if (unitKey === "viper") {
        // Long-range standoff siege counters Fortress, Cryo, Thermal & Containment
        if (fortT >= 2 || cryoT >= 2 || contT >= 2) bias += 0.24;
        if (thermT >= 2) bias += 0.14;
        if (aaT >= 2) bias += 0.16;
    } else if (unitKey === "infector") {
        // Parasitic saboteurs counter dense Turret Fortresses & Containment grids
        if (contT >= 2) bias += 0.30;
        if (fortT >= 2) bias += 0.20;
        if (spec === "saboteur") bias += 0.18;
        if (aaT >= 3 && spec !== "saboteur") bias -= 0.22;
    } else if (unitKey === "matriarch") {
        // Heavy flyers counter ground Thermal & Swarm, but pivot DOWN under heavy Anti-Air!
        if (thermT >= 2) bias += 0.28;
        if (swT >= 2) bias += 0.14;
        if (aaT >= 2 && spec !== "skyraider") bias -= 0.32;
    } else if (unitKey === "wasp") {
        // Fast interceptors counter Thermal & Swarm, pivot down vs heavy AA unless Skyraider flankers
        if (swT >= 2 || thermT >= 2) bias += 0.25;
        if (aaT >= 2) bias -= (spec === "skyraider" ? 0.10 : 0.35);
    } else if (unitKey === "weaver") {
        if (fortT >= 2 || swT >= 2) bias += 0.25;
        if (spec === "juggernaut" || spec === "predator") bias += 0.16;
    } else if (unitKey === "lurker") {
        if (contT >= 2 || fortT >= 2 || aaT >= 2) bias += 0.28;
        if (spec === "saboteur" || spec === "juggernaut") bias += 0.18;
    } else if (unitKey === "rift") {
        if (fortT >= 2 || contT >= 2) bias += 0.25;
        if (spec === "juggernaut" || spec === "saboteur") bias += 0.15;
    } else if (unitKey === "mite") {
        // Swarmers surge under Predator/Swarm, trim slightly under heavy Siege Carapace
        if (swT >= 2) bias += 0.32;
        if (spec === "predator") bias += 0.16;
        if (spec === "juggernaut") bias -= 0.16;
    }
    return Math.max(0.60, Math.min(1.45, bias));
}

// Adaptive Colony Defense & Building Weights for na-planner.js
function getBuildWeights(team) {
    var out = {
        fortifyPriority: 1.0,
        flakPriority: 1.0,
        artilleryPriority: 1.0,
        swarmDenialPriority: 1.0,
        dropLauncherPriority: 1.0
    };
    if (!config.evolutionEnabled() || !team) return out;
    var st = teamEvo[String(team.id)];
    if (!st) return out;

    if ((st.tiers.fortress | 0) >= 2 || st.specialization === "juggernaut") {
        out.fortifyPriority = 1.45;
        out.artilleryPriority = 1.30;
    }
    if ((st.tiers.antiAir | 0) >= 2 || st.specialization === "skyraider") {
        out.flakPriority = 1.55;
        out.fortifyPriority = 0.85; // Trade-off: lighter ground walls to invest in AA
    }
    if ((st.tiers.swarm | 0) >= 2 || st.specialization === "predator") {
        out.swarmDenialPriority = 1.50;
    }
    if ((st.tiers.containment | 0) >= 2 || st.specialization === "saboteur") {
        out.artilleryPriority = 1.45;
        out.dropLauncherPriority = 1.55;
    }
    if ((st.tiers.cryo | 0) >= 2 || (st.tiers.thermal | 0) >= 2) {
        out.artilleryPriority = Math.max(out.artilleryPriority, 1.30);
    }
    return out;
}

// ==============================================================================
// 6. LIFECYCLE & VISUAL MUTATION AURAS
// ==============================================================================
function initEvolution() {
    ensureEvoRefs();
    hookEvolutionEvents();
}

function updateEvolution() {
    if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;

    var dt = Time.delta / 60.0;
    for (var ri = evoRings.length - 1; ri >= 0; ri--) {
        var r = evoRings[ri];
        r.radius += dt * 165;
        r.alpha = Math.max(0, 1.0 - (r.radius / r.maxRadius));
        if (r.radius >= r.maxRadius) evoRings.splice(ri, 1);
    }

    if (Vars.net && Vars.net.client()) return;

    var snap = colonyMod.getSnapshot();
    if (!snap || snap.teamList.length === 0) return;

    silenceAccum += dt;
    if (silenceAccum >= 1.5) {
        silenceAccum = 0;
        silenceLegacyJavaAdaptation(snap);
    }

    if (!config.evolutionEnabled()) return;

    senseAccum += dt;
    mutateAccum += dt;

    if (senseAccum >= 1.25) {
        var sDt = senseAccum;
        senseAccum = 0;
        senseLivePressures(snap, sDt);
    }

    if (mutateAccum >= 2.0) {
        mutateAccum = 0;
        applyPhysicalMutations(snap);
    }
}

function pickAxisColor(axis) {
    if (axis === "thermal") return Pal.lightFlame || Pal.accent;
    if (axis === "cryo") return Pal.lancerLaser;
    if (axis === "swarm") return Pal.heal;
    if (axis === "antiAir") return Pal.neoplasm1;
    return Pal.neoplasm2;
}

function drawWorldEvoText(text, wx, wy) {
    try {
        if (typeof Fonts === "undefined" || !Fonts.outline) return;
        var font = Fonts.outline;
        var prevScl = font.getData().scaleX;
        var prevMarkup = font.getData().markupEnabled;
        font.getData().markupEnabled = true;
        font.getData().setScale(0.24);
        font.draw(text, wx, wy, Align.center);
        font.getData().setScale(prevScl);
        font.getData().markupEnabled = prevMarkup;
    } catch (eTxt) {}
}

function drawEvolutionEffects() {
    if (!Vars.state.isPlaying() || !config.evolutionEnabled()) return;
    var snap = colonyMod.getSnapshot();
    if (!snap) return;

    try {
        var cam = Core.camera;
        if (!cam) return;
        var camX = cam.position.x;
        var camY = cam.position.y;
        var halfW = cam.width * 0.5 + 48;
        var halfH = cam.height * 0.5 + 48;

        // 1. Expanding Evolution Upgrade Pulse Rings (camera-culled)
        if (evoRings.length > 0) {
            Draw.z(Layer.effect + 0.5);
            for (var ri = 0; ri < evoRings.length; ri++) {
                var rg = evoRings[ri];
                if (Math.abs(rg.x - camX) > halfW + rg.radius || Math.abs(rg.y - camY) > halfH + rg.radius) continue;
                Draw.color(pickAxisColor(rg.axis));
                Draw.alpha(rg.alpha * 0.85);
                Lines.stroke(2.6 * rg.alpha + 0.8);
                Lines.circle(rg.x, rg.y, rg.radius);
            }
        }

        // 2. Subtle Mutated Genetic Auras on Tier II / Tier III Bio-Units
        var anyHighTier = false;
        for (var ek in teamEvo) {
            if (Object.prototype.hasOwnProperty.call(teamEvo, ek) && teamEvo[ek] && (teamEvo[ek].dominantTier | 0) >= 2) {
                anyHighTier = true;
                break;
            }
        }
        var units = snap.bioUnits || [];
        if (anyHighTier && units.length > 0) {
            Draw.z(Layer.flyingUnitLow - 0.1);
            var pulse = Math.sin(Time.time * 0.14) * 1.6;

            for (var i = 0; i < units.length; i++) {
                var u = units[i];
                if (!u || u.dead || !u.team || !u.type) continue;
                if (Math.abs(u.x - camX) > halfW || Math.abs(u.y - camY) > halfH) continue;

                var st = teamEvo[String(u.team.id)];
                if (!st || (st.dominantTier | 0) < 2) continue;

                var dom = st.dominant;
                var tier = st.dominantTier | 0;
                var r = Math.max(8, (u.hitSize || 12) * 0.72) + pulse;
                Draw.color(pickAxisColor(dom));
                Draw.alpha(tier >= 3 ? 0.52 : 0.32);
                Lines.stroke(tier >= 3 ? 1.6 : 1.0);
                Lines.poly(u.x, u.y, tier >= 3 ? 6 : 4, r, Time.time * (tier >= 3 ? 1.2 : 0.6));
            }
        }

        // 3. Live Colony Evolution Genome & Specialization Tag above primary Cardius Heart
        var showTags = config.heatmapEnabled() || (cam.width < 560);
        if (showTags && snap.teamList && snap.teamList.length > 0) {
            Draw.z(Layer.overlayUI);
            for (var ti = 0; ti < snap.teamList.length; ti++) {
                var col = snap.teamList[ti];
                if (!col || !col.components || !col.components[0] || !col.components[0].hearts || col.components[0].hearts.length === 0) continue;
                var st2 = teamEvo[String(col.team.id)];
                if (!st2 || !st2.tagText) continue;

                var heart = col.components[0].hearts[0];
                if (!heart || heart.dead) continue;
                if (Math.abs(heart.x - camX) > halfW || Math.abs(heart.y - camY) > halfH) continue;

                drawWorldEvoText(st2.tagText, heart.x, heart.y + 26);
            }
        }

        // 4. When Tactical Heatmap is ON, visualize shared Colony Threat Hotspots
        if (config.heatmapEnabled()) {
            Draw.z(Layer.effect + 0.4);
            for (var hk in teamEvo) {
                if (!Object.prototype.hasOwnProperty.call(teamEvo, hk)) continue;
                var hst = teamEvo[hk];
                if (!hst || !hst.hotspots || hst.hotspots.length === 0) continue;
                for (var hi = 0; hi < hst.hotspots.length; hi++) {
                    var hs = hst.hotspots[hi];
                    if (Math.abs(hs.x - camX) > halfW || Math.abs(hs.y - camY) > halfH) continue;
                    Draw.color(pickAxisColor(hs.axis));
                    Draw.alpha(0.45);
                    Lines.stroke(1.4);
                    Lines.poly(hs.x, hs.y, 4, 14 + Math.min(18, hs.weight), Time.time * 0.9);
                }
            }
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (e) {}
}

function exportPersistState() {
    var teamsOut = {};
    var any = false;
    for (var tid in teamEvo) {
        if (!Object.prototype.hasOwnProperty.call(teamEvo, tid)) continue;
        var st = teamEvo[tid];
        if (!st) continue;
        var hasData = !!(st.specialization);
        var pOut = {};
        var mOut = {};
        var tOut = {};
        for (var i = 0; i < AXES.length; i++) {
            var ax = AXES[i];
            var pv = Math.round((st.pressures[ax] || 0) * 10) / 10;
            var mv = Math.round((st.memory[ax] || 0) * 10) / 10;
            var tv = st.tiers[ax] | 0;
            if (pv > 0.1 || mv > 0.1 || tv > 0) hasData = true;
            pOut[ax] = pv;
            mOut[ax] = mv;
            tOut[ax] = tv;
        }
        if (st.dmgProfile && (st.dmgProfile.kinetic > 0.5 || st.dmgProfile.explosive > 0.5 || st.dmgProfile.energy > 0.5)) {
            hasData = true;
        }
        if (!hasData && (!st.hotspots || st.hotspots.length === 0)) continue;

        any = true;
        var hsOut = [];
        var hsList = st.hotspots || [];
        for (var h = 0; h < hsList.length && h < MAX_HOTSPOTS; h++) {
            var hs = hsList[h];
            if (!hs) continue;
            hsOut.push({
                x: Math.round(hs.x),
                y: Math.round(hs.y),
                a: hs.axis || "fortress",
                w: Math.round((hs.weight || 1) * 10) / 10
            });
        }
        teamsOut[tid] = {
            p: pOut,
            m: mOut,
            ti: tOut,
            dp: {
                k: Math.round((st.dmgProfile ? st.dmgProfile.kinetic : 0) * 10) / 10,
                e: Math.round((st.dmgProfile ? st.dmgProfile.explosive : 0) * 10) / 10,
                n: Math.round((st.dmgProfile ? st.dmgProfile.energy : 0) * 10) / 10
            },
            sp: st.specialization || null,
            d: st.directive || "PROBE",
            hs: hsOut
        };
    }
    return any ? { t: teamsOut } : null;
}

function importPersistState(data) {
    if (!data || !data.t) return;
    var now = (typeof Time !== "undefined") ? Time.time : 0;
    for (var tid in data.t) {
        if (!Object.prototype.hasOwnProperty.call(data.t, tid)) continue;
        var numId = parseInt(tid, 10);
        if (isNaN(numId)) continue;
        var team = null;
        try {
            if (typeof Team !== "undefined" && Team.get) team = Team.get(numId);
        } catch (eTm) {}
        if (!team) continue;

        var src = data.t[tid];
        if (!src) continue;
        var st = ensureTeamState(team);
        var act = [];
        for (var i = 0; i < AXES.length; i++) {
            var ax = AXES[i];
            var pv = (src.p && typeof src.p[ax] === "number") ? Math.max(0, Math.min(100, src.p[ax])) : 0;
            var mv = (src.m && typeof src.m[ax] === "number") ? Math.max(0, Math.min(85, src.m[ax])) : 0;
            var tv = (src.ti && typeof src.ti[ax] === "number") ? Math.max(0, Math.min(3, src.ti[ax] | 0)) : 0;
            st.pressures[ax] = pv;
            st.memory[ax] = mv;
            st.tiers[ax] = tv;
            st.effective[ax] = Math.min(100.0, pv * 0.80 + mv * 0.20);
            if (pv > 0.1 || mv > 0.1 || tv > 0) st.lastSeenTick[ax] = now;
            if (tv > 0) act.push({ key: ax, tier: tv, val: st.effective[ax] });
        }
        act.sort(function(a, b) {
            if (b.tier !== a.tier) return b.tier - a.tier;
            return b.val - a.val;
        });
        st.activeList = act;
        st.dominant = act.length > 0 ? act[0].key : null;
        st.dominantTier = st.dominant ? (st.tiers[st.dominant] | 0) : 0;
        st.specialization = (src.sp && SPECIALIZATIONS[src.sp]) ? src.sp : null;
        st.directive = (src.d && DIRECTIVE_LABELS[src.d]) ? src.d : "PROBE";

        if (src.dp) {
            st.dmgProfile.kinetic = Math.max(0, Number(src.dp.k) || 0);
            st.dmgProfile.explosive = Math.max(0, Number(src.dp.e) || 0);
            st.dmgProfile.energy = Math.max(0, Number(src.dp.n) || 0);
        }

        st.hotspots = [];
        if (src.hs && typeof src.hs.length === "number") {
            for (var h = 0; h < src.hs.length && h < MAX_HOTSPOTS; h++) {
                var rhs = src.hs[h];
                if (!rhs) continue;
                st.hotspots.push({
                    x: Number(rhs.x) || 0,
                    y: Number(rhs.y) || 0,
                    axis: rhs.a || "fortress",
                    weight: Math.max(0.5, Number(rhs.w) || 1),
                    time: now
                });
            }
        }

        if (act.length > 0) {
            var tagParts = [];
            if (st.specialization && SPECIALIZATIONS[st.specialization]) {
                var spInfo = SPECIALIZATIONS[st.specialization];
                tagParts.push("[" + spInfo.colorHex + "][" + spInfo.name + "][]");
            }
            for (var ai = 0; ai < act.length && ai < 3; ai++) {
                var metaA = AXIS_META[act[ai].key];
                if (!metaA) continue;
                var romanA = (act[ai].tier === 3) ? "III" : (act[ai].tier === 2 ? "II" : "I");
                tagParts.push("[" + metaA.colorHex + "]" + metaA.shortName + " " + romanA + " " + Math.round(act[ai].val) + "%[]");
            }
            st.tagText = tagParts.join("  ");
        } else {
            st.tagText = "";
        }
        pushHudBridge(team, st);
    }
}


// Active Player Counterplay: Antigen Synthesizer strips pressure & 1 tier from dominant axis!
function purgeDominantTrait(team, amount) {
    if (!config.evolutionEnabled() || !team) return null;
    var st = teamEvo[String(team.id)];
    if (!st || !st.dominant) return null;
    var ax = st.dominant;
    var drop = Math.max(18, amount || 28);
    st.pressures[ax] = Math.max(0, (st.pressures[ax] || 0) - drop);
    st.memory[ax] = Math.max(0, (st.memory[ax] || 0) - drop * 0.45);
    st.effective[ax] = Math.min(100.0, st.pressures[ax] * 0.80 + st.memory[ax] * 0.20);
    if ((st.tiers[ax] | 0) > 0) {
        st.tiers[ax] = Math.max(0, (st.tiers[ax] | 0) - 1);
    }
    if (st.specialization && SPECIALIZATIONS[st.specialization] && SPECIALIZATIONS[st.specialization].axis === ax && (st.tiers[ax] | 0) < 2) {
        st.specialization = null;
    }
    pushHudBridge(team, st);
    return ax;
}

function resetWorld() {
    teamEvo = {};
    lastHpMap = {};
    killHealStampById = {};
    evoRings = [];
    mutateCursor = 0;
    eventScanStamp = -1;
    eventScanCount = 0;
    senseAccum = 0;
    mutateAccum = 0;
    silenceAccum = 0;
}

module.exports = {
    AXES: AXES,
    AXIS_META: AXIS_META,
    SPECIALIZATIONS: SPECIALIZATIONS,
    initEvolution: initEvolution,
    updateEvolution: updateEvolution,
    drawEvolutionEffects: drawEvolutionEffects,
    recordPressure: recordPressure,
    recordDamageProfile: recordDamageProfile,
    recordThreatHotspot: recordThreatHotspot,
    getEvolutionState: getEvolutionState,
    getTraitTier: getTraitTier,
    getPressure: getPressure,
    getMemory: getMemory,
    getSpecialization: getSpecialization,
    getColonyDirective: getColonyDirective,
    getThreatHotspots: getThreatHotspots,
    getThermalResist: getThermalResist,
    getCryoResist: getCryoResist,
    getContainmentResist: getContainmentResist,
    getThermalVulnerability: getThermalVulnerability,
    getCryoVulnerability: getCryoVulnerability,
    getContainmentVulnerability: getContainmentVulnerability,
    getShieldCapMult: getShieldCapMult,
    getGrowthSpeedMult: getGrowthSpeedMult,
    getDropPodCooldownMult: getDropPodCooldownMult,
    getAssimilateMult: getAssimilateMult,
    getUnitCompositionBias: getUnitCompositionBias,
    getBuildWeights: getBuildWeights,
    purgeDominantTrait: purgeDominantTrait,
    exportPersistState: exportPersistState,
    importPersistState: importPersistState,
    resetWorld: resetWorld
};
