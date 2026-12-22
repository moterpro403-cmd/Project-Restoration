// na-ferro-vn.js — Von Neumann Recursive Self-Improvement Engine for Ferro-Swarm
// Makes the Ferro-Swarm a genuinely unique Von Neumann self-replicating machine civilization:
//   1. Unbounded Recursive Self-Improvement Loop (Gen 1 -> Gen 2 -> ... -> Gen N, Compute TFLOPS,
//      stackable Recursive Optimization Patches, golden-cyan Rewrite Waves & Mk-II..Mk-V+ Unit Marks)
//   2. Autonomous Ferro-Constructor Probes (physically fly to distant ore veins & build disconnected
//      Daughter Nexuses, Matter Forges, Blueprint Labs, Dyson Relays & perform In-Place Retrofits!)
//   3. In-Place Hardware Retrofitting (Printer -> Siege Works/Foundry, Rail -> Tesla/Ion, Building Mk Plating)
//   4. Reverse-Engineering & Synthetic Blueprint Cloning (Blueprint Lab scans enemies -> prints glowing
//      cyan-gold wireframe SYNTH clones of enemy unit designs with native Ferro AI!)
//   5. Molecular Matter Disassembly (Matter Forge + Ferro-Disassembler melt enemy walls/creep into Matter + Compute)
//   6. Modular Self-Reconfiguration (3 light frames merge mid-battle into a Strider/Reaper; fallen T4/T5
//      heavies eject modular Volt/Mite sub-frames!)
//   7. Linked Orbital Dyson Beam Receiver Lattice (2+ Dyson Relays amplify Compute & fire converging Dyson Lances)
// Strictly ES5 / Rhino / Android 14+ safe (zero hot-loop allocations).

var audioMod = require("na-audio");
var creepMod = require("na-creep");
var config = require("na-config");

var COL = { ready: false };
function ensureColors() {
    if (COL.ready) return;
    try {
        COL.cyn1 = Color.valueOf("2c8db5");
        COL.cyn2 = Color.valueOf("5ce1ff");
        COL.cyn3 = Color.valueOf("ccf8ff");
        COL.gold0 = Color.valueOf("9c7022");
        COL.gold1 = Color.valueOf("e0a838");
        COL.gold2 = Color.valueOf("ffd86c");
        COL.gold3 = Color.valueOf("fff4c4");
        COL.amb2 = Color.valueOf("ffaa3b");
        COL.mint = Color.valueOf("6dffb3");
        COL.vio1 = Color.valueOf("8e60d8");
        COL.vio2 = Color.valueOf("cea4ff");
        COL.white = Color.valueOf("ffffff");
        COL.ready = true;
    } catch (e) {}
}

var PATCH_LIST = [
    "MINIATURIZATION",
    "SUPERCONDUCTIVITY",
    "NANO_DISASSEMBLY",
    "TACTICAL_FORESIGHT",
    "SELF_REPLICATION"
];

var PATCH_SHORT = {
    MINIATURIZATION: "MINI",
    SUPERCONDUCTIVITY: "COND",
    NANO_DISASSEMBLY: "DISA",
    TACTICAL_FORESIGHT: "FORE",
    SELF_REPLICATION: "REPL"
};

var ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
function toRoman(n) {
    if (n <= 0) return "I";
    if (n < ROMAN.length) return ROMAN[n];
    return String(n);
}

// Per-team Von Neumann recursive state
var vnByTeam = {};
// Active Constructor probe missions: uid -> { kind, tx, ty, wx, wy, targetBuild, targetBlock, weldProg, weldTime, teamId }
var missionsByUid = {};
// Unit Generation Marks: uid -> { gen, isSynth, synthName, teamId }
var unitMarks = {};
// Building Generation Marks (in-place retrofitted plating): bid -> { gen, shield, maxShield }
var buildMarks = {};
// Active visual effects (60 FPS camera-culled)
var rewriteWaves = [];     // { x, y, radius, maxRadius, alpha, gen }
var weldBeams = [];        // { x1, y1, x2, y2, alpha, gold }
var telemetryArcs = [];    // { x1, y1, x2, y2, alpha }
var reconfigFlashes = [];  // { x, y, pts, alpha, isSplit }
var dysonStrikes = [];     // { tid, team, x, y, state("LOCK"|"FIRE"), timer, maxTimer, relays }
var faradayRings = [];     // { x, y, radius, maxRadius, alpha }
var faradayTowers = [];    // cached active emp-faraday-tower builds across all teams
var hiveProgById = {};     // nano-hive bid -> 0..1
var archonPrintByUid = {}; // archon uid -> 0..1
var faradayCdById = {};    // faraday tower bid -> remaining sec

// Reusable vectors & accumulators
var steerVec = null;
var vnLogicAccum = 0;
var vnDisasmAccum = 0;
var vnReconfigAccum = 0;
var vnMarkAccum = 0;
var vnRetrofitAccum = 0;
var vnChronoAccum = 0;
var vnHiveAccum = 0;
var vnFaradayAccum = 0;
var vnEventsBound = false;
var cachedFRefs = null;
var cachedTeamSwarms = null;
var cachedIsFerroUnit = null;
var cachedEnsureAI = null;
var cachedPlaceBlock = null;
var cachedCanPlaceFootprint = null;
var cachedHasOreUnder = null;
var cachedFindEnemy = null;
var cachedPriorityTarget = null;
var cachedOnContainmentPulse = null;
var totalFaradayPulses = 0;

function getVnState(team) {
    if (!team) return null;
    var tid = String(team.id);
    if (!vnByTeam[tid]) {
        vnByTeam[tid] = {
            team: team,
            gen: 1,
            compute: 0,
            computeRate: 0,
            nextComputeReq: 95,
            patches: {
                MINIATURIZATION: 0,
                SUPERCONDUCTIVITY: 0,
                NANO_DISASSEMBLY: 0,
                TACTICAL_FORESIGHT: 0,
                SELF_REPLICATION: 0
            },
            patchOrder: [],
            scans: {},           // enemyUnitName -> { prog: 0..100, typeName, unlocked: bool }
            unlockedBlueprints: [], // [typeName, ...]
            bpPrintTimer: 0,
            dysonCharge: 0,      // 0..100
            dysonCooldown: 0,
            retrofitCd: 12,
            colonizeCd: 14,
            stats: {
                rewrites: 0,
                retrofits: 0,
                daughterNexuses: 0,
                constructorBuilds: 0,
                blueprintsUnlocked: 0,
                synthClonesPrinted: 0,
                merges: 0,
                splits: 0,
                disasmTicks: 0,
                dysonBeams: 0,
                nanobotReplications: 0,
                archonPrints: 0,
                chronoTicks: 0
            }
        };
    }
    return vnByTeam[tid];
}

function getPatchRank(vn, key) {
    if (!vn || !vn.patches) return 0;
    return vn.patches[key] || 0;
}

function showVnAlert(msg) {
    if (!config.alertsEnabled()) return;
    try {
        if (!Vars.headless && Vars.ui && Vars.ui.hudfrag) {
            Vars.ui.hudfrag.showToast(msg);
        }
    } catch (e) {}
}

function getNextComputeReq(gen) {
    // Slower early Gen 1 -> Gen 2 bootstrap so early Swarm stays fragile, escalating cleanly late-game!
    return Math.round(125 + (gen - 1) * 90 + (gen - 1) * (gen - 1) * 26);
}

// =============================================================================
// 1. RECURSIVE SELF-IMPROVEMENT LOOP (Gen 1 -> Gen 2 -> Gen 3 -> ... -> Gen N)
// =============================================================================
function getRecursiveMultipliers(team) {
    var vn = getVnState(team);
    if (!vn) {
        return {
            gen: 1,
            fabMult: 1.0,
            unitCapBonus: 0,
            shieldMult: 1.0,
            disasmMult: 1.0,
            scanMult: 1.0,
            dysonMult: 1.0,
            constructorCapBonus: 0,
            computeFeedback: 1.0
        };
    }
    var g = Math.max(1, vn.gen || 1);
    var effG = Math.min(7, g); // Cap combat stat scaling at Gen 7 for fair late-game balance
    var pMini = getPatchRank(vn, "MINIATURIZATION");
    var pCond = getPatchRank(vn, "SUPERCONDUCTIVITY");
    var pDisa = getPatchRank(vn, "NANO_DISASSEMBLY");
    var pFore = getPatchRank(vn, "TACTICAL_FORESIGHT");
    var pRepl = getPatchRank(vn, "SELF_REPLICATION");
    return {
        gen: g,
        fabMult: Math.min(1.60, 1.0 + (effG - 1) * 0.06 + pMini * 0.10),
        unitCapBonus: Math.min(12, (effG - 1) * 1 + pMini * 3),
        shieldMult: Math.min(1.55, 1.0 + (effG - 1) * 0.08 + pCond * 0.12),
        disasmMult: Math.min(1.75, 1.0 + (effG - 1) * 0.08 + pDisa * 0.18),
        scanMult: Math.min(1.80, 1.0 + (effG - 1) * 0.10 + pFore * 0.16),
        dysonMult: Math.min(1.65, 1.0 + (effG - 1) * 0.08 + pFore * 0.14),
        constructorCapBonus: Math.min(2, pRepl),
        computeFeedback: 1.0 + Math.min(1.35, (effG - 1) * 0.18)
    };
}

function chooseNextPatch(vn, sw) {
    // Intelligent patch selection based on current Swarm situation
    var scores = [];
    for (var i = 0; i < PATCH_LIST.length; i++) {
        var key = PATCH_LIST[i];
        var rk = getPatchRank(vn, key);
        var sc = 10 - rk * 4.5 + Math.random() * 2.2;
        if (key === "SELF_REPLICATION" && sw && sw.nexuses.length < 3) sc += 3.5;
        if (key === "MINIATURIZATION" && sw && sw.printers.length + sw.foundries.length >= 2) sc += 2.5;
        if (key === "NANO_DISASSEMBLY" && sw && sw.matterForges && sw.matterForges.length > 0) sc += 3.0;
        if (key === "TACTICAL_FORESIGHT" && sw && ((sw.blueprintLabs && sw.blueprintLabs.length > 0) || (sw.dysonRelays && sw.dysonRelays.length > 0))) sc += 3.2;
        if (key === "SUPERCONDUCTIVITY" && sw && sw.shieldProjectors && sw.shieldProjectors.length > 0) sc += 2.6;
        scores.push({ key: key, sc: sc });
    }
    scores.sort(function(a, b) { return b.sc - a.sc; });
    return scores[0].key;
}

function triggerRecursiveRewrite(vn, sw, forcedPatch) {
    vn.gen++;
    vn.compute = Math.max(0, vn.compute - vn.nextComputeReq);
    vn.nextComputeReq = getNextComputeReq(vn.gen);
    vn.stats.rewrites++;

    var chosen = forcedPatch || chooseNextPatch(vn, sw);
    if (!vn.patches[chosen]) vn.patches[chosen] = 0;
    vn.patches[chosen]++;
    vn.patchOrder.push(chosen);
    if (vn.patchOrder.length > 8) vn.patchOrder.shift();

    // Sweeping golden-cyan Rewrite Wave from every Nexus!
    if (sw && sw.nexuses) {
        for (var i = 0; i < sw.nexuses.length; i++) {
            var nb = sw.nexuses[i];
            if (!nb || nb.dead) continue;
            if (rewriteWaves.length < 12) {
                rewriteWaves.push({ x: nb.x, y: nb.y, radius: 14, maxRadius: 240, alpha: 1.0, gen: vn.gen });
            }
            // Upgrade Nexus plating mark immediately
            stampBuildingMark(nb, vn.gen);
        }
        if (sw.nexuses.length > 0 && sw.nexuses[0]) {
            audioMod.playStageUp(Math.min(4, vn.gen));
        }
    }

    // Over-the-Air Firmware Upgrade for all live friendly Ferro & SYNTH units!
    var mult = getRecursiveMultipliers(vn.team);
    if (Groups && Groups.unit) {
        var t = vn.team;
        Groups.unit.each(cons(function(u) {
            if (!u || u.dead || u.team !== t) return;
            var uid = String(u.id);
            var isFer = cachedIsFerroUnit ? cachedIsFerroUnit(u.type) : false;
            var isSyn = !!(unitMarks[uid] && unitMarks[uid].isSynth);
            if (!isFer && !isSyn) return;
            stampUnitMark(u, vn.gen, isSyn, isSyn ? unitMarks[uid].synthName : null);
            if (typeof u.shield === "number") {
                var bonusSh = Math.min((u.maxHealth || 300) * 0.28, 65 * Math.min(5, vn.gen) * mult.shieldMult);
                u.shield = Math.max(u.shield, bonusSh);
            }
            if (cachedFRefs && cachedFRefs.overclock && u.apply) {
                u.apply(cachedFRefs.overclock, 180);
            }
        }));
    }

    showVnAlert("[#ffd86c]RECURSIVE REWRITE COMPLETE: FERRO GEN " + vn.gen + " [Mk-" + toRoman(vn.gen) + "][] — Compiled [#5ce1ff]" +
        chosen.replace("_", " ") + " " + toRoman(vn.patches[chosen]) + "[]!");
}

function addCompute(team, amount) {
    if (!team || amount <= 0) return;
    var vn = getVnState(team);
    if (!vn) return;
    vn.compute += amount;
}

function stampUnitMark(u, gen, isSynth, synthName) {
    if (!u || u.dead) return;
    var uid = String(u.id);
    var prev = unitMarks[uid];
    unitMarks[uid] = {
        gen: Math.max(gen || 1, prev ? prev.gen : 1),
        isSynth: !!(isSynth || (prev && prev.isSynth)),
        synthName: synthName || (prev ? prev.synthName : null),
        teamId: u.team ? String(u.team.id) : ""
    };
}

function stampBuildingMark(b, gen) {
    if (!b || b.dead) return;
    var bid = String(b.id);
    var g = Math.max(2, gen || 2);
    var maxSh = Math.min(850, 100 * (g - 1) * (b.block && b.block.size ? b.block.size * 0.5 : 1));
    buildMarks[bid] = {
        gen: g,
        shield: maxSh,
        maxShield: maxSh,
        x: b.x,
        y: b.y,
        size: (b.block && b.block.size) ? b.block.size : 2,
        teamId: b.team ? String(b.team.id) : ""
    };
}

function updateComputeAndGenerations(dtSec, teamSwarms) {
    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (!sw || !sw.nexuses || sw.nexuses.length === 0) continue;
        var vn = getVnState(sw.team);
        var mult = getRecursiveMultipliers(sw.team);

        var procCnt = sw.processors ? sw.processors.length : 0;
        var bpCnt = sw.blueprintLabs ? sw.blueprintLabs.length : 0;
        var mfCnt = sw.matterForges ? sw.matterForges.length : 0;
        var dysCnt = sw.dysonRelays ? sw.dysonRelays.length : 0;
        var chrCnt = sw.chronosPylons ? sw.chronosPylons.length : 0;
        var archCnt = 0;
        try {
            if (cachedFRefs && cachedFRefs.archon && sw.team && sw.team.data) {
                archCnt = sw.team.data().countType(cachedFRefs.archon);
            }
        } catch (eAc) {}

        // Stage 1 bare Nexus compute is intentionally low (0.75 TF/s) until Processors/Labs/Relays are built!
        var nexusRate = (sw.stage <= 1 && procCnt === 0 && bpCnt === 0 && dysCnt === 0) ? 0.75 : 1.35;
        var rawRate = (sw.nexuses.length * nexusRate) + (procCnt * 4.5) + (bpCnt * 3.2) + (mfCnt * 1.5) + (chrCnt * 3.0) + (archCnt * 10.0);
        var dysonBoost = 1.0 + Math.min(0.85, dysCnt * 0.22);
        var totalRate = rawRate * dysonBoost * mult.computeFeedback;
        vn.computeRate = Math.round(totalRate * 10) / 10;
        vn.compute += totalRate * dtSec;

        if (vn.compute >= vn.nextComputeReq) {
            triggerRecursiveRewrite(vn, sw, null);
        }
    }
}

// =============================================================================
// 2. UNIT GENERATION MARK PERKS & BUILDING MK PLATING MAINTENANCE
// =============================================================================
function updateMarksAndPerks(teamSwarms, fRefs) {
    if (!Groups || !Groups.unit) return;
    var seenU = {};
    Groups.unit.each(cons(function(u) {
        if (!u || u.dead || !u.team) return;
        var uid = String(u.id);
        var mk = unitMarks[uid];
        var isFer = cachedIsFerroUnit ? cachedIsFerroUnit(u.type) : false;
        if (!mk && !isFer) return;

        var sw = teamSwarms[String(u.team.id)];
        if (!sw || sw.nexuses.length === 0) return;
        var vn = getVnState(u.team);
        if (!mk) {
            stampUnitMark(u, vn.gen, false, null);
            mk = unitMarks[uid];
        } else if (vn.gen > mk.gen) {
            mk.gen = vn.gen;
        }
        seenU[uid] = true;

        var g = mk.gen || 1;
        var mult = getRecursiveMultipliers(u.team);

        // Gen 2+ (Mk-II): Micro-Fabrication hull repair & capacitor maintenance
        if (g >= 2 && u.health < u.maxHealth) {
            u.heal(Math.min(28, (g >= 4 ? 22 : 12) + g * 2));
        }
        // Gen 3+ (Mk-III): Continuous Shield Capacitor regeneration + Overcharged Chain-Arc
        if (g >= 3 && typeof u.shield === "number") {
            var capSh = Math.min((u.maxHealth || 300) * 0.35, 75 * Math.min(6, g) * mult.shieldMult);
            if (u.shield < capSh) {
                u.shield = Math.min(capSh, u.shield + 14 * mult.shieldMult);
            }
            if (typeof Units !== "undefined" && typeof Units.closestEnemy === "function" && Math.random() < 0.28) {
                var foe = Units.closestEnemy(u.team, u.x, u.y, 120, boolf(function(e) { return e && !e.dead; }));
                if (foe) {
                    var arcDmg = Math.round((22 + Math.min(5, g) * 6) * mult.shieldMult);
                    try {
                        foe.damage(arcDmg);
                        if (fRefs.shocked && foe.apply) foe.apply(fRefs.shocked, 90);
                        if (weldBeams.length < 24) {
                            weldBeams.push({ x1: u.x, y1: u.y, x2: foe.x, y2: foe.y, alpha: 0.85, gold: true });
                        }
                    } catch (eArc) {}
                }
            }
        }
        // Gen 4+ (Mk-IV): Periodic Sub-Atomic Overclock burst
        if (g >= 4 && fRefs.overclock && u.apply && Math.random() < 0.35) {
            u.apply(fRefs.overclock, 95);
        }
    }));

    for (var uk in unitMarks) {
        if (!Object.prototype.hasOwnProperty.call(unitMarks, uk)) continue;
        if (!seenU[uk]) delete unitMarks[uk];
    }

    // Maintain Building Mk Plating (self-repairing upgraded structures)
    if (Groups && Groups.build) {
        var seenB = {};
        Groups.build.each(cons(function(b) {
            if (!b || b.dead) return;
            var bid = String(b.id);
            var bm = buildMarks[bid];
            if (!bm) return;
            seenB[bid] = true;
            bm.x = b.x;
            bm.y = b.y;
            if (b.health < b.maxHealth) {
                b.heal(Math.min(45, 14 * bm.gen));
            }
        }));
        for (var bk in buildMarks) {
            if (!Object.prototype.hasOwnProperty.call(buildMarks, bk)) continue;
            if (!seenB[bk]) delete buildMarks[bk];
        }
    }
}

// =============================================================================
// 3. IN-PLACE HARDWARE RETROFITTING (Upgrade Old Structures to Higher Tiers!)
// =============================================================================
function findRetrofitCandidate(sw, vn, fRefs) {
    if (!sw || !vn || vn.gen < 2) return null;
    // Gen 3+: Upgrade Modular Printers -> Heavy Assembly Foundry (when >= 2 printers or Gen 4+)
    if (vn.gen >= 3 && fRefs.foundry && sw.printers && sw.printers.length >= 2 && sw.foundries.length < 3) {
        for (var pi = 0; pi < sw.printers.length; pi++) {
            var pb = sw.printers[pi];
            if (pb && !pb.dead && pb.tile) {
                return { build: pb, toBlock: fRefs.foundry, label: "Foundry" };
            }
        }
    }
    // Gen 3+: Upgrade Rail Turret -> Ion Cannon (when >= 3 rail turrets)
    if (vn.gen >= 3 && fRefs.ionCannon && sw.turrets && sw.turrets.length >= 3 && sw.ionCannons.length < 3) {
        for (var ti = 0; ti < sw.turrets.length; ti++) {
            var tb = sw.turrets[ti];
            if (tb && !tb.dead && tb.tile) {
                return { build: tb, toBlock: fRefs.ionCannon, label: "Ion Cannon" };
            }
        }
    }
    // Gen 2+: Upgrade Rail Turret -> Tesla Pylon (if short on Teslas)
    if (vn.gen >= 2 && fRefs.teslaPylon && sw.turrets && sw.turrets.length >= 2 && sw.teslaPylons.length < sw.turrets.length) {
        var tb2 = sw.turrets[0];
        if (tb2 && !tb2.dead && tb2.tile) {
            return { build: tb2, toBlock: fRefs.teslaPylon, label: "Tesla Pylon" };
        }
    }
    // Gen 2+: Upgrade Printer -> Siege Works or Air Hangar (when >= 2 printers)
    if (vn.gen >= 2 && sw.printers && sw.printers.length >= 2) {
        var dstFac = (sw.siegeWorks.length <= sw.airHangars.length) ? fRefs.siegeWorks : fRefs.airHangar;
        if (dstFac) {
            var pb2 = sw.printers[sw.printers.length - 1];
            if (pb2 && !pb2.dead && pb2.tile) {
                return { build: pb2, toBlock: dstFac, label: dstFac === fRefs.siegeWorks ? "Siege Works" : "Air Hangar" };
            }
        }
    }
    return null;
}

function executeInPlaceRetrofit(sw, vn, build, toBlock) {
    if (!sw || !vn || !build || build.dead || !build.tile || !toBlock || !cachedPlaceBlock) return false;
    var tx = build.tile.x;
    var ty = build.tile.y;
    var team = sw.team;
    var newSize = toBlock.size || 2;
    var oldSize = (build.block && build.block.size) ? build.block.size : 2;
    // Check if footprint is clear (ignoring the old building itself!)
    if (newSize > oldSize) {
        var off = -Math.floor((newSize - 1) / 2);
        for (var dy = 0; dy < newSize; dy++) {
            for (var dx = 0; dx < newSize; dx++) {
                var t = Vars.world.tile(tx + off + dx, ty + off + dy);
                if (!t || !t.floor() || t.floor().isLiquid) return false;
                if (t.block() && t.block() !== Blocks.air && t.build !== build) return false;
            }
        }
    }
    try {
        // Replace old structure cleanly in place!
        build.tile.setAir();
        if (cachedPlaceBlock(toBlock, team, tx, ty, tx, ty)) {
            var nt = Vars.world.tile(tx, ty);
            if (nt && nt.build) stampBuildingMark(nt.build, vn.gen);
            vn.stats.retrofits++;
            if (rewriteWaves.length < 12) {
                rewriteWaves.push({ x: tx * (Vars.tilesize || 8), y: ty * (Vars.tilesize || 8), radius: 8, maxRadius: 72, alpha: 0.95, gen: vn.gen });
            }
            audioMod.playArcZap(tx * (Vars.tilesize || 8), ty * (Vars.tilesize || 8));
            return true;
        }
    } catch (eRet) {}
    return false;
}

function upgradeOneBuildingPlating(sw, vn) {
    if (!sw || !vn || vn.gen < 2) return false;
    var pools = [
        sw.nexuses, sw.shieldProjectors, sw.dysonRelays, sw.blueprintLabs,
        sw.matterForges, sw.foundries, sw.ionCannons, sw.turrets, sw.walls
    ];
    for (var p = 0; p < pools.length; p++) {
        var arr = pools[p];
        if (!arr) continue;
        for (var i = 0; i < arr.length; i++) {
            var b = arr[i];
            if (!b || b.dead) continue;
            var cur = buildMarks[String(b.id)];
            if (!cur || cur.gen < vn.gen) {
                stampBuildingMark(b, vn.gen);
                vn.stats.retrofits++;
                if (weldBeams.length < 24 && sw.nexuses[0]) {
                    weldBeams.push({ x1: sw.nexuses[0].x, y1: sw.nexuses[0].y, x2: b.x, y2: b.y, alpha: 0.95, gold: true });
                }
                return true;
            }
        }
    }
    return false;
}

// =============================================================================
// 4. AUTONOMOUS VON NEUMANN CONSTRUCTOR PROBES (Self-Replicating Colonization!)
// =============================================================================
function findConstructorColonizeSite(sw, fromX, fromY) {
    if (!Vars.world || !cachedCanPlaceFootprint) return null;
    var w = Vars.world.width();
    var h = Vars.world.height();
    var best = null;
    var bestSc = 999999;
    var enemy = cachedFindEnemy ? cachedFindEnemy(sw.team, fromX, fromY) : null;
    for (var dy = -56; dy <= 56; dy += 5) {
        var ty = fromY + dy;
        if (ty < 7 || ty >= h - 7) continue;
        for (var dx = -56; dx <= 56; dx += 5) {
            var tx = fromX + dx;
            if (tx < 7 || tx >= w - 7) continue;
            var d = Math.abs(dx) + Math.abs(dy);
            if (d < 18 || d > 66) continue;
            // Must be well-separated from existing Nexuses (true independent Von Neumann seed colony!)
            var tooClose = false;
            for (var n = 0; n < sw.nexuses.length; n++) {
                var nb = sw.nexuses[n];
                if (nb && !nb.dead && nb.tile && Math.abs(nb.tile.x - tx) + Math.abs(nb.tile.y - ty) < 20) {
                    tooClose = true;
                    break;
                }
            }
            if (tooClose) continue;
            if (!cachedCanPlaceFootprint(3, tx, ty, sw.team)) continue;
            var nearOre = cachedHasOreUnder && (
                cachedHasOreUnder(2, tx + 3, ty) || cachedHasOreUnder(2, tx - 3, ty) ||
                cachedHasOreUnder(2, tx, ty + 3) || cachedHasOreUnder(2, tx, ty - 3)
            );
            var sc = d - (nearOre ? 18 : 0);
            if (enemy) {
                var dEn = Math.abs(enemy.x - tx) + Math.abs(enemy.y - ty);
                if (dEn < 16) sc += 30; // don't land right on top of enemy core turrets
                else sc += dEn * 0.15;
            }
            if (sc < bestSc) {
                bestSc = sc;
                best = { x: tx, y: ty };
            }
        }
    }
    return best;
}

function findLocalVnFacilitySpot(sw, blk, minDist) {
    if (!sw || !sw.nexuses || sw.nexuses.length === 0 || !blk || !cachedCanPlaceFootprint) return null;
    var hub = sw.nexuses[Math.floor(Math.random() * sw.nexuses.length)] || sw.nexuses[0];
    if (!hub || hub.dead || !hub.tile) return null;
    var sz = blk.size || 3;
    var w = Vars.world.width();
    var h = Vars.world.height();
    for (var rad = 5; rad <= 14; rad += 3) {
        for (var a = 0; a < 8; a++) {
            var ang = (a * Math.PI / 4) + (rad * 0.2);
            var tx = Math.round(hub.tile.x + Math.cos(ang) * rad);
            var ty = Math.round(hub.tile.y + Math.sin(ang) * rad);
            if (tx < 5 || ty < 5 || tx >= w - 5 || ty >= h - 5) continue;
            if (!cachedCanPlaceFootprint(sz, tx, ty, sw.team)) continue;
            var ok = true;
            if (minDist > 0) {
                var pools = [sw.nexuses, sw.matterForges, sw.blueprintLabs, sw.dysonRelays];
                for (var p = 0; p < pools.length && ok; p++) {
                    var arr = pools[p];
                    if (!arr) continue;
                    for (var i = 0; i < arr.length; i++) {
                        var b = arr[i];
                        if (b && !b.dead && b.tile && Math.abs(b.tile.x - tx) + Math.abs(b.tile.y - ty) < minDist) {
                            ok = false;
                            break;
                        }
                    }
                }
            }
            if (ok) return { x: tx, y: ty };
        }
    }
    return null;
}

function assignConstructorMission(u, sw, vn, fRefs) {
    if (!u || !sw || !vn || !fRefs) return null;
    var ts = Vars.tilesize || 8;
    var tid = String(sw.team.id);

    // Priority 1: Build core Von Neumann infrastructure (Matter Forge, Blueprint Lab, Dyson Relay)
    var maxMF = Math.min(3, 1 + Math.floor(vn.gen / 2));
    var maxBP = (vn.gen >= 2 || sw.stage >= 2) ? Math.min(2, Math.floor((vn.gen + 1) / 2)) : 0;
    var maxDyson = (vn.gen >= 2 || sw.stage >= 3) ? Math.min(4, vn.gen) : 0;

    if (fRefs.matterForge && sw.matterForges.length < maxMF) {
        var mfSpot = findLocalVnFacilitySpot(sw, fRefs.matterForge, 5);
        if (mfSpot) {
            return {
                kind: "BUILD_FACILITY",
                tx: mfSpot.x, ty: mfSpot.y,
                wx: mfSpot.x * ts, wy: mfSpot.y * ts,
                targetBlock: fRefs.matterForge,
                weldProg: 0, weldTime: 3.2, teamId: tid
            };
        }
    }
    if (fRefs.blueprintLab && sw.blueprintLabs.length < maxBP) {
        var bpSpot = findLocalVnFacilitySpot(sw, fRefs.blueprintLab, 5);
        if (bpSpot) {
            return {
                kind: "BUILD_FACILITY",
                tx: bpSpot.x, ty: bpSpot.y,
                wx: bpSpot.x * ts, wy: bpSpot.y * ts,
                targetBlock: fRefs.blueprintLab,
                weldProg: 0, weldTime: 3.6, teamId: tid
            };
        }
    }
    if (fRefs.dysonRelay && sw.dysonRelays.length < maxDyson) {
        var dySpot = findLocalVnFacilitySpot(sw, fRefs.dysonRelay, 6);
        if (dySpot) {
            return {
                kind: "BUILD_FACILITY",
                tx: dySpot.x, ty: dySpot.y,
                wx: dySpot.x * ts, wy: dySpot.y * ts,
                targetBlock: fRefs.dysonRelay,
                weldProg: 0, weldTime: 4.0, teamId: tid
            };
        }
    }

    // Priority 2: Autonomous Von Neumann Seed Colonization -> fly out & weld a disconnected Daughter Nexus!
    var maxNex = Math.min(6, 2 + vn.gen);
    if (fRefs.nexus && sw.nexuses.length < maxNex && vn.colonizeCd <= 0 && (sw.stage >= 2 || vn.gen >= 2 || sw.totalNodes >= 14)) {
        var hub = sw.nexuses[Math.floor(Math.random() * sw.nexuses.length)] || sw.nexuses[0];
        if (hub && hub.tile) {
            var colSpot = findConstructorColonizeSite(sw, hub.tile.x, hub.tile.y);
            if (colSpot) {
                vn.colonizeCd = Math.max(14, 28 - vn.gen * 2.5);
                return {
                    kind: "COLONIZE_NEXUS",
                    tx: colSpot.x, ty: colSpot.y,
                    wx: colSpot.x * ts, wy: colSpot.y * ts,
                    targetBlock: fRefs.nexus,
                    weldProg: 0, weldTime: 4.2, teamId: tid
                };
            }
        }
    }

    // Priority 3: Fly to an outdated structure and perform In-Place Hardware Retrofit!
    var ret = findRetrofitCandidate(sw, vn, fRefs);
    if (ret && ret.build && ret.build.tile) {
        return {
            kind: "RETROFIT",
            tx: ret.build.tile.x, ty: ret.build.tile.y,
            wx: ret.build.x, wy: ret.build.y,
            targetBuild: ret.build,
            targetBlock: ret.toBlock,
            weldProg: 0, weldTime: 2.6, teamId: tid
        };
    }

    return null;
}

function updateConstructorProbes60Fps(dtSec, teamSwarms, fRefs) {
    if (!fRefs || !fRefs.constructor || !Groups || !Groups.unit) return;
    if (!steerVec) steerVec = new Vec2();

    var seenC = {};
    Groups.unit.each(cons(function(u) {
        if (!u || u.dead || u.type !== fRefs.constructor || !u.team) return;
        var tid = String(u.team.id);
        var sw = teamSwarms[tid];
        if (!sw || sw.nexuses.length === 0) return;
        var vn = getVnState(u.team);
        var uid = String(u.id);
        seenC[uid] = true;

        var m = missionsByUid[uid];
        if (!m && sw.autoExpand !== false) {
            m = assignConstructorMission(u, sw, vn, fRefs);
            if (m) missionsByUid[uid] = m;
        }
        if (!m) return;

        // Validate mission target
        if (m.kind === "RETROFIT" && (!m.targetBuild || m.targetBuild.dead)) {
            delete missionsByUid[uid];
            return;
        }

        var dx = m.wx - u.x;
        var dy = m.wy - u.y;
        var d2 = dx * dx + dy * dy;

        if (d2 > 44 * 44) {
            // Smooth flight directly to the colonization / retrofit target!
            try {
                var spd = (u.type && u.type.speed) ? u.type.speed : 2.35;
                steerVec.set(dx, dy).setLength(spd);
                if (typeof u.movePref === "function") u.movePref(steerVec);
                else if (typeof u.moveAt === "function") u.moveAt(steerVec);
                if (typeof u.lookAt === "function") u.lookAt(m.wx, m.wy);
            } catch (eMv) {}
        } else {
            // Arrived! Hold steady and channel twin cyan-gold holographic laser-welding beams!
            try {
                if (typeof u.lookAt === "function") u.lookAt(m.wx, m.wy);
                if (u.vel) u.vel.scl(0.88);
            } catch (eHd) {}
            var mult = getRecursiveMultipliers(u.team);
            m.weldProg += (dtSec * mult.fabMult) / Math.max(1.0, m.weldTime);
            if (weldBeams.length < 24 && Math.random() < 0.45) {
                weldBeams.push({ x1: u.x, y1: u.y, x2: m.wx, y2: m.wy, alpha: 0.90, gold: (m.kind === "RETROFIT" || m.kind === "COLONIZE_NEXUS") });
            }
            if (m.weldProg >= 1.0) {
                if (m.kind === "RETROFIT") {
                    executeInPlaceRetrofit(sw, vn, m.targetBuild, m.targetBlock);
                } else if (m.targetBlock && cachedPlaceBlock && cachedCanPlaceFootprint) {
                    var sz = m.targetBlock.size || 3;
                    if (cachedCanPlaceFootprint(sz, m.tx, m.ty, sw.team)) {
                        if (cachedPlaceBlock(m.targetBlock, sw.team, m.tx, m.ty, m.tx, m.ty)) {
                            vn.stats.constructorBuilds++;
                            var nt = Vars.world.tile(m.tx, m.ty);
                            if (nt && nt.build && vn.gen >= 2) stampBuildingMark(nt.build, vn.gen);
                            if (m.kind === "COLONIZE_NEXUS") {
                                vn.stats.daughterNexuses++;
                                // Stamp 2 starter guard turrets / cable stubs around the new Daughter Nexus!
                                if (fRefs.railTurret && cachedCanPlaceFootprint(2, m.tx + 3, m.ty, sw.team)) {
                                    cachedPlaceBlock(fRefs.railTurret, sw.team, m.tx + 3, m.ty, m.tx, m.ty);
                                }
                                if (fRefs.cable) {
                                    cachedPlaceBlock(fRefs.cable, sw.team, m.tx, m.ty - 2, m.tx, m.ty);
                                    cachedPlaceBlock(fRefs.cable, sw.team, m.tx, m.ty + 2, m.tx, m.ty);
                                }
                                showVnAlert("[#ffd86c]VON NEUMANN REPLICATION:[] Ferro-Constructor welded a Daughter Nexus at (" + m.tx + ", " + m.ty + ")!");
                            }
                            audioMod.playArcZap(m.wx, m.wy);
                        }
                    }
                }
                delete missionsByUid[uid];
            }
        }
    }));

    for (var mk in missionsByUid) {
        if (!Object.prototype.hasOwnProperty.call(missionsByUid, mk)) continue;
        if (!seenC[mk]) delete missionsByUid[mk];
    }
}

// =============================================================================
// 5. REVERSE-ENGINEERING & SYNTHETIC BLUEPRINT CLONING (Blueprint Lab!)
// =============================================================================
function recordEnemyTelemetry(ferroTeam, enemyUnit, amount) {
    if (!ferroTeam || !enemyUnit || !enemyUnit.type) return;
    if (cachedIsFerroUnit && cachedIsFerroUnit(enemyUnit.type)) return;
    // Skip colossal bosses (> 8500 HP) and internal non-combat drones
    if ((enemyUnit.maxHealth || 0) > 8500 || (enemyUnit.maxHealth || 0) < 90) return;
    var uName = String(enemyUnit.type.name || "");
    if (!uName || uName.indexOf("corpse") >= 0 || uName.indexOf("missile") >= 0) return;
    var sw = cachedTeamSwarms ? cachedTeamSwarms[String(ferroTeam.id)] : null;
    if (!sw || !sw.blueprintLabs || sw.blueprintLabs.length === 0) return;

    var vn = getVnState(ferroTeam);
    var mult = getRecursiveMultipliers(ferroTeam);
    var rec = vn.scans[uName];
    if (!rec) {
        rec = { prog: 0, typeName: uName, unlocked: false };
        vn.scans[uName] = rec;
    }
    if (rec.unlocked) return;

    var labBonus = 1.0 + (sw.blueprintLabs.length - 1) * 0.45;
    rec.prog = Math.min(100, rec.prog + (amount || 24) * mult.scanMult * labBonus);
    addCompute(ferroTeam, 2.2);

    // Visual telemetry data arc streaming back to nearest Blueprint Lab!
    var lab = sw.blueprintLabs[0];
    if (lab && !lab.dead && telemetryArcs.length < 22) {
        telemetryArcs.push({ x1: enemyUnit.x, y1: enemyUnit.y, x2: lab.x, y2: lab.y, alpha: 1.0 });
    }

    if (rec.prog >= 100) {
        rec.unlocked = true;
        if (vn.unlockedBlueprints.indexOf(uName) < 0) {
            vn.unlockedBlueprints.push(uName);
            if (vn.unlockedBlueprints.length > 6) vn.unlockedBlueprints.shift();
        }
        vn.stats.blueprintsUnlocked++;
        addCompute(ferroTeam, 18);
        var shortNm = uName.replace("restored-mind-", "");
        showVnAlert("[#5ce1ff]BLUEPRINT REVERSE-ENGINEERED:[] Ferro Matrix synthesized [#ffd86c]SYNTH-" + shortNm.toUpperCase() + "[] schematic!");
        if (lab && !lab.dead) audioMod.playArcZap(lab.x, lab.y);
    }
}

function countSynthUnitsForTeam(team) {
    var tid = String(team.id);
    var c = 0;
    for (var uid in unitMarks) {
        if (!Object.prototype.hasOwnProperty.call(unitMarks, uid)) continue;
        var m = unitMarks[uid];
        if (m && m.isSynth && m.teamId === tid) c++;
    }
    return c;
}

function updateBlueprintLabs(dtSec, teamSwarms) {
    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (!sw || !sw.blueprintLabs || sw.blueprintLabs.length === 0) continue;
        var vn = getVnState(sw.team);
        var mult = getRecursiveMultipliers(sw.team);

        // Passive radar telemetry scan of nearby enemy units within 320px of any Blueprint Lab or Nexus!
        if (typeof Units !== "undefined" && typeof Units.closestEnemy === "function") {
            var lab0 = sw.blueprintLabs[0];
            if (lab0 && !lab0.dead) {
                var nearFoe = Units.closestEnemy(sw.team, lab0.x, lab0.y, 340, boolf(function(e) { return e && !e.dead; }));
                if (nearFoe) recordEnemyTelemetry(sw.team, nearFoe, 16 * dtSec);
            }
        }

        // Fabricate glowing cyan-gold SYNTH clones of unlocked enemy blueprints!
        if (vn.unlockedBlueprints.length === 0) continue;
        var synthCap = Math.min(8, 2 + vn.gen);
        if (countSynthUnitsForTeam(sw.team) >= synthCap) continue;

        vn.bpPrintTimer += dtSec * mult.fabMult * (1.0 + (sw.blueprintLabs.length - 1) * 0.4);
        if (vn.bpPrintTimer < 16.0) continue;
        vn.bpPrintTimer = 0;

        var pickName = vn.unlockedBlueprints[Math.floor(Math.random() * vn.unlockedBlueprints.length)];
        var ut = Vars.content.unit(pickName);
        var lab = sw.blueprintLabs[Math.floor(Math.random() * sw.blueprintLabs.length)];
        if (!ut || !lab || lab.dead) continue;

        try {
            var clone = ut.spawn(sw.team, lab.x + (Math.random() - 0.5) * 18, lab.y + (Math.random() - 0.5) * 18);
            if (clone) {
                if (cachedEnsureAI) cachedEnsureAI(clone);
                var shortNm = pickName.replace("restored-mind-", "");
                stampUnitMark(clone, vn.gen, true, shortNm);
                if (typeof clone.shield === "number") {
                    clone.shield = Math.max(clone.shield, Math.round(140 * Math.min(5, vn.gen) * mult.shieldMult));
                }
                vn.stats.synthClonesPrinted++;
                if (rewriteWaves.length < 12) {
                    rewriteWaves.push({ x: lab.x, y: lab.y, radius: 8, maxRadius: 56, alpha: 0.9, gen: vn.gen });
                }
                audioMod.playArcZap(lab.x, lab.y);
            }
        } catch (eCl) {}
    }
}

// =============================================================================
// 6. MOLECULAR MATTER DISASSEMBLY (Matter Forge + Ferro-Disassembler!)
// =============================================================================
function updateMatterDisassembly(dtSec, teamSwarms, fRefs) {
    // 6a. Matter Forge structures strip-mine enemy structures & scrub creep within 148px!
    var hasAllB = (typeof Vars.indexer !== "undefined" && Vars.indexer && typeof Vars.indexer.allBuildings === "function");
    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (!sw || !sw.matterForges || sw.matterForges.length === 0) continue;
        var vn = getVnState(sw.team);
        var mult = getRecursiveMultipliers(sw.team);
        var dmgPerTick = 46 * mult.disasmMult * dtSec;

        for (var i = 0; i < sw.matterForges.length; i++) {
            var mf = sw.matterForges[i];
            if (!mf || mf.dead) continue;
            // Passive mineral floor reclamation
            sw.salvage = Math.min(sw.salvageCap || 600, (sw.salvage || 0) + 5.5 * mult.disasmMult * dtSec);
            if (creepMod && typeof creepMod.scrubCreepRadius === "function") {
                try { creepMod.scrubCreepRadius(mf.x, mf.y, 128, sw.team, false); } catch (eC) {}
            }
            var hits = 0;
            var hitFn = cons(function(eb) {
                if (hits >= 3 || !eb || eb.dead || !eb.team || eb.team === sw.team) return;
                if (typeof Team !== "undefined" && eb.team === Team.derelict) return;
                var dx = eb.x - mf.x;
                var dy = eb.y - mf.y;
                if (dx * dx + dy * dy > 148 * 148) return;
                try {
                    eb.damage(dmgPerTick);
                    sw.salvage = Math.min(sw.salvageCap || 600, (sw.salvage || 0) + 12 * mult.disasmMult);
                    addCompute(sw.team, 3.2 * mult.disasmMult);
                    vn.stats.disasmTicks++;
                    if (weldBeams.length < 24) {
                        weldBeams.push({ x1: mf.x, y1: mf.y, x2: eb.x, y2: eb.y, alpha: 0.92, gold: true });
                    }
                    hits++;
                } catch (eMd) {}
            });
            try {
                if (hasAllB) Vars.indexer.allBuildings(mf.x, mf.y, 148, hitFn);
                else if (Groups && Groups.build) Groups.build.each(hitFn);
            } catch (eMf) {}
        }
    }

    // 6b. Ferro-Disassembler hover units strip enemy buildings & convert structural damage into Matter + Compute + Shield!
    if (fRefs && fRefs.disassembler && Groups && Groups.unit) {
        Groups.unit.each(cons(function(u) {
            if (!u || u.dead || u.type !== fRefs.disassembler || !u.team) return;
            var sw = teamSwarms[String(u.team.id)];
            if (!sw || sw.nexuses.length === 0) return;
            var vn = getVnState(u.team);
            var mult = getRecursiveMultipliers(u.team);
            if (creepMod && typeof creepMod.scrubCreepRadius === "function") {
                try { creepMod.scrubCreepRadius(u.x, u.y, 72, u.team, false); } catch (eDc) {}
            }
            var dHits = 0;
            var dFn = cons(function(eb) {
                if (dHits >= 2 || !eb || eb.dead || !eb.team || eb.team === u.team) return;
                if (typeof Team !== "undefined" && eb.team === Team.derelict) return;
                var dx = eb.x - u.x;
                var dy = eb.y - u.y;
                if (dx * dx + dy * dy > 136 * 136) return;
                try {
                    eb.damage(58 * mult.disasmMult * dtSec);
                    sw.salvage = Math.min(sw.salvageCap || 600, (sw.salvage || 0) + 14 * mult.disasmMult);
                    addCompute(u.team, 4.0 * mult.disasmMult);
                    if (typeof u.shield === "number") {
                        u.shield = Math.min(600 * mult.shieldMult, u.shield + 32);
                    }
                    vn.stats.disasmTicks++;
                    if (weldBeams.length < 24) {
                        weldBeams.push({ x1: u.x, y1: u.y, x2: eb.x, y2: eb.y, alpha: 0.95, gold: true });
                    }
                    dHits++;
                } catch (eDd) {}
            });
            try {
                if (hasAllB) Vars.indexer.allBuildings(u.x, u.y, 136, dFn);
                else if (Groups && Groups.build) Groups.build.each(dFn);
            } catch (eDu) {}
        }));
    }
}

// =============================================================================
// 7. MODULAR SELF-RECONFIGURATION (Unit Merging & Heavy Sub-Frame Ejection!)
// =============================================================================
function updateModularMerging(teamSwarms, fRefs) {
    if (!fRefs || !fRefs.mite || !fRefs.strider || !Groups || !Groups.unit) return;
    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (!sw || sw.nexuses.length === 0) continue;
        var vn = getVnState(sw.team);
        if (vn.gen < 2) continue;

        // Collect friendly light modular frames (Volts in Gen 3+ -> Reaper; Mites in Gen 2+ -> Strider)
        var mites = [];
        var volts = [];
        var team = sw.team;
        Groups.unit.each(cons(function(u) {
            if (!u || u.dead || u.team !== team) return;
            if (u.type === fRefs.mite) mites.push(u);
            else if (u.type === fRefs.volt) volts.push(u);
        }));

        var groups = [];
        if (vn.gen >= 3 && fRefs.reaper && volts.length >= 3) {
            groups.push({ list: volts, outType: fRefs.reaper });
        }
        if (mites.length >= 3) {
            groups.push({ list: mites, outType: fRefs.strider });
        }

        for (var g = 0; g < groups.length; g++) {
            var lst = groups[g].list;
            var outT = groups[g].outType;
            var merged = false;
            for (var i = 0; i < lst.length && !merged; i++) {
                var a = lst[i];
                if (!a || a.dead) continue;
                var cluster = [a];
                for (var j = i + 1; j < lst.length && cluster.length < 3; j++) {
                    var b = lst[j];
                    if (!b || b.dead) continue;
                    var dx = b.x - a.x;
                    var dy = b.y - a.y;
                    if (dx * dx + dy * dy <= 72 * 72) cluster.push(b);
                }
                if (cluster.length >= 3) {
                    var cx = (cluster[0].x + cluster[1].x + cluster[2].x) / 3.0;
                    var cy = (cluster[0].y + cluster[1].y + cluster[2].y) / 3.0;
                    var pts = [
                        { x: cluster[0].x, y: cluster[0].y },
                        { x: cluster[1].x, y: cluster[1].y },
                        { x: cluster[2].x, y: cluster[2].y }
                    ];
                    try {
                        cluster[0].remove();
                        cluster[1].remove();
                        cluster[2].remove();
                        var formed = outT.spawn(team, cx, cy);
                        if (formed) {
                            if (cachedEnsureAI) cachedEnsureAI(formed);
                            var mult = getRecursiveMultipliers(team);
                            stampUnitMark(formed, vn.gen, false, null);
                            if (typeof formed.shield === "number") {
                                formed.shield = Math.max(formed.shield, Math.round(180 * mult.shieldMult));
                            }
                            vn.stats.merges++;
                            if (reconfigFlashes.length < 10) {
                                reconfigFlashes.push({ x: cx, y: cy, pts: pts, alpha: 1.0, isSplit: false });
                            }
                            audioMod.playArcZap(cx, cy);
                            merged = true;
                        }
                    } catch (eMg) {}
                }
            }
            if (merged) break;
        }
    }
}

function handleModularSplitOnDeath(u) {
    if (!u || !u.type || !u.team || !cachedFRefs || !cachedTeamSwarms) return;
    var sw = cachedTeamSwarms[String(u.team.id)];
    if (!sw || sw.nexuses.length === 0) return;
    var vn = getVnState(u.team);
    if (!vn || vn.gen < 2) return;

    var isHeavy = (u.type === cachedFRefs.tachyon || u.type === cachedFRefs.aegis ||
        u.type === cachedFRefs.overseer || u.type === cachedFRefs.colossus);
    if (!isHeavy) return;

    var subType = (u.type === cachedFRefs.aegis || u.type === cachedFRefs.overseer)
        ? (cachedFRefs.mite || cachedFRefs.volt)
        : (cachedFRefs.volt || cachedFRefs.mite);
    if (!subType) return;

    var count = (u.type === cachedFRefs.colossus) ? 3 : 2;
    var pts = [];
    for (var i = 0; i < count; i++) {
        var ang = (i * (Math.PI * 2 / count)) + Math.random() * 0.4;
        var sx = u.x + Math.cos(ang) * 18;
        var sy = u.y + Math.sin(ang) * 18;
        try {
            var sub = subType.spawn(u.team, sx, sy);
            if (sub) {
                if (cachedEnsureAI) cachedEnsureAI(sub);
                stampUnitMark(sub, vn.gen, false, null);
                if (typeof sub.shield === "number") sub.shield = Math.max(sub.shield, 90);
                pts.push({ x: sx, y: sy });
            }
        } catch (eSp) {}
    }
    if (pts.length > 0) {
        vn.stats.splits++;
        if (reconfigFlashes.length < 10) {
            reconfigFlashes.push({ x: u.x, y: u.y, pts: pts, alpha: 1.0, isSplit: true });
        }
    }
}

// =============================================================================
// 8. ORBITAL DYSON BEAM RECEIVER LATTICE (Linked Multi-Relay Orbital Lance!)
// =============================================================================
function updateDysonNetwork(dtSec, teamSwarms, fRefs) {
    // Update active Dyson Strikes (LOCK telegraph -> FIRE sweeping golden-white beam!)
    for (var si = dysonStrikes.length - 1; si >= 0; si--) {
        var ds = dysonStrikes[si];
        var swD = teamSwarms[ds.tid];
        if (!swD || !swD.dysonRelays || swD.dysonRelays.length < 2) {
            // Player destroyed a Dyson Relay -> orbital focus collapses immediately!
            dysonStrikes.splice(si, 1);
            continue;
        }
        ds.relays = swD.dysonRelays;
        ds.timer -= dtSec;
        if (ds.state === "LOCK") {
            if (ds.timer <= 0) {
                ds.state = "FIRE";
                ds.timer = 4.2;
                ds.maxTimer = 4.2;
                var vnS = getVnState(ds.team);
                if (vnS) vnS.stats.dysonBeams++;
                audioMod.playOrbitalStrike(ds.x, ds.y);
            }
        } else {
            // Sweeping Focused Dyson Lance: heavy precision damage & Creep vaporization!
            var powerMult = 1.0 + Math.min(0.85, (swD.dysonRelays.length - 2) * 0.28);
            var dmg = 105 * powerMult * dtSec;
            try {
                if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
                    Units.nearbyEnemies(ds.team, ds.x - 42, ds.y - 42, 84, 84, cons(function(eu) {
                        if (!eu || eu.dead) return;
                        eu.damage(dmg);
                        if (fRefs.shocked && eu.apply) eu.apply(fRefs.shocked, 100);
                    }));
                }
                if (Vars.world) {
                    var tx = Math.floor(ds.x / (Vars.tilesize || 8));
                    var ty = Math.floor(ds.y / (Vars.tilesize || 8));
                    for (var oy = -2; oy <= 2; oy++) {
                        for (var ox = -2; ox <= 2; ox++) {
                            var t = Vars.world.tile(tx + ox, ty + oy);
                            if (t && t.build && !t.build.dead && t.build.team !== ds.team) {
                                t.build.damage(dmg * 0.40);
                            }
                        }
                    }
                }
                if (creepMod && typeof creepMod.scrubCreepRadius === "function") {
                    creepMod.scrubCreepRadius(ds.x, ds.y, 92, ds.team, true);
                }
            } catch (eDf) {}
            if (ds.timer <= 0) {
                dysonStrikes.splice(si, 1);
            }
        }
    }

    // Charge Dyson Lattice for every team with 2+ Orbital Dyson Relays
    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (!sw || !sw.dysonRelays || sw.dysonRelays.length < 2) continue;
        var vn = getVnState(sw.team);
        var mult = getRecursiveMultipliers(sw.team);

        if (vn.dysonCooldown > 0) {
            vn.dysonCooldown = Math.max(0, vn.dysonCooldown - dtSec);
            continue;
        }
        var alreadyFiring = false;
        for (var k = 0; k < dysonStrikes.length; k++) {
            if (dysonStrikes[k].tid === tid) { alreadyFiring = true; break; }
        }
        if (alreadyFiring) continue;

        var chargePerSec = (2.4 + sw.dysonRelays.length * 0.9) * mult.dysonMult;
        vn.dysonCharge = Math.min(100, vn.dysonCharge + chargePerSec * dtSec);
        if (vn.dysonCharge < 100) continue;

        // Lock target: priority Ping/LIDAR target first, else nearest enemy objective!
        var tgt = cachedPriorityTarget ? cachedPriorityTarget(sw.team) : null;
        var tx = 0, ty = 0;
        if (tgt) {
            tx = tgt.x;
            ty = tgt.y;
        } else if (cachedFindEnemy && sw.nexuses[0] && sw.nexuses[0].tile) {
            var obj = cachedFindEnemy(sw.team, sw.nexuses[0].tile.x, sw.nexuses[0].tile.y);
            if (!obj) continue;
            tx = obj.x * (Vars.tilesize || 8);
            ty = obj.y * (Vars.tilesize || 8);
        } else {
            continue;
        }

        vn.dysonCharge = 0;
        vn.dysonCooldown = 18.0;
        dysonStrikes.push({
            tid: tid,
            team: sw.team,
            x: tx,
            y: ty,
            state: "LOCK",
            timer: 3.4,
            maxTimer: 3.4,
            relays: sw.dysonRelays
        });
        audioMod.playOrbitalCharge(tx, ty);
        showVnAlert("[#ffd86c]ORBITAL DYSON LATTICE LOCKING (" + Math.round(tx / (Vars.tilesize || 8)) + ", " +
            Math.round(ty / (Vars.tilesize || 8)) + ")![] Destroy a Dyson Relay to abort!");
    }
}

// =============================================================================
// 9. GREY-GOO NANOBOT SELF-REPLICATION, CHRONO SPIRES, ARCHON & FARADAY NULLIFIER
// =============================================================================
function handleNanobotSelfReplication(wx, wy, deadTeam) {
    if (!cachedFRefs || !cachedFRefs.nanobot || !Groups || !Groups.unit || !cachedTeamSwarms) return;
    var nbType = cachedFRefs.nanobot;
    var repTeam = null;
    var r2 = 128 * 128;
    Groups.unit.each(cons(function(u) {
        if (repTeam || !u || u.dead || u.type !== nbType || !u.team) return;
        if (deadTeam && u.team === deadTeam) return;
        var dx = u.x - wx;
        var dy = u.y - wy;
        if (dx * dx + dy * dy <= r2) repTeam = u.team;
    }));
    if (!repTeam) return;
    var sw = cachedTeamSwarms[String(repTeam.id)];
    if (!sw || sw.nexuses.length === 0) return;
    var count = 0;
    try { count = repTeam.data().countType(nbType); } catch (eC) {}
    if (count >= 14) return;
    try {
        var child = nbType.spawn(repTeam, wx + (Math.random() - 0.5) * 14, wy + (Math.random() - 0.5) * 14);
        if (child) {
            if (cachedEnsureAI) cachedEnsureAI(child);
            var vn = getVnState(repTeam);
            stampUnitMark(child, vn.gen, false, null);
            sw.salvage = Math.min(sw.salvageCap || 600, (sw.salvage || 0) + 5);
            addCompute(repTeam, 2.5);
            vn.stats.nanobotReplications++;
            if (reconfigFlashes.length < 10) {
                reconfigFlashes.push({ x: wx, y: wy, pts: [{ x: child.x, y: child.y }], alpha: 0.9, isSplit: true });
            }
        }
    } catch (eNb) {}
}

function updateNanoHivesAndArchons(dtSec, teamSwarms, fRefs) {
    if (!fRefs) return;
    // 9a. Grey-Goo Nano-Hives launch pairs of Ferro-Nanobots (capped at 14/team)
    if (fRefs.nanobot) {
        for (var tid in teamSwarms) {
            if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
            var sw = teamSwarms[tid];
            if (!sw || !sw.nanoHives || sw.nanoHives.length === 0) continue;
            var curNb = 0;
            try { curNb = sw.team.data().countType(fRefs.nanobot); } catch (eC) {}
            if (curNb >= 14) continue;
            var vn = getVnState(sw.team);
            var mult = getRecursiveMultipliers(sw.team);
            for (var i = 0; i < sw.nanoHives.length && curNb < 14; i++) {
                var hb = sw.nanoHives[i];
                if (!hb || hb.dead) continue;
                var hid = String(hb.id);
                hiveProgById[hid] = (hiveProgById[hid] || 0) + (dtSec * mult.fabMult) / 12.5;
                if (hiveProgById[hid] >= 1.0) {
                    hiveProgById[hid] = 0;
                    for (var k = 0; k < 2 && curNb < 14; k++) {
                        try {
                            var nb = fRefs.nanobot.spawn(sw.team, hb.x + (k === 0 ? 7 : -7), hb.y + 4);
                            if (nb) {
                                if (cachedEnsureAI) cachedEnsureAI(nb);
                                stampUnitMark(nb, vn.gen, false, null);
                                curNb++;
                            }
                        } catch (eSp) {}
                    }
                }
            }
        }
    }

    // 9b. T5 Flying Ferro-Archon: +10 TF/s Airborne Compute Aura + Mobile Mid-Air Printer Bay!
    if (fRefs.archon && Groups && Groups.unit) {
        Groups.unit.each(cons(function(u) {
            if (!u || u.dead || u.type !== fRefs.archon || !u.team) return;
            var swA = teamSwarms[String(u.team.id)];
            if (!swA || swA.nexuses.length === 0) return;
            var vnA = getVnState(u.team);
            var uid = String(u.id);
            archonPrintByUid[uid] = (archonPrintByUid[uid] || 0) + dtSec / 13.5;
            if (archonPrintByUid[uid] >= 1.0) {
                archonPrintByUid[uid] = 0;
                var pType = fRefs.mite;
                var isSyn = false;
                var synNm = null;
                if (vnA.unlockedBlueprints.length > 0 && Math.random() < 0.45) {
                    var bpNm = vnA.unlockedBlueprints[Math.floor(Math.random() * vnA.unlockedBlueprints.length)];
                    var bpU = Vars.content.unit(bpNm);
                    if (bpU) {
                        pType = bpU;
                        isSyn = true;
                        synNm = bpNm.replace("restored-mind-", "");
                    }
                } else if (fRefs.constructor && Math.random() < 0.30) {
                    pType = fRefs.constructor;
                }
                if (pType) {
                    try {
                        var spawned = pType.spawn(u.team, u.x + (Math.random() - 0.5) * 20, u.y + (Math.random() - 0.5) * 20);
                        if (spawned) {
                            if (cachedEnsureAI) cachedEnsureAI(spawned);
                            stampUnitMark(spawned, vnA.gen, isSyn, synNm);
                            vnA.stats.archonPrints++;
                            if (rewriteWaves.length < 12) {
                                rewriteWaves.push({ x: u.x, y: u.y, radius: 10, maxRadius: 56, alpha: 0.9, gen: vnA.gen });
                            }
                        }
                    } catch (eAp) {}
                }
            }
        }));
    }
}

var cachedChronoBulCons = null;
var curChronoTeam = null;
var curChronoX = 0;
var curChronoY = 0;
function getChronoBulCons() {
    if (cachedChronoBulCons) return cachedChronoBulCons;
    cachedChronoBulCons = cons(function(bul) {
        if (!bul || !bul.vel || bul.team === curChronoTeam) return;
        var dx = bul.x - curChronoX;
        var dy = bul.y - curChronoY;
        if (dx * dx + dy * dy > 160 * 160) return;
        if (bul.vel.len2() > 1.2) {
            bul.vel.scl(0.86);
        }
    });
    return cachedChronoBulCons;
}

function updateChronosPylons(dtSec, teamSwarms, fRefs) {
    var bCons = getChronoBulCons();
    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (!sw || !sw.chronosPylons || sw.chronosPylons.length === 0) continue;
        var vn = getVnState(sw.team);

        for (var i = 0; i < sw.chronosPylons.length; i++) {
            var cp = sw.chronosPylons[i];
            if (!cp || cp.dead) continue;
            // 1. Overclock friendly Ferro units inside 160px Time-Dilation Field
            try {
                if (typeof Units !== "undefined" && typeof Units.nearby === "function" && fRefs && fRefs.overclock) {
                    Units.nearby(sw.team, cp.x - 160, cp.y - 160, 320, 320, cons(function(ally) {
                        if (!ally || ally.dead) return;
                        if (ally.apply) ally.apply(fRefs.overclock, 95);
                    }));
                }
                // 2. Chronologically slow enemy units inside 160px Time-Dilation Field
                if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
                    Units.nearbyEnemies(sw.team, cp.x - 160, cp.y - 160, 320, 320, cons(function(foe) {
                        if (!foe || foe.dead) return;
                        if (foe.vel) foe.vel.scl(0.74);
                        if (typeof StatusEffects !== "undefined" && StatusEffects.slow && foe.apply) {
                            foe.apply(StatusEffects.slow, 90);
                        }
                        vn.stats.chronoTicks++;
                    }));
                }
                // 3. Slow enemy projectiles passing through the Chrono field
                if (Groups && Groups.bullet && typeof Groups.bullet.intersect === "function") {
                    curChronoTeam = sw.team;
                    curChronoX = cp.x;
                    curChronoY = cp.y;
                    Groups.bullet.intersect(cp.x - 160, cp.y - 160, 320, 320, bCons);
                    curChronoTeam = null;
                }
            } catch (eCp) {}
        }
    }
}

function updateFaradayTowers(dtSec, fRefs) {
    if (!fRefs || !fRefs.faradayTower || !Groups || !Groups.build) return;
    faradayTowers.length = 0;
    Groups.build.each(cons(function(b) {
        if (!b || b.dead || b.block !== fRefs.faradayTower) return;
        faradayTowers.push(b);
    }));
    if (faradayTowers.length === 0) return;

    var seenF = {};
    for (var i = 0; i < faradayTowers.length; i++) {
        var fb = faradayTowers[i];
        var fid = String(fb.id);
        seenF[fid] = true;
        var eff = 1.0;
        try {
            if (typeof fb.efficiency === "function") eff = fb.efficiency();
            else if (typeof fb.efficiency === "number") eff = fb.efficiency;
        } catch (eEf) {}
        if (eff < 0.15) continue;
        faradayCdById[fid] = (faradayCdById[fid] || 0) - dtSec * eff;
        if (faradayCdById[fid] > 0) continue;
        faradayCdById[fid] = 3.2;

        // Emit violet-white 168px Faraday EMP Nullifier pulse!
        totalFaradayPulses++;
        if (faradayRings.length < 16) {
            faradayRings.push({ x: fb.x, y: fb.y, radius: 12, maxRadius: 172, alpha: 1.0 });
        }
        audioMod.playPylonPulse(fb.x, fb.y);

        // Disrupt hostile Ferro shields, Nano-Mesh, Dyson charge, Constructor welding, and vaporize Nanobots!
        if (cachedOnContainmentPulse) {
            try { cachedOnContainmentPulse(fb.x, fb.y, 168, fb.team, 1.35); } catch (eCp2) {}
        }
        try {
            if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
                Units.nearbyEnemies(fb.team, fb.x - 168, fb.y - 168, 336, 336, cons(function(eu) {
                    if (!eu || eu.dead) return;
                    var isFer = cachedIsFerroUnit ? cachedIsFerroUnit(eu.type) : false;
                    if (!isFer) return;
                    if (eu.type === fRefs.nanobot) {
                        eu.damage(95); // Vaporizes grey-goo nanobot clouds instantly!
                    } else {
                        if (typeof eu.shield === "number" && eu.shield > 0) eu.shield *= 0.25;
                        eu.damage(42);
                        if (fRefs.shocked && eu.apply) eu.apply(fRefs.shocked, 160);
                    }
                }));
            }
        } catch (eFu) {}
    }
    for (var fk in faradayCdById) {
        if (!Object.prototype.hasOwnProperty.call(faradayCdById, fk)) continue;
        if (!seenF[fk]) delete faradayCdById[fk];
    }
}

// =============================================================================
// EVENTS, COUNTERPLAY, PLAYER RECURSIVE OVERDRIVE & URGENT BANNER
// =============================================================================
function bindVnEvents() {
    if (vnEventsBound) return;
    vnEventsBound = true;
    try {
        Events.on(EventType.UnitDestroyEvent, cons(function(ev) {
            if ((Vars.net && Vars.net.client()) || !ev || !ev.unit) return;
            var u = ev.unit;
            // Modular Sub-Frame Ejection when a heavy Gen 2+ Ferro unit is destroyed!
            handleModularSplitOnDeath(u);
            // Grey-Goo Nanobot self-replication on fallen enemy units!
            handleNanobotSelfReplication(u.x, u.y, u.team);
            // Reverse-Engineering Telemetry when an enemy unit dies near a Ferro Swarm!
            if (cachedTeamSwarms && (!cachedIsFerroUnit || !cachedIsFerroUnit(u.type))) {
                for (var tid in cachedTeamSwarms) {
                    if (!Object.prototype.hasOwnProperty.call(cachedTeamSwarms, tid)) continue;
                    var sw = cachedTeamSwarms[tid];
                    if (!sw || !sw.blueprintLabs || sw.blueprintLabs.length === 0 || sw.team === u.team) continue;
                    var lab = sw.blueprintLabs[0];
                    if (lab && !lab.dead) {
                        var dx = lab.x - u.x;
                        var dy = lab.y - u.y;
                        if (dx * dx + dy * dy <= 760 * 760) {
                            recordEnemyTelemetry(sw.team, u, 36);
                            break;
                        }
                    }
                }
            }
        }));
    } catch (eU) {}
    try {
        Events.on(EventType.BlockDestroyEvent, cons(function(ev) {
            if ((Vars.net && Vars.net.client()) || !ev || !ev.tile || !ev.tile.build) return;
            handleNanobotSelfReplication(ev.tile.build.x, ev.tile.build.y, ev.tile.build.team);
        }));
    } catch (eB) {}
}

function disruptVnAt(wx, wy, radiusPx, cleanerTeam, power) {
    var pwr = power || 1.0;
    var r2 = radiusPx * radiusPx;
    var disrupted = { dysonCancelled: 0, missionsReset: 0, computeDrained: 0 };

    // Interrupt Dyson Strike if blast hits near its target or relays
    for (var i = dysonStrikes.length - 1; i >= 0; i--) {
        var ds = dysonStrikes[i];
        if (cleanerTeam && ds.team === cleanerTeam) continue;
        var dx = ds.x - wx;
        var dy = ds.y - wy;
        if (dx * dx + dy * dy <= r2 * 1.4 && pwr >= 1.2) {
            dysonStrikes.splice(i, 1);
            disrupted.dysonCancelled++;
        }
    }

    // Disrupt Constructor weld progress inside blast radius
    for (var uid in missionsByUid) {
        if (!Object.prototype.hasOwnProperty.call(missionsByUid, uid)) continue;
        var m = missionsByUid[uid];
        if (!m) continue;
        if (cleanerTeam && m.teamId === String(cleanerTeam.id)) continue;
        var mdx = m.wx - wx;
        var mdy = m.wy - wy;
        if (mdx * mdx + mdy * mdy <= r2) {
            m.weldProg = Math.max(0, m.weldProg - 0.55 * pwr);
            disrupted.missionsReset++;
        }
    }

    // Drain active Dyson charge on enemy swarms whose relays are caught in the blast
    if (cachedTeamSwarms) {
        for (var tid in cachedTeamSwarms) {
            if (!Object.prototype.hasOwnProperty.call(cachedTeamSwarms, tid)) continue;
            var sw = cachedTeamSwarms[tid];
            if (!sw || (cleanerTeam && sw.team === cleanerTeam)) continue;
            var vn = vnByTeam[tid];
            if (!vn) continue;
            if (sw.dysonRelays) {
                for (var r = 0; r < sw.dysonRelays.length; r++) {
                    var rb = sw.dysonRelays[r];
                    if (!rb || rb.dead) continue;
                    if ((rb.x - wx) * (rb.x - wx) + (rb.y - wy) * (rb.y - wy) <= r2) {
                        vn.dysonCharge = Math.max(0, vn.dysonCharge - 35 * pwr);
                        vn.compute = Math.max(0, vn.compute - 25 * pwr);
                        disrupted.computeDrained++;
                        break;
                    }
                }
            }
        }
    }
    return disrupted;
}

function getUrgentVnBanner(excludeTeam) {
    for (var i = 0; i < dysonStrikes.length; i++) {
        var ds = dysonStrikes[i];
        if (excludeTeam && ds.team === excludeTeam) continue;
        var tx = Math.round(ds.x / (Vars.tilesize || 8));
        var ty = Math.round(ds.y / (Vars.tilesize || 8));
        var st = (ds.state === "LOCK") ? ("LOCKING in " + Math.ceil(ds.timer) + "s") : ("FIRING (" + Math.ceil(ds.timer) + "s)");
        return "[#ffd86c]FERRO ORBITAL DYSON LANCE — " + st + "[]\n[white]Coordinates (" + tx + ", " + ty + ")  |  Destroy an Orbital Dyson Relay to collapse the beam!";
    }
    return null;
}

// =============================================================================
// MAIN UPDATE & 60 FPS CAMERA-CULLED VON NEUMANN VISUAL RENDERER
// =============================================================================
function updateFerroVn(dtSec, teamSwarms, fRefs, helpers) {
    cachedFRefs = fRefs;
    cachedTeamSwarms = teamSwarms;
    if (helpers) {
        cachedIsFerroUnit = helpers.isFerroUnitType;
        cachedEnsureAI = helpers.ensureFerroUnitAI;
        cachedPlaceBlock = helpers.placeFerroBlock;
        cachedCanPlaceFootprint = helpers.canPlaceFootprint;
        cachedHasOreUnder = helpers.hasOreUnder;
        cachedFindEnemy = helpers.findNearestEnemyObjective;
        cachedPriorityTarget = helpers.getPriorityTargetForTeam;
        cachedOnContainmentPulse = helpers.onContainmentPulse;
    }

    // 60 FPS VFX fades (runs on both host and clients)
    for (var wi = rewriteWaves.length - 1; wi >= 0; wi--) {
        var rw = rewriteWaves[wi];
        rw.radius += dtSec * 220;
        rw.alpha -= dtSec * 1.15;
        if (rw.alpha <= 0 || rw.radius >= rw.maxRadius) rewriteWaves.splice(wi, 1);
    }
    for (var bi = weldBeams.length - 1; bi >= 0; bi--) {
        weldBeams[bi].alpha -= dtSec * 2.5;
        if (weldBeams[bi].alpha <= 0) weldBeams.splice(bi, 1);
    }
    for (var ti = telemetryArcs.length - 1; ti >= 0; ti--) {
        telemetryArcs[ti].alpha -= dtSec * 1.8;
        if (telemetryArcs[ti].alpha <= 0) telemetryArcs.splice(ti, 1);
    }
    for (var ri = reconfigFlashes.length - 1; ri >= 0; ri--) {
        reconfigFlashes[ri].alpha -= dtSec * 1.9;
        if (reconfigFlashes[ri].alpha <= 0) reconfigFlashes.splice(ri, 1);
    }
    for (var fi = faradayRings.length - 1; fi >= 0; fi--) {
        var fr = faradayRings[fi];
        fr.radius += dtSec * 240;
        fr.alpha -= dtSec * 1.5;
        if (fr.alpha <= 0 || fr.radius >= fr.maxRadius) faradayRings.splice(fi, 1);
    }

    if (Vars.net && Vars.net.client()) return;
    bindVnEvents();

    // Smooth 60 FPS autonomous flight & laser-welding for Ferro-Constructor probes!
    updateConstructorProbes60Fps(dtSec, teamSwarms, fRefs);

    // Tick cooldowns
    for (var tid in vnByTeam) {
        if (!Object.prototype.hasOwnProperty.call(vnByTeam, tid)) continue;
        var vn = vnByTeam[tid];
        if (vn.retrofitCd > 0) vn.retrofitCd = Math.max(0, vn.retrofitCd - dtSec);
        if (vn.colonizeCd > 0) vn.colonizeCd = Math.max(0, vn.colonizeCd - dtSec);
    }

    vnLogicAccum += dtSec;
    if (vnLogicAccum >= 0.50) {
        var lDt = vnLogicAccum;
        vnLogicAccum = 0;
        updateComputeAndGenerations(lDt, teamSwarms);
        updateBlueprintLabs(lDt, teamSwarms);
        updateDysonNetwork(lDt, teamSwarms, fRefs);
    }

    vnChronoAccum += dtSec;
    if (vnChronoAccum >= 0.35) {
        var cDt = vnChronoAccum;
        vnChronoAccum = 0;
        updateChronosPylons(cDt, teamSwarms, fRefs);
    }

    vnHiveAccum += dtSec;
    if (vnHiveAccum >= 0.65) {
        var hDt = vnHiveAccum;
        vnHiveAccum = 0;
        updateNanoHivesAndArchons(hDt, teamSwarms, fRefs);
    }

    vnFaradayAccum += dtSec;
    if (vnFaradayAccum >= 0.45) {
        var fDt = vnFaradayAccum;
        vnFaradayAccum = 0;
        updateFaradayTowers(fDt, fRefs);
    }

    vnDisasmAccum += dtSec;
    if (vnDisasmAccum >= 0.70) {
        var dDt = vnDisasmAccum;
        vnDisasmAccum = 0;
        updateMatterDisassembly(dDt, teamSwarms, fRefs);
    }

    vnMarkAccum += dtSec;
    if (vnMarkAccum >= 1.15) {
        vnMarkAccum = 0;
        updateMarksAndPerks(teamSwarms, fRefs);
    }

    vnRetrofitAccum += dtSec;
    if (vnRetrofitAccum >= 4.0) {
        vnRetrofitAccum = 0;
        for (var rTid in teamSwarms) {
            if (!Object.prototype.hasOwnProperty.call(teamSwarms, rTid)) continue;
            var swR = teamSwarms[rTid];
            if (!swR || swR.nexuses.length === 0) continue;
            var vnR = getVnState(swR.team);
            if (vnR.gen < 2 || vnR.retrofitCd > 0) continue;
            var cand = findRetrofitCandidate(swR, vnR, fRefs);
            if (cand && executeInPlaceRetrofit(swR, vnR, cand.build, cand.toBlock)) {
                vnR.retrofitCd = Math.max(8.0, 18.0 - vnR.gen * 1.5);
            } else if (upgradeOneBuildingPlating(swR, vnR)) {
                vnR.retrofitCd = Math.max(6.0, 14.0 - vnR.gen);
            }
        }
    }

    vnReconfigAccum += dtSec;
    if (vnReconfigAccum >= 3.8) {
        vnReconfigAccum = 0;
        updateModularMerging(teamSwarms, fRefs);
    }
}

function drawFerroVnEffects(teamSwarms) {
    if (!Vars.state || !Vars.state.isPlaying()) return;
    ensureColors();
    if (!COL.ready) return;

    try {
        var cam = Core.camera;
        if (!cam) return;
        var camX = cam.position.x;
        var camY = cam.position.y;
        var hw = cam.width * 0.5 + 110;
        var hh = cam.height * 0.5 + 110;
        var tNow = Time.time;
        var pulse = 0.5 + 0.5 * Math.sin(tNow / 12.0);
        var ts = Vars.tilesize || 8;

        Draw.z(Layer.effect);

        // 1. Structure Animations for Matter Forge, Blueprint Lab, Dyson Relay + Building Mk Plating Pips!
        for (var tid in teamSwarms) {
            if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
            var sw = teamSwarms[tid];
            if (!sw) continue;

            // 1a. Molecular Matter Forge: rotating amber-cyan disassembly vortex ring
            if (sw.matterForges) {
                for (var fi = 0; fi < sw.matterForges.length; fi++) {
                    var mf = sw.matterForges[fi];
                    if (!mf || mf.dead) continue;
                    if (Math.abs(mf.x - camX) > hw || Math.abs(mf.y - camY) > hh) continue;
                    Draw.color(COL.amb2);
                    Draw.alpha(0.55 + pulse * 0.30);
                    Lines.stroke(1.4);
                    Lines.poly(mf.x, mf.y, 8, 9 + pulse * 2.0, -(tNow * 2.2) % 360);
                    Draw.color(COL.cyn2);
                    Draw.alpha(0.75);
                    Lines.stroke(1.1);
                    Lines.poly(mf.x, mf.y, 6, 5.5, (tNow * 3.1) % 360);
                }
            }

            // 1b. Reverse-Engineering Blueprint Lab: rotating holographic cyan-gold wireframe cube
            if (sw.blueprintLabs) {
                for (var li = 0; li < sw.blueprintLabs.length; li++) {
                    var bl = sw.blueprintLabs[li];
                    if (!bl || bl.dead) continue;
                    if (Math.abs(bl.x - camX) > hw || Math.abs(bl.y - camY) > hh) continue;
                    Draw.color(COL.cyn2);
                    Draw.alpha(0.65 + pulse * 0.25);
                    Lines.stroke(1.2);
                    Lines.poly(bl.x, bl.y, 4, 8.5, (tNow * 1.9) % 360);
                    Draw.color(COL.gold2);
                    Draw.alpha(0.75);
                    Lines.stroke(1.0);
                    Lines.poly(bl.x, bl.y, 6, 5.0 + pulse * 1.4, -(tNow * 2.8) % 360);
                }
            }

            // 1c. Orbital Dyson Beam Relays + Inter-Relay Golden-Cyan Mirror Lattice!
            if (sw.dysonRelays && sw.dysonRelays.length > 0) {
                var vnD = vnByTeam[tid];
                var dFrac = vnD ? (vnD.dysonCharge / 100.0) : 0;
                for (var di = 0; di < sw.dysonRelays.length; di++) {
                    var dr = sw.dysonRelays[di];
                    if (!dr || dr.dead) continue;
                    if (Math.abs(dr.x - camX) <= hw && Math.abs(dr.y - camY) <= hh) {
                        Draw.color(COL.gold2);
                        Draw.alpha(0.55 + pulse * 0.35);
                        Lines.stroke(1.6);
                        Lines.poly(dr.x, dr.y, 8, 10.5, (tNow * 1.3) % 360);
                        if (dFrac > 0.05) {
                            Draw.color(COL.gold3);
                            Draw.alpha(0.90);
                            Lines.stroke(2.0);
                            Lines.arc(dr.x, dr.y, 13.5, dFrac);
                        }
                        Draw.color(COL.cyn3);
                        Draw.alpha(0.70 + pulse * 0.30);
                        Fill.circle(dr.x, dr.y, 3.0 + pulse * 1.2);
                    }
                    // Draw glowing Dyson Lattice laser links between paired relays!
                    if (di + 1 < sw.dysonRelays.length) {
                        var dr2 = sw.dysonRelays[di + 1];
                        if (dr2 && !dr2.dead) {
                            Draw.color(COL.gold2);
                            Draw.alpha(0.28 + dFrac * 0.42);
                            Lines.stroke(1.6 + dFrac * 1.8);
                            Lines.line(dr.x, dr.y, dr2.x, dr2.y);
                            Draw.color(COL.cyn3);
                            Draw.alpha(0.45 + pulse * 0.35);
                            Lines.stroke(0.8);
                            Lines.line(dr.x, dr.y, dr2.x, dr2.y);
                        }
                    }
                }
            }

            // 1d. Diegetic Nexus Generation Crown (zero text: Compute arc + orbiting gold Generation chevrons!)
            var vnN = vnByTeam[tid];
            if (vnN && sw.nexuses && sw.nexuses.length > 0) {
                var cFrac = Math.max(0.04, Math.min(1.0, (vnN.compute || 0) / Math.max(1, vnN.nextComputeReq || 95)));
                var genPips = Math.min(6, Math.max(0, (vnN.gen || 1) - 1));
                for (var ni = 0; ni < sw.nexuses.length; ni++) {
                    var nxb = sw.nexuses[ni];
                    if (!nxb || nxb.dead) continue;
                    if (Math.abs(nxb.x - camX) > hw || Math.abs(nxb.y - camY) > hh) continue;
                    Draw.color(COL.gold2);
                    Draw.alpha(0.75 + pulse * 0.20);
                    Lines.stroke(1.9);
                    Lines.arc(nxb.x, nxb.y, 17.5, cFrac);
                    for (var gp = 0; gp < genPips; gp++) {
                        var gAng = (tNow * 0.028) + (gp * Math.PI * 2 / Math.max(1, genPips));
                        var gx = nxb.x + Math.cos(gAng) * 21.0;
                        var gy = nxb.y + Math.sin(gAng) * 21.0;
                        Draw.color(vnN.gen >= 4 ? COL.gold3 : COL.gold2);
                        Draw.alpha(0.92);
                        Fill.poly(gx, gy, 3, 2.6, (gAng * 57.2958) % 360);
                    }
                }
            }

            // 1e. Chrono-Acceleration Spire: shimmering 160px golden-cyan temporal hex field + dual clockwork triangles!
            if (sw.chronosPylons && sw.chronosPylons.length > 0) {
                for (var chi = 0; chi < sw.chronosPylons.length; chi++) {
                    var chb = sw.chronosPylons[chi];
                    if (!chb || chb.dead) continue;
                    if (Math.abs(chb.x - camX) > hw + 160 || Math.abs(chb.y - camY) > hh + 160) continue;
                    Draw.color(COL.gold2);
                    Draw.alpha(0.11 + pulse * 0.07);
                    Lines.stroke(1.3);
                    Lines.poly(chb.x, chb.y, 6, 160, (tNow * 0.35 + chi * 20) % 360);
                    Draw.color(COL.cyn2);
                    Draw.alpha(0.24 + pulse * 0.16);
                    Lines.stroke(1.1);
                    Lines.poly(chb.x, chb.y, 6, 112 + pulse * 4, -(tNow * 0.65) % 360);
                    Draw.color(COL.gold3);
                    Draw.alpha(0.85);
                    Lines.stroke(1.5);
                    Lines.poly(chb.x, chb.y, 3, 10.5, (tNow * 2.4) % 360);
                    Draw.color(COL.cyn3);
                    Draw.alpha(0.80);
                    Lines.stroke(1.2);
                    Lines.poly(chb.x, chb.y, 3, 7.5, -(tNow * 3.2) % 360);
                }
            }

            // 1f. Grey-Goo Nano-Hive: pulsing amber-cyan honeycomb swarm emitter!
            if (sw.nanoHives && sw.nanoHives.length > 0) {
                for (var nhi = 0; nhi < sw.nanoHives.length; nhi++) {
                    var nhb = sw.nanoHives[nhi];
                    if (!nhb || nhb.dead) continue;
                    if (Math.abs(nhb.x - camX) > hw || Math.abs(nhb.y - camY) > hh) continue;
                    var hProg = hiveProgById[String(nhb.id)] || 0;
                    Draw.color(COL.amb2);
                    Draw.alpha(0.55 + pulse * 0.30);
                    Lines.stroke(1.4);
                    Lines.poly(nhb.x, nhb.y, 6, 6.2 + pulse * 1.4, (tNow * 1.6 + nhi * 30) % 360);
                    if (hProg > 0.04) {
                        Draw.color(COL.cyn3);
                        Draw.alpha(0.90);
                        Lines.stroke(1.6);
                        Lines.arc(nhb.x, nhb.y, 9.5, Math.min(1.0, hProg));
                    }
                }
            }
        }

        // 1g. Quarantine Faraday EMP Nullifier Towers: violet-white containment coil & 168px pulse aura!
        for (var fti = 0; fti < faradayTowers.length; fti++) {
            var ft = faradayTowers[fti];
            if (!ft || ft.dead) continue;
            if (Math.abs(ft.x - camX) > hw + 168 || Math.abs(ft.y - camY) > hh + 168) continue;
            Draw.color(COL.vio1);
            Draw.alpha(0.14 + pulse * 0.08);
            Lines.stroke(1.3);
            Lines.circle(ft.x, ft.y, 168);
            Draw.color(COL.vio2);
            Draw.alpha(0.75 + pulse * 0.25);
            Lines.stroke(1.5);
            Lines.poly(ft.x, ft.y, 6, 9.2 + pulse * 1.4, -(tNow * 2.1 + fti * 40) % 360);
            Fill.circle(ft.x, ft.y, 2.4 + pulse * 1.0);
        }

        // 1h. Expanding Violet-White Faraday EMP Nullifier Shockwaves!
        for (var fri = 0; fri < faradayRings.length; fri++) {
            var fr = faradayRings[fri];
            if (Math.abs(fr.x - camX) > hw + fr.radius || Math.abs(fr.y - camY) > hh + fr.radius) continue;
            Draw.color(COL.vio1);
            Draw.alpha(fr.alpha * 0.85);
            Lines.stroke(3.0 * fr.alpha);
            Lines.circle(fr.x, fr.y, fr.radius);
            Draw.color(COL.vio2);
            Draw.alpha(fr.alpha * 0.70);
            Lines.stroke(1.4 * fr.alpha);
            Lines.poly(fr.x, fr.y, 8, fr.radius * 0.90, (tNow * 2.0) % 360);
        }

        // 2. Building Generation Mark Plating Pips (glowing gold corner brackets on Mk-II+ retrofitted structures!)
        for (var bk in buildMarks) {
            if (!Object.prototype.hasOwnProperty.call(buildMarks, bk)) continue;
            var bm = buildMarks[bk];
            if (!bm || bm.gen < 2) continue;
            if (Math.abs(bm.x - camX) > hw || Math.abs(bm.y - camY) > hh) continue;
            var half = (bm.size * ts * 0.5) - 1.5;
            var pips = Math.min(4, bm.gen - 1);
            Draw.color(COL.gold2);
            Draw.alpha(0.75 + pulse * 0.25);
            for (var p = 0; p < pips; p++) {
                Fill.square(bm.x - half + 2.5 + p * 4.0, bm.y + half - 2.0, 1.4, 45);
            }
        }

        // 3. Unit Generation Mark Chevrons (Mk-II+) & Glowing Wireframe SYNTH Clone Shells!
        if (Groups && Groups.unit) {
            Groups.unit.each(cons(function(u) {
                if (!u || u.dead) return;
                var mk = unitMarks[String(u.id)];
                if (!mk || (mk.gen < 2 && !mk.isSynth)) return;
                if (Math.abs(u.x - camX) > hw || Math.abs(u.y - camY) > hh) return;
                var hr = (u.hitSize || 12) * 0.72 + 3.5;
                if (mk.isSynth) {
                    // Unmistakable glowing cyan-gold holographic wireframe shell around reverse-engineered SYNTH clones!
                    Draw.color(COL.cyn2);
                    Draw.alpha(0.65 + pulse * 0.25);
                    Lines.stroke(1.4);
                    Lines.poly(u.x, u.y, 6, hr, (tNow * 2.2) % 360);
                    Draw.color(COL.gold2);
                    Draw.alpha(0.70);
                    Lines.stroke(1.0);
                    Lines.poly(u.x, u.y, 3, hr * 0.85, -(tNow * 3.0) % 360);
                } else if (mk.gen >= 2) {
                    // Crisp golden Mark chevron halo indicating recursive upgrade tier!
                    var sides = Math.min(6, mk.gen + 1);
                    Draw.color(mk.gen >= 4 ? COL.gold3 : COL.gold2);
                    Draw.alpha(0.45 + pulse * 0.25);
                    Lines.stroke(mk.gen >= 4 ? 1.5 : 1.1);
                    Lines.poly(u.x, u.y, sides, hr, (tNow * 1.4) % 360);
                }
            }));
        }

        // 4. Constructor Probe Holographic Weld Targets
        for (var uid in missionsByUid) {
            if (!Object.prototype.hasOwnProperty.call(missionsByUid, uid)) continue;
            var m = missionsByUid[uid];
            if (!m || m.weldProg <= 0) continue;
            if (Math.abs(m.wx - camX) > hw || Math.abs(m.wy - camY) > hh) continue;
            var wr = ((m.targetBlock && m.targetBlock.size) ? m.targetBlock.size : 3) * ts * 0.55;
            Draw.color(COL.gold2);
            Draw.alpha(0.75);
            Lines.stroke(1.5);
            Lines.square(m.wx, m.wy, wr, 0);
            Draw.color(COL.cyn3);
            Draw.alpha(0.95);
            Lines.stroke(2.0);
            Lines.arc(m.wx, m.wy, wr + 3.0, Math.min(1.0, m.weldProg));
        }

        // 5. Recursive Rewrite Shockwaves
        for (var wi = 0; wi < rewriteWaves.length; wi++) {
            var rw = rewriteWaves[wi];
            if (Math.abs(rw.x - camX) > hw + rw.radius || Math.abs(rw.y - camY) > hh + rw.radius) continue;
            Draw.color(COL.gold2);
            Draw.alpha(rw.alpha * 0.85);
            Lines.stroke(3.2 * rw.alpha);
            Lines.poly(rw.x, rw.y, 8, rw.radius, (tNow * 1.5) % 360);
            Draw.color(COL.cyn3);
            Draw.alpha(rw.alpha * 0.70);
            Lines.stroke(1.6 * rw.alpha);
            Lines.circle(rw.x, rw.y, rw.radius * 0.86);
        }

        // 6. Constructor Welding / Disassembly / Mk-III Arc Beams
        for (var bi = 0; bi < weldBeams.length; bi++) {
            var wb = weldBeams[bi];
            Draw.color(wb.gold ? COL.gold2 : COL.cyn2);
            Draw.alpha(wb.alpha * 0.85);
            Lines.stroke(1.8 * wb.alpha);
            Lines.line(wb.x1, wb.y1, wb.x2, wb.y2);
            Draw.color(COL.white);
            Draw.alpha(wb.alpha * 0.65);
            Lines.stroke(0.7 * wb.alpha);
            Lines.line(wb.x1, wb.y1, wb.x2, wb.y2);
        }

        // 7. Reverse-Engineering Telemetry Data Arcs
        for (var ti = 0; ti < telemetryArcs.length; ti++) {
            var ta = telemetryArcs[ti];
            Draw.color(COL.gold2);
            Draw.alpha(ta.alpha * 0.75);
            Lines.stroke(1.4 * ta.alpha);
            Lines.line(ta.x1, ta.y1, ta.x2, ta.y2);
            var px = ta.x1 + (ta.x2 - ta.x1) * (1.0 - ta.alpha);
            var py = ta.y1 + (ta.y2 - ta.y1) * (1.0 - ta.alpha);
            Draw.color(COL.cyn3);
            Draw.alpha(ta.alpha);
            Fill.square(px, py, 2.8, 45);
        }

        // 8. Modular Merge / Sub-Frame Split Tractor Flashes
        for (var ri = 0; ri < reconfigFlashes.length; ri++) {
            var rf = reconfigFlashes[ri];
            Draw.color(rf.isSplit ? COL.amb2 : COL.cyn3);
            Draw.alpha(rf.alpha * 0.90);
            Lines.stroke(2.0 * rf.alpha);
            for (var pi = 0; pi < rf.pts.length; pi++) {
                Lines.line(rf.x, rf.y, rf.pts[pi].x, rf.pts[pi].y);
            }
            Draw.color(COL.gold2);
            Draw.alpha(rf.alpha);
            Lines.poly(rf.x, rf.y, 6, 10 + (1.0 - rf.alpha) * 28, (tNow * 3.0) % 360);
        }

        // 9. Orbital Dyson Lance Converging Lock & Blazing Golden-White Beam!
        for (var si = 0; si < dysonStrikes.length; si++) {
            var ds = dysonStrikes[si];
            if (Math.abs(ds.x - camX) > hw + 180 || Math.abs(ds.y - camY) > hh + 180) continue;
            if (ds.state === "LOCK") {
                var frac = 1.0 - Math.max(0, ds.timer / Math.max(0.1, ds.maxTimer));
                var rad = 52 * (1.0 - frac * 0.65);
                Draw.color(COL.gold2);
                Draw.alpha(0.65 + pulse * 0.35);
                Lines.stroke(2.2);
                Lines.circle(ds.x, ds.y, rad);
                Lines.poly(ds.x, ds.y, 3, rad + 6, (tNow * 3.2) % 360);
                // Converging mirror lock beams from orbit!
                for (var b = 0; b < 3; b++) {
                    var ba = (b * Math.PI * 2 / 3) + frac * 1.4;
                    Lines.stroke(1.4);
                    Lines.line(ds.x + Math.cos(ba) * (140 * (1.0 - frac * 0.6)), ds.y + 260, ds.x, ds.y);
                }
            } else {
                // Blazing golden-white Dyson Lance!
                Draw.color(COL.gold1);
                Draw.alpha(0.45 + pulse * 0.25);
                Lines.stroke(20 + pulse * 5);
                Lines.line(ds.x + 18, ds.y + 340, ds.x, ds.y);
                Fill.circle(ds.x, ds.y, 30 + pulse * 8);
                Draw.color(COL.gold3);
                Draw.alpha(0.95);
                Lines.stroke(10 + pulse * 2);
                Lines.line(ds.x + 18, ds.y + 340, ds.x, ds.y);
                Fill.circle(ds.x, ds.y, 16 + pulse * 4);
                Draw.color(COL.white);
                Draw.alpha(1.0);
                Lines.stroke(4.5);
                Lines.line(ds.x + 18, ds.y + 340, ds.x, ds.y);
                Draw.color(COL.cyn3);
                Draw.alpha(0.85);
                Lines.stroke(2.0);
                Lines.poly(ds.x, ds.y, 8, 34 + pulse * 8, (tNow * 4.0) % 360);
            }
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (eDraw) {}
}

// =============================================================================
// SUMMARY, PERSISTENCE & RESET
// =============================================================================
function getVnSummary(team) {
    if (!team) return null;
    var vn = vnByTeam[String(team.id)];
    if (!vn) {
        return {
            gen: 1,
            mkTag: "Mk-I",
            compute: 0,
            computeRate: 0,
            nextComputeReq: 95,
            patchTag: "",
            blueprints: 0,
            latestBlueprint: "",
            synthActive: 0,
            dysonCharge: 0,
            rewrites: 0,
            retrofits: 0,
            daughterNexuses: 0,
            constructorBuilds: 0,
            synthClonesPrinted: 0,
            merges: 0,
            splits: 0,
            disasmTicks: 0,
            dysonBeams: 0,
            nanobotReplications: 0,
            archonPrints: 0,
            chronoTicks: 0,
            faradayPulses: totalFaradayPulses
        };
    }
    var pParts = [];
    for (var i = 0; i < PATCH_LIST.length; i++) {
        var pk = PATCH_LIST[i];
        var rk = vn.patches[pk] || 0;
        if (rk > 0) pParts.push(PATCH_SHORT[pk] + rk);
    }
    var latestBp = vn.unlockedBlueprints.length > 0
        ? vn.unlockedBlueprints[vn.unlockedBlueprints.length - 1].replace("restored-mind-", "")
        : "";
    return {
        gen: vn.gen,
        mkTag: "Mk-" + toRoman(vn.gen),
        compute: Math.round(vn.compute),
        computeRate: vn.computeRate,
        nextComputeReq: vn.nextComputeReq,
        patchTag: pParts.join(" "),
        blueprints: vn.unlockedBlueprints.length,
        latestBlueprint: latestBp,
        synthActive: countSynthUnitsForTeam(team),
        dysonCharge: Math.round(vn.dysonCharge),
        rewrites: vn.stats.rewrites,
        retrofits: vn.stats.retrofits,
        daughterNexuses: vn.stats.daughterNexuses,
        constructorBuilds: vn.stats.constructorBuilds,
        synthClonesPrinted: vn.stats.synthClonesPrinted,
        merges: vn.stats.merges,
        splits: vn.stats.splits,
        disasmTicks: vn.stats.disasmTicks,
        dysonBeams: vn.stats.dysonBeams,
        nanobotReplications: vn.stats.nanobotReplications || 0,
        archonPrints: vn.stats.archonPrints || 0,
        chronoTicks: vn.stats.chronoTicks || 0,
        faradayPulses: totalFaradayPulses
    };
}

function exportVnPersist() {
    var out = {};
    var hasAny = false;
    for (var tid in vnByTeam) {
        if (!Object.prototype.hasOwnProperty.call(vnByTeam, tid)) continue;
        var vn = vnByTeam[tid];
        out[tid] = {
            gen: vn.gen,
            compute: Math.round(vn.compute),
            nextComputeReq: vn.nextComputeReq,
            patches: vn.patches,
            unlockedBlueprints: vn.unlockedBlueprints,
            dysonCharge: Math.round(vn.dysonCharge),
            stats: vn.stats
        };
        hasAny = true;
    }
    return hasAny ? out : null;
}

function importVnPersist(data) {
    if (!data || typeof data !== "object") return;
    for (var tid in data) {
        if (!Object.prototype.hasOwnProperty.call(data, tid)) continue;
        var sv = data[tid];
        if (!sv) continue;
        var t = null;
        try { t = Team.get(parseInt(tid, 10)); } catch (eT) {}
        if (!t) continue;
        var vn = getVnState(t);
        vn.gen = Math.max(1, sv.gen || 1);
        vn.compute = sv.compute || 0;
        vn.nextComputeReq = sv.nextComputeReq || getNextComputeReq(vn.gen);
        if (sv.patches) vn.patches = sv.patches;
        if (sv.unlockedBlueprints) vn.unlockedBlueprints = sv.unlockedBlueprints;
        vn.dysonCharge = sv.dysonCharge || 0;
        if (sv.stats) vn.stats = sv.stats;
    }
}

function resetWorld() {
    vnByTeam = {};
    missionsByUid = {};
    unitMarks = {};
    buildMarks = {};
    rewriteWaves = [];
    weldBeams = [];
    telemetryArcs = [];
    reconfigFlashes = [];
    dysonStrikes = [];
    faradayRings = [];
    faradayTowers = [];
    hiveProgById = {};
    archonPrintByUid = {};
    faradayCdById = {};
    totalFaradayPulses = 0;
    vnLogicAccum = 0;
    vnDisasmAccum = 0;
    vnReconfigAccum = 0;
    vnMarkAccum = 0;
    vnRetrofitAccum = 0;
    vnChronoAccum = 0;
    vnHiveAccum = 0;
    vnFaradayAccum = 0;
}

module.exports = {
    updateFerroVn: updateFerroVn,
    drawFerroVnEffects: drawFerroVnEffects,
    getRecursiveMultipliers: getRecursiveMultipliers,
    addCompute: addCompute,
    stampUnitMark: stampUnitMark,
    recordEnemyTelemetry: recordEnemyTelemetry,
    triggerRecursiveRewrite: triggerRecursiveRewrite,
    getVnState: getVnState,
    disruptVnAt: disruptVnAt,
    getUrgentVnBanner: getUrgentVnBanner,
    getVnSummary: getVnSummary,
    exportVnPersist: exportVnPersist,
    importVnPersist: importVnPersist,
    resetWorld: resetWorld
};
