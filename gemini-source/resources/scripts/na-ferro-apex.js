// Project Restoration - Ferro-Swarm Apex Systems Engine (v2.11.1)
// Machine counterparts to every Biological Neoplasm Apex system — 100% unique industrial grey-goo mechanics:
// 1. Nano-Mesh Circuit Floor ("Ferro-Grid"): cyan hex circuit tiles buffing Ferro (+repair/overclock) & EM-dragging foes
// 2. 6-Axis Autonomous Firmware Adaptation: ARMOR, THERMAL, CRYO, FLAK, BREACH, SWARM (compiled by ferro-processor!)
// 3. Cybernetic Building Nano-Hijacking: rewrites enemy & Neoplasm structures into Ferro-Swarm counterparts
// 4. EMP Neural Override (Unit Cyber-Hijacking) + Nano-Worm Virus Sabotage (driven by ferro-hacker!)
// 5. Orbital Drop-Pod Strikes (launched by ferro-orbital-uplink with 4.5s crosshair telegraph!)
// 6. Subspace Phase Rifts (opened by ferro-phase-breacher with 6s hex countdown & counterable anchor!)
// 7. Emergency Escape Seed-Drones (shielded backup seed-drones when final Nexus falls!)
// Strictly ES5 / Rhino / Android 14+ safe (pre-cached Colors, zero hot-loop allocations).

var colonyMod = require("na-colony");
var creepMod = require("na-creep");
var audioMod = require("na-audio");
var config = require("na-config");

var COL = {
    ready: false,
    cyn0: null,
    cyn1: null,
    cyn2: null,
    cyn3: null,
    amb1: null,
    amb2: null,
    amb3: null,
    mint: null,
    red: null
};

var MAX_MESH_TILES = 480;
var meshByKey = {};      // packedXY -> { key, idx, cKey, x, y, wx, wy, teamId, team, phase }
var meshKeys = [];
var meshChunks = {};     // "cx,cy" -> [ ent, ... ]
var meshMaintCursor = 0;

// 6-Axis Autonomous Firmware Adaptation per Ferro team
// Axes: armor, thermal, cryo, flak, breach, swarm (each tier 0..3)
var firmwareByTeam = {}; // tid -> { xp: {..}, tier: {..}, totalTiers: 0 }
var AXES = ["armor", "thermal", "cryo", "flak", "breach", "swarm"];

// Building Nano-Hijacking state: buildId -> { build, x, y, prog, team, tx, ty, size }
var hackTargets = {};
var hackBeams = [];      // { x1, y1, x2, y2, alpha, isUnit }

// Unit Cyber-Hijacking state: unitId -> { unit, prog, team }
var unitOverrides = {};
var hijackedCountByTeam = {};

// Nano-Worm Virus on enemy buildings: buildId -> { build, team, life, pulseCd }
var wormTargets = {};

// Telegraphed Orbital Drop-Pod Strikes: { team, x, y, timer, maxTimer, stage, landed }
var orbitalDrops = [];
var dropStreaks = [];    // { x, y, alpha }

// Subspace Phase Rifts: { team, x, y, stage, state, timer, wavesLeft, waveCd, hp, maxHp }
var phaseRifts = [];

// Emergency Escape Seed-Drones: { team, unit, gx, gy, life, stage }
var escapeSeeds = [];
var seedSteerVec = null;

// Tactical Network Strike Wave state per team: tid -> { phase: "SYNC"|"SURGE"|"DEFEND", timer }
var strikeStateByTeam = {};

// UNIQUE MACHINE GIMMICKS (v2.11.0 - v2.12.0):
// A. Orbiting Ion Kill-Sats (powered by ferro-orbital-uplink!)
var killSats = [];           // { team, tid, x, y, state, timer, lockX, lockY, sweepAng, stage, tickCd }
// B. Phoenix Chassis Reconstruction (fallen T3+ Ferro mechs re-assemble on battlefield!)
var chassisCores = [];       // { team, tid, ut, x, y, hp, maxHp, prog, dur, isBoss }
var reconstructedUnitIds = {};
var bossChassisCdByTeam = {};
// C. Crackling EM Induction Static Arcs & Capacitor Tethers
var staticArcs = [];         // { x1, y1, x2, y2, alpha, kind } kind: 0=cyan EM, 1=mint Phoenix, 2=amber Titan
// D. Coolant / Geothermal Terrain Synergy per team
var terrainSynergyByTeam = {}; // tid -> { cryo, geo, label }
// E. Overseer Interceptor, Colossus Pulse, Wraith Blink & Volt Burst cooldowns
var unitAbilityCd = {};
// F. Phase-Blink & Interceptor Launch Flashes
var blinkFlashes = [];       // { x1, y1, x2, y2, alpha, isAmber }
// G. EW Jammer Spire Disruption Arcs & Reused Bullet Scrambler Cons
var jammerArcs = [];         // { x1, y1, x2, y2, alpha }
var curJamTeam = null;
var curJamX = 0;
var curJamY = 0;
var curJamTid = "";
var curJamLeft = 0;
var cachedJammerBulletCons = null;
// H. LIDAR Target Designator Locks & Player Manual Ping Strike Beacons
var lidarLocksByTeam = {};   // tid -> { build, x, y, tx, ty, spireX, spireY }
var manualStrikeByTeam = {}; // tid -> { x, y, tx, ty, timer, maxTimer }

// Telemetry counters for HUD & testing
var statsByTeam = {};    // tid -> counters

var meshSpreadAccum = 0;
var meshUnitAccum = 0;
var hackAccum = 0;
var specialAccum = 0;
var carrierAccum = 0;
var terrainAccum = 0;
var firmwareAccum = 0;
var jammerTickAccum = 0;
var jammerBulletAccum = 0;
var lidarAccum = 0;
var hooksBound = false;
var cachedFRefs = null;
var cachedBurnStatus = null;
var cachedMeltStatus = null;
var cachedFreezeStatus = null;
var cachedWetStatus = null;
var cachedStatusesLoaded = false;

function ensureExtraStatuses() {
    if (cachedStatusesLoaded) return;
    cachedStatusesLoaded = true;
    try { cachedBurnStatus = Vars.content.statusEffect("burning"); } catch (e1) {}
    try { cachedMeltStatus = Vars.content.statusEffect("melting"); } catch (e2) {}
    try { cachedFreezeStatus = Vars.content.statusEffect("freezing"); } catch (e3) {}
    try { cachedWetStatus = Vars.content.statusEffect("wet"); } catch (e4) {}
}

function ensureColors() {
    if (COL.ready || typeof Color === "undefined") return;
    try {
        COL.cyn0 = Color.valueOf("1b5978");
        COL.cyn1 = Color.valueOf("2c8db5");
        COL.cyn2 = Color.valueOf("5ce1ff");
        COL.cyn3 = Color.valueOf("ccf8ff");
        COL.amb1 = Color.valueOf("d9731e");
        COL.amb2 = Color.valueOf("ffaa3b");
        COL.amb3 = Color.valueOf("ffe8a3");
        COL.mint = Color.valueOf("6dffb3");
        COL.red  = Color.valueOf("ff5b6e");
        COL.ready = true;
    } catch (e) {}
}

function showAlert(msg) {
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

function getTeamStats(tid) {
    var s = statsByTeam[tid];
    if (!s) {
        s = {
            bHacks: 0, uHacks: 0, drops: 0, rifts: 0, worms: 0, seeds: 0,
            satBeams: 0, phoenixRevives: 0, staticArcs: 0, interceptors: 0,
            voltBursts: 0, wraithBlinks: 0, tachyonStrikes: 0, jammedTurrets: 0,
            jammedShots: 0, lidarLocks: 0, fwActions: 0
        };
        statsByTeam[tid] = s;
    }
    return s;
}

function packXY(tx, ty) {
    return (tx << 14) | (ty & 0x3FFF);
}

// =============================================================================
// 1. 6-AXIS AUTONOMOUS FIRMWARE ADAPTATION (Machine Counterpart to True Evolution)
// =============================================================================
function ensureFirmware(team) {
    if (!team) return null;
    var tid = String(team.id);
    var fw = firmwareByTeam[tid];
    if (!fw) {
        fw = {
            xp:   { armor: 0, thermal: 0, cryo: 0, flak: 0, breach: 0, swarm: 0 },
            tier: { armor: 0, thermal: 0, cryo: 0, flak: 0, breach: 0, swarm: 0 },
            totalTiers: 0
        };
        firmwareByTeam[tid] = fw;
    }
    return fw;
}

function recordFirmwarePressure(team, axis, amount, procCount) {
    if (!team || !axis || amount <= 0) return;
    var fw = ensureFirmware(team);
    if (!fw || typeof fw.xp[axis] !== "number") return;
    var curTier = fw.tier[axis] || 0;
    if (curTier >= 3) return;
    var mult = 1.0 + Math.min(2.0, (procCount || 0) * 0.55);
    fw.xp[axis] += amount * mult;
    var req = (curTier === 0) ? 75 : (curTier === 1 ? 180 : 320);
    if (fw.xp[axis] >= req) {
        fw.xp[axis] -= req;
        fw.tier[axis] = curTier + 1;
        fw.totalTiers++;
        showAlert("[#5ce1ff]FERRO FIRMWARE COMPILED: " + axis.toUpperCase() + " v" + fw.tier[axis] + ".0[]");
    }
}

function getFirmwareTier(team, axis) {
    if (!team) return 0;
    var fw = firmwareByTeam[String(team.id)];
    return (fw && fw.tier && fw.tier[axis]) ? fw.tier[axis] : 0;
}

function buildFirmwareTag(fw) {
    if (!fw || !fw.tier) return "";
    var codes = [
        ["A", fw.tier.armor || 0],
        ["T", fw.tier.thermal || 0],
        ["C", fw.tier.cryo || 0],
        ["F", fw.tier.flak || 0],
        ["B", fw.tier.breach || 0],
        ["S", fw.tier.swarm || 0]
    ];
    var parts = [];
    for (var i = 0; i < codes.length; i++) {
        if (codes[i][1] > 0) parts.push(codes[i][0] + codes[i][1]);
    }
    return parts.join(" ");
}

function getFirmwareBonus(team) {
    var fw = team ? firmwareByTeam[String(team.id)] : null;
    if (!fw) {
        return {
            spawnShield: 0, printMult: 1.0, salvageMult: 1.0, shieldRegenMult: 1.0,
            hackSpeedMult: 1.0, siegeBias: 0, airBias: 0,
            armorTier: 0, thermalTier: 0, cryoTier: 0, flakTier: 0, breachTier: 0, swarmTier: 0,
            totalTiers: 0, fwTag: ""
        };
    }
    var aT = fw.tier.armor || 0;
    var tT = fw.tier.thermal || 0;
    var cT = fw.tier.cryo || 0;
    var fT = fw.tier.flak || 0;
    var bT = fw.tier.breach || 0;
    var sT = fw.tier.swarm || 0;
    return {
        spawnShield: aT * 95,
        printMult: 1.0 + sT * 0.09,
        salvageMult: 1.0 + sT * 0.10,
        shieldRegenMult: 1.0 + cT * 0.15,
        hackSpeedMult: 1.0 + bT * 0.16,
        siegeBias: bT * 0.08,
        airBias: fT * 0.08,
        armorTier: aT,
        thermalTier: tT,
        cryoTier: cT,
        flakTier: fT,
        breachTier: bT,
        swarmTier: sT,
        totalTiers: fw.totalTiers || 0,
        fwTag: buildFirmwareTag(fw)
    };
}

function updateFirmwareCombatEffects(teamSwarms, fRefs, isFerroUnitFn) {
    if (!Groups || !Groups.unit) return;
    ensureExtraStatuses();
    Groups.unit.each(cons(function(u) {
        if (!u || u.dead || !u.team || !isFerroUnitFn(u.type)) return;
        var tid = String(u.team.id);
        var fw = firmwareByTeam[tid];
        if (!fw || !fw.tier || fw.totalTiers <= 0) return;

        var aT = fw.tier.armor || 0;
        var tT = fw.tier.thermal || 0;
        var cT = fw.tier.cryo || 0;
        var fT = fw.tier.flak || 0;
        var bT = fw.tier.breach || 0;
        var didAct = false;

        // ARMOR: nanite hull plating repair
        if (aT > 0 && u.health < u.maxHealth) {
            u.heal(Math.min(u.maxHealth * 0.025, 10 * aT));
            didAct = true;
        }
        // THERMAL: active Thermal Sink extinguishes burning/melting & repairs scorch damage!
        if (tT > 0) {
            var hot = false;
            try {
                if (cachedBurnStatus && u.hasEffect && u.hasEffect(cachedBurnStatus)) {
                    u.unapply(cachedBurnStatus);
                    hot = true;
                }
                if (cachedMeltStatus && u.hasEffect && u.hasEffect(cachedMeltStatus)) {
                    u.unapply(cachedMeltStatus);
                    hot = true;
                }
            } catch (eTh) {}
            if (hot) {
                u.heal(16 * tT);
                if (typeof u.shield === "number") u.shield = Math.min(u.maxHealth * 0.35, u.shield + 28 * tT);
                didAct = true;
            }
        }
        // CRYO: active Cryo-Antifreeze purges freezing/wet & boosts personal capacitor shield regen!
        if (cT > 0) {
            try {
                if (cachedFreezeStatus && u.hasEffect && u.hasEffect(cachedFreezeStatus)) u.unapply(cachedFreezeStatus);
                if (cachedWetStatus && u.hasEffect && u.hasEffect(cachedWetStatus)) u.unapply(cachedWetStatus);
            } catch (eCr) {}
            if (typeof u.shield === "number" && u.shield < u.maxHealth * 0.30) {
                u.shield = Math.min(u.maxHealth * 0.30, u.shield + 18 * cT);
                didAct = true;
            }
        }
        // FLAK: AA tracking burst against nearby enemy aircraft!
        if (fT > 0 && (u.type === fRefs.mite || u.type === fRefs.aegis || u.type === fRefs.overseer || u.type === fRefs.prism)) {
            if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
                var hitAir = false;
                Units.nearbyEnemies(u.team, u.x - 190, u.y - 190, 380, 380, cons(function(eu) {
                    if (hitAir || !eu || eu.dead) return;
                    if (!(eu.isFlying && eu.isFlying())) return;
                    eu.damage(18 * fT);
                    if (fRefs.overclock && u.apply) u.apply(fRefs.overclock, 65 + fT * 20);
                    if (staticArcs.length < 28) {
                        staticArcs.push({ x1: u.x, y1: u.y, x2: eu.x, y2: eu.y, alpha: 0.85, kind: 0 });
                    }
                    hitAir = true;
                    didAct = true;
                }));
            }
        }
        // BREACH: shield-shred pulse on heavy siege units!
        if (bT > 0 && (u.type === fRefs.harvester || u.type === fRefs.reaper || u.type === fRefs.tachyon || u.type === fRefs.colossus)) {
            if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
                var shred = false;
                Units.nearbyEnemies(u.team, u.x - 210, u.y - 210, 420, 420, cons(function(eu2) {
                    if (shred || !eu2 || eu2.dead) return;
                    if (typeof eu2.shield === "number" && eu2.shield > 10) {
                        eu2.shield = Math.max(0, eu2.shield - 32 * bT);
                        shred = true;
                        didAct = true;
                    }
                }));
            }
        }
        if (didAct) getTeamStats(tid).fwActions++;
    }));
}

// =============================================================================
// 2. NANO-MESH CIRCUIT FLOOR ("FERRO-GRID" — Machine Counterpart to Vascular Creep)
// =============================================================================
function addMeshTile(tx, ty, team) {
    if (!Vars.world || !team) return false;
    var t = Vars.world.tile(tx, ty);
    if (!t || t.solid()) return false;
    try {
        if (t.floor() && typeof t.floor().isDeep === "function" && t.floor().isDeep()) return false;
    } catch (eD) {}
    var key = packXY(tx, ty);
    var cur = meshByKey[key];
    if (cur) {
        cur.team = team;
        cur.teamId = String(team.id);
        return false;
    }
    if (meshKeys.length >= MAX_MESH_TILES) return false;

    // Scrub biological Neoplasm Creep wherever Ferro Nano-Mesh spreads!
    try {
        if (creepMod && typeof creepMod.scrubCreepRadius === "function") {
            creepMod.scrubCreepRadius(tx * Vars.tilesize, ty * Vars.tilesize, 14, team, false);
        }
    } catch (eSc) {}

    var cKey = (tx >> 4) + "," + (ty >> 4);
    var bucket = meshChunks[cKey];
    if (!bucket) {
        bucket = [];
        meshChunks[cKey] = bucket;
    }
    var ent = {
        key: key,
        idx: meshKeys.length,
        cKey: cKey,
        x: tx,
        y: ty,
        wx: tx * Vars.tilesize,
        wy: ty * Vars.tilesize,
        teamId: String(team.id),
        team: team,
        phase: (tx * 7 + ty * 13) & 31
    };
    meshByKey[key] = ent;
    meshKeys.push(key);
    bucket.push(ent);
    return true;
}

function removeMeshEnt(ent) {
    if (!ent) return;
    delete meshByKey[ent.key];
    var idx = ent.idx;
    var last = meshKeys.pop();
    if (idx < meshKeys.length) {
        meshKeys[idx] = last;
        var moved = meshByKey[last];
        if (moved) moved.idx = idx;
    }
    var bucket = meshChunks[ent.cKey];
    if (bucket) {
        for (var i = 0; i < bucket.length; i++) {
            if (bucket[i] === ent) {
                bucket.splice(i, 1);
                break;
            }
        }
        if (bucket.length === 0) delete meshChunks[ent.cKey];
    }
}

function updateNanoMesh(teamSwarms, fRefs, isFerroBlockFn, isFerroUnitFn) {
    if (!Vars.world) return;
    var ts = Vars.tilesize;

    // 1. Spread Nano-Mesh tiles rapidly around Ferro Nexuses, Cables & Factories!
    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (!sw || sw.nexuses.length === 0) continue;
        var stg = sw.stage || 1;
        var seedBudget = (stg <= 1) ? 4 : (stg === 2 ? 10 : 16);
        var anchors = [];
        for (var n = 0; n < sw.nexuses.length; n++) anchors.push(sw.nexuses[n]);
        if (stg >= 2) {
            var cStride = Math.max(1, Math.floor(sw.cables.length / 12));
            for (var c = 0; c < sw.cables.length; c += cStride) anchors.push(sw.cables[c]);
            for (var p = 0; p < sw.printers.length; p++) anchors.push(sw.printers[p]);
            for (var s = 0; s < sw.smelters.length; s++) anchors.push(sw.smelters[s]);
        }
        var rad = (stg <= 1) ? 2 : (stg === 2 ? 3 : 4);
        for (var a = 0; a < seedBudget && anchors.length > 0 && meshKeys.length < MAX_MESH_TILES; a++) {
            var anc = anchors[Math.floor(Math.random() * anchors.length)];
            if (!anc || anc.dead || !anc.tile) continue;
            var dx = Math.floor(Math.random() * (rad * 2 + 1)) - rad;
            var dy = Math.floor(Math.random() * (rad * 2 + 1)) - rad;
            if (dx * dx + dy * dy > rad * rad + 1) continue;
            addMeshTile(anc.tile.x + dx, anc.tile.y + dy, sw.team);
        }
    }

    // 2. Maintenance: wither orphaned Nano-Mesh tiles whose Ferro anchors were destroyed!
    var checked = 0;
    var batch = Math.min(24, meshKeys.length);
    while (checked < batch && meshKeys.length > 0) {
        if (meshMaintCursor >= meshKeys.length) meshMaintCursor = 0;
        var k = meshKeys[meshMaintCursor];
        var ent = meshByKey[k];
        checked++;
        if (!ent) { meshMaintCursor++; continue; }
        var hasAnchor = false;
        for (var oy = -4; oy <= 4 && !hasAnchor; oy += 2) {
            for (var ox = -4; ox <= 4 && !hasAnchor; ox += 2) {
                var nt = Vars.world.tile(ent.x + ox, ent.y + oy);
                if (nt && nt.build && !nt.build.dead && nt.build.team === ent.team && isFerroBlockFn(nt.build.block)) {
                    hasAnchor = true;
                }
            }
        }
        if (!hasAnchor) {
            removeMeshEnt(ent);
        } else {
            meshMaintCursor++;
        }
    }

    // 3. Apply Nano-Mesh Magnetic Rail-Accelerator buffs & Chain-Static EM Induction Arcs!
    if (meshKeys.length === 0 || !Groups || !Groups.unit) return;
    var meshFoesByTeam = {};
    Groups.unit.each(cons(function(u) {
        if (!u || u.dead || !u.team) return;
        var tx = Math.floor(u.x / ts);
        var ty = Math.floor(u.y / ts);
        var me = meshByKey[packXY(tx, ty)];
        if (!me) return;
        if (u.team === me.team) {
            // Magnetic Rail-Accelerator: nanite hull repair + Overclock + capacitor trickle!
            if (isFerroUnitFn(u.type)) {
                if (u.health < u.maxHealth) u.heal(Math.min(34, u.maxHealth * 0.032));
                if (fRefs.overclock && u.apply) u.apply(fRefs.overclock, 65);
            }
        } else {
            var isFly = (u.isFlying && u.isFlying());
            if (!isFly) {
                u.damage(12);
                if (fRefs.shocked && u.apply) u.apply(fRefs.shocked, 80);
            }
            var mTid = me.teamId;
            if (!meshFoesByTeam[mTid]) meshFoesByTeam[mTid] = [];
            if (meshFoesByTeam[mTid].length < 18) meshFoesByTeam[mTid].push(u);
        }
    }));

    // Chain-Static EM Induction Arcs: clustered enemies over Ferro-Grid arc cyan lightning between each other!
    for (var fTid in meshFoesByTeam) {
        if (!Object.prototype.hasOwnProperty.call(meshFoesByTeam, fTid)) continue;
        var foes = meshFoesByTeam[fTid];
        if (!foes || foes.length < 2) continue;
        var swM = teamSwarms[fTid];
        var arcDmg = 22 + ((swM && swM.stage) ? swM.stage * 6 : 6);
        var arcsFired = 0;
        for (var i = 0; i < foes.length && arcsFired < 6; i++) {
            var a = foes[i];
            if (!a || a.dead) continue;
            for (var j = i + 1; j < foes.length && arcsFired < 6; j++) {
                var b = foes[j];
                if (!b || b.dead) continue;
                var dx = b.x - a.x;
                var dy = b.y - a.y;
                if (dx * dx + dy * dy <= 112 * 112) {
                    try {
                        a.damage(arcDmg);
                        b.damage(arcDmg);
                        if (fRefs.shocked) {
                            if (a.apply) a.apply(fRefs.shocked, 95);
                            if (b.apply) b.apply(fRefs.shocked, 95);
                        }
                        if (staticArcs.length < 28) {
                            staticArcs.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, alpha: 1.0, kind: 0 });
                        }
                        getTeamStats(fTid).staticArcs++;
                        arcsFired++;
                        break;
                    } catch (eArc) {}
                }
            }
        }
    }
}

// =============================================================================
// 3. CYBERNETIC BUILDING NANO-HIJACKING (Machine Counterpart to na-assimilate.js)
// =============================================================================
function pickFerroReplacement(enemyBlk, fRefs, stg) {
    if (!enemyBlk) return null;
    var nm = String(enemyBlk.name || "").toLowerCase();
    // Never directly hijack CoreBlocks or Cardius Hearts (combat must destroy HQ fairly!)
    if (nm.indexOf("core-") >= 0 || nm.indexOf("cardius") >= 0 || nm.indexOf("ferro-") >= 0) return null;
    if (enemyBlk.flags && typeof BlockFlag !== "undefined") {
        try { if (enemyBlk.flags.contains(BlockFlag.core)) return null; } catch (eF) {}
    }
    var sz = enemyBlk.size || 1;
    if (sz === 1) {
        if (nm.indexOf("cord") >= 0 || nm.indexOf("duct") >= 0 || nm.indexOf("conveyor") >= 0) return fRefs.cable;
        return null;
    }
    if ((typeof Turret !== "undefined" && enemyBlk instanceof Turret) || nm.indexOf("turret") >= 0 || nm.indexOf("lance") >= 0 ||
        nm.indexOf("spitter") >= 0 || nm.indexOf("sprayer") >= 0 || nm.indexOf("howitzer") >= 0 ||
        nm.indexOf("polyp") >= 0 || nm.indexOf("snare") >= 0 || nm.indexOf("maw") >= 0) {
        if (sz >= 3 && stg >= 3 && fRefs.ionCannon) return fRefs.ionCannon;
        return (Math.random() < 0.5 && fRefs.teslaPylon) ? fRefs.teslaPylon : fRefs.railTurret;
    }
    if (nm.indexOf("drill") >= 0 || nm.indexOf("bore") >= 0 || nm.indexOf("pump") >= 0) {
        return fRefs.extractor;
    }
    if (nm.indexOf("pod") >= 0 || nm.indexOf("spawner") >= 0 || nm.indexOf("fabricator") >= 0 || nm.indexOf("assembler") >= 0) {
        if (sz >= 3) {
            if (stg >= 3 && fRefs.foundry && Math.random() < 0.35) return fRefs.foundry;
            if (fRefs.airHangar && Math.random() < 0.5) return fRefs.airHangar;
            return fRefs.siegeWorks || fRefs.printer;
        }
        return fRefs.railTurret;
    }
    if (nm.indexOf("reactor") >= 0 || nm.indexOf("generator") >= 0 || nm.indexOf("fermenter") >= 0) {
        return (sz >= 3 && fRefs.overclockCore) ? fRefs.overclockCore : fRefs.teslaPylon;
    }
    if (nm.indexOf("wall") >= 0 || nm.indexOf("bastion") >= 0 || nm.indexOf("carapace") >= 0) {
        return (sz === 2 && fRefs.wall) ? fRefs.wall : null;
    }
    if (sz >= 3 && (nm.indexOf("smelt") >= 0 || nm.indexOf("furnace") >= 0 || nm.indexOf("oxide") >= 0 || nm.indexOf("digestor") >= 0 || nm.indexOf("calcifier") >= 0)) {
        return (Math.random() < 0.5 && fRefs.smelter) ? fRefs.smelter : fRefs.processor;
    }
    if (sz >= 3 && (nm.indexOf("storage") >= 0 || nm.indexOf("vault") >= 0 || nm.indexOf("container") >= 0)) {
        return fRefs.matterVault || fRefs.printer;
    }
    return null;
}

function updateNanoHijacking(dtSec, teamSwarms, fRefs, isFerroBlockFn, placeFerroBlockFn) {
    if (!config.assimilateEnabled()) return;
    if (!Groups || !Groups.build) return;
    var activeKeys = {};

    // Collect active Ferro hijackers (Stage 2+ Harvesters, Hackers, and frontline cables)
    var agentsByTeam = {};
    if (Groups.unit) {
        Groups.unit.each(cons(function(u) {
            if (!u || u.dead || !u.team) return;
            if (u.type !== fRefs.harvester && u.type !== fRefs.hacker) return;
            var tid = String(u.team.id);
            if (!agentsByTeam[tid]) agentsByTeam[tid] = [];
            agentsByTeam[tid].push({ x: u.x, y: u.y, power: (u.type === fRefs.hacker ? 0.16 : 0.10), isHacker: u.type === fRefs.hacker });
        }));
    }

    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (!sw || sw.nexuses.length === 0 || sw.stage < 2) continue;
        var agents = agentsByTeam[tid] || [];
        var procBonus = 1.0 + Math.min(0.75, (sw.processors ? sw.processors.length : 0) * 0.25);
        var fwHackMult = getFirmwareBonus(sw.team).hackSpeedMult || 1.0;

        // Include up to 8 frontline cables as passive grey-goo subverters
        var cList = sw.cables || [];
        var cStep = Math.max(1, Math.floor(cList.length / 8));
        for (var ci = 0; ci < cList.length; ci += cStep) {
            var cb = cList[ci];
            if (cb && !cb.dead) agents.push({ x: cb.x, y: cb.y, power: 0.07, isHacker: false });
        }
        if (agents.length === 0) continue;

        var scanned = 0;
        for (var ai = 0; ai < agents.length && scanned < 14; ai++) {
            var ag = agents[ai];
            var tx0 = Math.floor(ag.x / Vars.tilesize);
            var ty0 = Math.floor(ag.y / Vars.tilesize);
            var foundB = null;
            for (var oy = -6; oy <= 6 && !foundB; oy += 2) {
                for (var ox = -6; ox <= 6 && !foundB; ox += 2) {
                    var t = Vars.world.tile(tx0 + ox, ty0 + oy);
                    if (!t || !t.build || t.build.dead || t.build.team === sw.team) continue;
                    if (isFerroBlockFn(t.build.block)) continue;
                    var rep = pickFerroReplacement(t.build.block, fRefs, sw.stage);
                    if (rep) foundB = { b: t.build, rep: rep };
                }
            }
            if (!foundB) continue;
            scanned++;
            var tb = foundB.b;
            var bid = String(tb.id);
            activeKeys[bid] = true;
            var ht = hackTargets[bid];
            if (!ht || ht.team !== sw.team) {
                ht = { build: tb, rep: foundB.rep, x: tb.x, y: tb.y, tx: tb.tile.x, ty: tb.tile.y, size: tb.block.size || 2, prog: 0, team: sw.team };
                hackTargets[bid] = ht;
            }
            var hpFactor = 1.0 + (1.0 - Math.max(0.1, tb.health / Math.max(1, tb.maxHealth))) * 0.70;
            ht.prog += ag.power * procBonus * fwHackMult * hpFactor * dtSec;
            if (hackBeams.length < 24) {
                hackBeams.push({ x1: ag.x, y1: ag.y, x2: tb.x, y2: tb.y, alpha: 0.95, isUnit: false });
            }

            // Ferro-Hacker also injects a Nano-Worm Virus on enemy buildings!
            if (ag.isHacker && !wormTargets[bid] && tb.block.size >= 2) {
                wormTargets[bid] = { build: tb, team: sw.team, life: 12.0, pulseCd: 2.0 };
                getTeamStats(tid).worms++;
            }

            if (ht.prog >= 1.0) {
                delete hackTargets[bid];
                var rBlk = ht.rep;
                if (rBlk && tb.tile) {
                    try {
                        var tcx = tb.tile.x;
                        var tcy = tb.tile.y;
                        colonyMod.removeTileNet(tb.tile);
                        if (placeFerroBlockFn(rBlk, sw.team, tcx, tcy, Math.floor(ag.x / Vars.tilesize), Math.floor(ag.y / Vars.tilesize))) {
                            getTeamStats(tid).bHacks++;
                            recordFirmwarePressure(sw.team, "breach", 12, sw.processors ? sw.processors.length : 0);
                        }
                    } catch (eHij) {}
                }
            }
        }
    }

    // Decay untouched hack targets cleanly so defenders can stop hijacks!
    for (var hk in hackTargets) {
        if (!Object.prototype.hasOwnProperty.call(hackTargets, hk)) continue;
        var h = hackTargets[hk];
        if (!h || !h.build || h.build.dead) {
            delete hackTargets[hk];
            continue;
        }
        if (!activeKeys[hk]) {
            h.prog -= 0.08 * dtSec;
            if (h.prog <= 0) delete hackTargets[hk];
        }
    }

    // Tick active Nano-Worm Viruses on infected enemy structures!
    for (var wk in wormTargets) {
        if (!Object.prototype.hasOwnProperty.call(wormTargets, wk)) continue;
        var wt = wormTargets[wk];
        if (!wt || !wt.build || wt.build.dead) {
            delete wormTargets[wk];
            continue;
        }
        wt.life -= dtSec;
        wt.pulseCd -= dtSec;
        if (wt.life <= 0) {
            delete wormTargets[wk];
            continue;
        }
        if (wt.pulseCd <= 0) {
            wt.pulseCd = 2.4;
            try {
                wt.build.damage(38);
                if (hackTargets[wk]) hackTargets[wk].prog += 0.16;
                if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
                    Units.nearbyEnemies(wt.team, wt.build.x - 88, wt.build.y - 88, 176, 176, cons(function(eu) {
                        if (!eu || eu.dead) return;
                        eu.damage(26);
                        if (fRefs.shocked && eu.apply) eu.apply(fRefs.shocked, 120);
                    }));
                }
            } catch (eWm) {}
        }
    }
}

// =============================================================================
// 4. EMP NEURAL OVERRIDE — UNIT CYBER-HIJACKING (Counterpart to na-unit-infect.js)
// =============================================================================
function updateUnitCyberHijacking(dtSec, teamSwarms, fRefs, isFerroUnitFn) {
    if (!fRefs.hacker || !Groups || !Groups.unit) return;
    var activeIds = {};

    var hackers = [];
    Groups.unit.each(cons(function(u) {
        if (u && !u.dead && u.type === fRefs.hacker && u.team) hackers.push(u);
    }));

    for (var hi = 0; hi < hackers.length; hi++) {
        var hk = hackers[hi];
        var tid = String(hk.team.id);
        var sw = teamSwarms[tid];
        if (!sw) continue;
        var procBonus = 1.0 + Math.min(0.75, (sw.processors ? sw.processors.length : 0) * 0.25);

        // Find nearest enemy non-boss unit within 148px
        var prey = null;
        var bestD2 = 148 * 148;
        if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
            Units.nearbyEnemies(hk.team, hk.x - 148, hk.y - 148, 296, 296, cons(function(eu) {
                if (!eu || eu.dead || !eu.type) return;
                if (isFerroUnitFn(eu.type)) return;
                if ((eu.maxHealth || 0) > 13000) return; // Don't insta-hijack T5 titans
                var dx = eu.x - hk.x;
                var dy = eu.y - hk.y;
                var d2 = dx * dx + dy * dy;
                if (d2 < bestD2) {
                    bestD2 = d2;
                    prey = eu;
                }
            }));
        }
        if (!prey) continue;
        var uid = String(prey.id);
        activeIds[uid] = true;
        var ov = unitOverrides[uid];
        if (!ov || ov.team !== hk.team) {
            ov = { unit: prey, prog: 0, team: hk.team };
            unitOverrides[uid] = ov;
        }
        var resist = (prey.maxHealth <= 500) ? 1.0 : (prey.maxHealth <= 1800 ? 0.62 : (prey.maxHealth <= 4500 ? 0.38 : 0.22));
        var hpVuln = 1.0 + (1.0 - Math.max(0.1, prey.health / Math.max(1, prey.maxHealth))) * 0.75;
        ov.prog += 0.19 * resist * hpVuln * procBonus * dtSec;
        if (hackBeams.length < 24) {
            hackBeams.push({ x1: hk.x, y1: hk.y, x2: prey.x, y2: prey.y, alpha: 0.95, isUnit: true });
        }

        if (ov.prog >= 1.0) {
            delete unitOverrides[uid];
            var uNm = String(prey.type.name || "");
            var isBio = colonyMod.isNeoplasmBioUnitName && colonyMod.isNeoplasmBioUnitName(uNm);
            var hCnt = hijackedCountByTeam[tid] || 0;
            try {
                if (isBio || hCnt >= 8) {
                    // Biological Neoplasm units cannot run Ferro firmware -> EMP fry into Salvage + 1 Ferro-Mite (if under cap)!
                    var px = prey.x;
                    var py = prey.y;
                    prey.damage(Math.min(prey.maxHealth, 650));
                    sw.salvage = Math.min(sw.salvageCap || 600, (sw.salvage || 0) + 22);
                    var teamUnits = (hk.team.data && hk.team.data().unitCount) ? hk.team.data().unitCount : 0;
                    if (prey.dead && fRefs.mite && teamUnits < 28) {
                        fRefs.mite.spawn(hk.team, px, py);
                    }
                    getTeamStats(tid).uHacks++;
                } else {
                    // Mechanical / Erekir / Serpulo unit -> direct Cyber-Hijack to Ferro-Swarm allegiance!
                    prey.team = hk.team;
                    try {
                        if (prey.type && prey.type.aiController && typeof prey.controller === "function") {
                            var curCtrl = prey.controller();
                            if (!curCtrl || (typeof CommandAI !== "undefined" && curCtrl instanceof CommandAI)) {
                                var newAi = prey.type.aiController.get();
                                if (newAi) prey.controller(newAi);
                            }
                        }
                    } catch (eHijAi) {}
                    if (typeof prey.shield === "number") prey.shield = Math.max(prey.shield, 260);
                    if (fRefs.overclock && prey.apply) prey.apply(fRefs.overclock, 200);
                    hijackedCountByTeam[tid] = hCnt + 1;
                    getTeamStats(tid).uHacks++;
                    showAlert("[#5ce1ff]CYBER-OVERRIDE: Ferro-Hacker hijacked enemy " + (prey.type.localizedName || prey.type.name) + "![]");
                }
            } catch (eOv) {}
        }
    }

    for (var uk in unitOverrides) {
        if (!Object.prototype.hasOwnProperty.call(unitOverrides, uk)) continue;
        var uo = unitOverrides[uk];
        if (!uo || !uo.unit || uo.unit.dead) {
            delete unitOverrides[uk];
            continue;
        }
        if (!activeIds[uk]) {
            uo.prog -= 0.08 * dtSec;
            if (uo.prog <= 0) delete unitOverrides[uk];
        }
    }
}

// =============================================================================
// 5. ORBITAL DROP-POD STRIKES (ferro-orbital-uplink -> Counterpart to na-droppods.js)
// 6. SUBSPACE PHASE RIFTS (ferro-phase-breacher -> Counterpart to na-rift-counter.js)
// 7. EMERGENCY ESCAPE SEED-DRONES (Counterpart to na-metastasis.js)
// =============================================================================
function triggerEscapeSeedDrones(sw, lastX, lastY, fRefs) {
    if (!sw || !fRefs.drone || sw.stage < 2 || !Vars.world) return;
    var tid = String(sw.team.id);
    var w = Vars.world.unitWidth();
    var h = Vars.world.unitHeight();
    for (var i = 0; i < 2; i++) {
        var ang = Math.random() * Math.PI * 2;
        var dist = 200 + Math.random() * 140;
        var gx = Math.max(64, Math.min(w - 64, lastX + Math.cos(ang) * dist));
        var gy = Math.max(64, Math.min(h - 64, lastY + Math.sin(ang) * dist));
        try {
            var sd = fRefs.drone.spawn(sw.team, lastX + (i === 0 ? 12 : -12), lastY);
            if (sd) {
                if (typeof sd.shield === "number") sd.shield = 460;
                escapeSeeds.push({ team: sw.team, unit: sd, gx: gx, gy: gy, life: 12.0, stage: sw.stage });
                getTeamStats(tid).seeds++;
            }
        } catch (eSd) {}
    }
    showAlert("[#5ce1ff]CLOUD-SEED PROTOCOL: Shielded Ferro Escape Seed-Drones ejected! Intercept before reconstruction![]");
}

function updateSpecialOperations(dtSec, teamSwarms, fRefs, findEnemyFn, placeFerroBlockFn) {
    if (!Vars.world) return;
    var ts = Vars.tilesize;

    // A. Launch new Orbital Drop-Pod Strikes & Subspace Phase Rifts from Stage 3+ structures!
    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (!sw || sw.nexuses.length === 0 || sw.stage < 3) continue;
        var hub = sw.nexuses[0];
        if (!hub || hub.dead || !hub.tile) continue;

        // Tactical Network Strike Wave cycle (SYNC 8s -> SURGE 26s)
        var stw = strikeStateByTeam[tid];
        if (!stw) {
            stw = { phase: "SYNC", timer: 8.0 };
            strikeStateByTeam[tid] = stw;
        }
        stw.timer -= dtSec;
        if (stw.timer <= 0) {
            if (stw.phase === "SYNC") {
                stw.phase = "SURGE";
                stw.timer = 26.0;
                // Overclock buff on Surge start
                if (fRefs.overclock && Groups && Groups.unit) {
                    Groups.unit.each(cons(function(u) {
                        if (u && !u.dead && u.team === sw.team) {
                            if (u.apply) u.apply(fRefs.overclock, 180);
                        }
                    }));
                }
            } else {
                stw.phase = "SYNC";
                stw.timer = 8.0;
            }
        }

        // Priority strike target: Player Ping Strike > LIDAR Designator Lock > nearest enemy objective
        var prio = getPriorityTargetForTeam(sw.team);

        // Charge Orbital Drop Uplinks
        if (config.dropPodsEnabled() && sw.orbitalUplinks && sw.orbitalUplinks.length > 0) {
            var curOrb = (typeof sw.orbitalCd === "number") ? sw.orbitalCd : 18.0;
            sw.orbitalCd = Math.max(0, curOrb - dtSec * (1.0 + (sw.orbitalUplinks.length - 1) * 0.35));
            if (sw.orbitalCd <= 0 && orbitalDrops.length < 4) {
                var targetObj = prio ? { x: prio.tx, y: prio.ty, precise: true } : findEnemyFn(sw.team, hub.tile.x, hub.tile.y);
                if (targetObj) {
                    var ang = Math.random() * Math.PI * 2;
                    var spread = targetObj.precise ? (2 + Math.random() * 4) : (10 + Math.random() * 8);
                    var dx = Math.cos(ang) * spread;
                    var dy = Math.sin(ang) * spread;
                    var tx = Math.max(5, Math.min(Vars.world.width() - 6, Math.round(targetObj.x + dx)));
                    var ty = Math.max(5, Math.min(Vars.world.height() - 6, Math.round(targetObj.y + dy)));
                    var tTile = Vars.world.tile(tx, ty);
                    if (tTile && !tTile.solid()) {
                        sw.orbitalCd = 38.0;
                        orbitalDrops.push({
                            team: sw.team,
                            x: tx * ts,
                            y: ty * ts,
                            tx: tx,
                            ty: ty,
                            timer: 4.5,
                            maxTimer: 4.5,
                            stage: sw.stage
                        });
                        audioMod.playDropSiren(tx * ts, ty * ts);
                        showAlert("[#ffaa3b]ORBITAL DROP DETECTED: Ferro Strike Pod incoming at (" + tx + ", " + ty + ")![]");
                    }
                }
            }
        }

        // Charge Subspace Phase Breachers
        if (config.riftsEnabled() && sw.phaseBreachers && sw.phaseBreachers.length > 0) {
            var curRift = (typeof sw.riftCd === "number") ? sw.riftCd : 24.0;
            sw.riftCd = Math.max(0, curRift - dtSec * (1.0 + (sw.phaseBreachers.length - 1) * 0.35));
            if (sw.riftCd <= 0 && phaseRifts.length < 3) {
                var rObj = prio ? { x: prio.tx, y: prio.ty, precise: true } : findEnemyFn(sw.team, hub.tile.x, hub.tile.y);
                if (rObj) {
                    var rAng = Math.random() * Math.PI * 2;
                    var rDist = rObj.precise ? (5 + Math.random() * 5) : (16 + Math.random() * 8);
                    var rtx = Math.max(6, Math.min(Vars.world.width() - 7, Math.round(rObj.x + Math.cos(rAng) * rDist)));
                    var rty = Math.max(6, Math.min(Vars.world.height() - 7, Math.round(rObj.y + Math.sin(rAng) * rDist)));
                    var rTile = Vars.world.tile(rtx, rty);
                    if (rTile && !rTile.solid()) {
                        sw.riftCd = 48.0;
                        phaseRifts.push({
                            team: sw.team,
                            x: rtx * ts,
                            y: rty * ts,
                            tx: rtx,
                            ty: rty,
                            stage: sw.stage,
                            state: "WARNING",
                            timer: 6.0,
                            wavesLeft: sw.stage >= 4 ? 3 : 2,
                            waveCd: 0.5,
                            hp: 1100,
                            maxHp: 1100
                        });
                        audioMod.playOrbitalCharge(rtx * ts, rty * ts);
                        showAlert("[#5ce1ff]SUBSPACE PHASE RIFT opening at (" + rtx + ", " + rty + ") in 6s![]");
                    }
                }
            }
        }
    }

    // B. Tick active Orbital Drop-Pod Strikes
    for (var oi = orbitalDrops.length - 1; oi >= 0; oi--) {
        var od = orbitalDrops[oi];
        od.timer -= dtSec;
        if (od.timer <= 0) {
            orbitalDrops.splice(oi, 1);
            var odTid = String(od.team.id);
            getTeamStats(odTid).drops++;
            dropStreaks.push({ x: od.x, y: od.y, alpha: 1.0 });
            audioMod.playOrbitalStrike(od.x, od.y);
            try {
                if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
                    Units.nearbyEnemies(od.team, od.x - 96, od.y - 96, 192, 192, cons(function(eu) {
                        if (!eu || eu.dead) return;
                        eu.damage(135);
                        if (fRefs.shocked && eu.apply) eu.apply(fRefs.shocked, 220);
                    }));
                }
                if (creepMod && typeof creepMod.scrubCreepRadius === "function") {
                    creepMod.scrubCreepRadius(od.x, od.y, 112, od.team, false);
                }
                // Deploy Ferro Strike Squad (respects army ceiling!) + EMP Mines
                var odCnt = (od.team.data && od.team.data().unitCount) ? od.team.data().unitCount : 0;
                if (odCnt < 36) {
                    if (od.stage >= 4) {
                        if (fRefs.wraith) fRefs.wraith.spawn(od.team, od.x + 10, od.y);
                        else if (fRefs.reaper) fRefs.reaper.spawn(od.team, od.x + 10, od.y);
                        if (fRefs.hacker) fRefs.hacker.spawn(od.team, od.x, od.y + 10);
                    } else {
                        if (fRefs.strider) fRefs.strider.spawn(od.team, od.x + 10, od.y);
                        if (fRefs.volt) fRefs.volt.spawn(od.team, od.x - 10, od.y);
                        if (fRefs.hacker) fRefs.hacker.spawn(od.team, od.x, od.y + 10);
                    }
                }
                if (fRefs.empMine) {
                    var m1 = Vars.world.tile(od.tx + 2, od.ty);
                    var m2 = Vars.world.tile(od.tx - 2, od.ty);
                    if (m1 && m1.block() === Blocks.air && !m1.solid()) placeFerroBlockFn(fRefs.empMine, od.team, od.tx + 2, od.ty, od.tx, od.ty);
                    if (m2 && m2.block() === Blocks.air && !m2.solid()) placeFerroBlockFn(fRefs.empMine, od.team, od.tx - 2, od.ty, od.tx, od.ty);
                }
            } catch (eOd) {}
        }
    }

    // C. Tick active Subspace Phase Rifts (with enemy counter-damage destabilization!)
    for (var ri = phaseRifts.length - 1; ri >= 0; ri--) {
        var rf = phaseRifts[ri];
        // Enemy units right next to the rift destabilize its Phase Anchor!
        if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
            Units.nearbyEnemies(rf.team, rf.x - 72, rf.y - 72, 144, 144, cons(function(eu) {
                if (eu && !eu.dead) rf.hp -= 55 * dtSec;
            }));
        }
        if (rf.hp <= 0) {
            phaseRifts.splice(ri, 1);
            continue;
        }
        if (rf.state === "WARNING") {
            rf.timer -= dtSec;
            if (rf.timer <= 0) {
                rf.state = "OPEN";
                rf.waveCd = 0.2;
                audioMod.playArcZap(rf.x, rf.y);
                getTeamStats(String(rf.team.id)).rifts++;
            }
        } else {
            rf.waveCd -= dtSec;
            if (rf.waveCd <= 0 && rf.wavesLeft > 0) {
                rf.wavesLeft--;
                rf.waveCd = 5.0;
                try {
                    var rfCnt = (rf.team.data && rf.team.data().unitCount) ? rf.team.data().unitCount : 0;
                    if (rfCnt < 38) {
                        if (rf.stage >= 4) {
                            if (fRefs.wraith && Math.random() < 0.5) fRefs.wraith.spawn(rf.team, rf.x + 12, rf.y);
                            else if (fRefs.reaper) fRefs.reaper.spawn(rf.team, rf.x + 12, rf.y);
                            if (fRefs.prism) fRefs.prism.spawn(rf.team, rf.x - 12, rf.y);
                        } else {
                            if (fRefs.strider) fRefs.strider.spawn(rf.team, rf.x + 12, rf.y);
                            if (fRefs.harvester) fRefs.harvester.spawn(rf.team, rf.x - 12, rf.y);
                        }
                    }
                    if (creepMod && typeof creepMod.scrubCreepRadius === "function") {
                        creepMod.scrubCreepRadius(rf.x, rf.y, 96, rf.team, false);
                    }
                } catch (eRf) {}
            }
            if (rf.wavesLeft <= 0 && rf.waveCd <= 1.5) {
                phaseRifts.splice(ri, 1);
            }
        }
    }

    // D. Tick Emergency Escape Seed-Drones (steer toward open ground & unfold into a Seed Nexus!)
    for (var si = escapeSeeds.length - 1; si >= 0; si--) {
        var es = escapeSeeds[si];
        es.life -= dtSec;
        if (!es.unit || es.unit.dead || es.life <= 0) {
            escapeSeeds.splice(si, 1);
            continue;
        }
        var dxE = es.gx - es.unit.x;
        var dyE = es.gy - es.unit.y;
        var d2E = dxE * dxE + dyE * dyE;
        if (d2E <= 36 * 36 || es.life <= 2.0) {
            var stx = Math.floor(es.unit.x / ts);
            var sty = Math.floor(es.unit.y / ts);
            var canDrop = true;
            for (var oy2 = -1; oy2 <= 1 && canDrop; oy2++) {
                for (var ox2 = -1; ox2 <= 1 && canDrop; ox2++) {
                    var t2 = Vars.world.tile(stx + ox2, sty + oy2);
                    if (!t2 || t2.solid() || t2.block() !== Blocks.air) canDrop = false;
                }
            }
            if (canDrop && placeFerroBlockFn(fRefs.nexus, es.team, stx, sty, stx, sty)) {
                showAlert("[#5ce1ff]CLOUD-SEED RECONSTRUCTED: Seed Ferro-Nexus online at (" + stx + ", " + sty + ")![]");
                try { es.unit.kill(); } catch (eK) {}
                escapeSeeds.splice(si, 1);
            }
        }
    }
}

// =============================================================================
// MAIN APEX UPDATE & 60 FPS CAMERA-CULLED RENDERER
// =============================================================================
var latestTeamSwarms = null;

function bindApexEvents(teamSwarms, isFerroUnitFn, isFerroBlockFn) {
    latestTeamSwarms = teamSwarms;
    if (hooksBound) return;
    hooksBound = true;
    try {
        Events.on(EventType.UnitDamageEvent, cons(function(ev) {
            if ((Vars.net && Vars.net.client()) || !ev || !ev.unit || !ev.bullet) return;
            var u = ev.unit;
            if (!isFerroUnitFn(u.type)) return;
            var sw = latestTeamSwarms ? latestTeamSwarms[String(u.team.id)] : null;
            var procs = (sw && sw.processors) ? sw.processors.length : 0;
            var b = ev.bullet;
            var stNm = (b.type && b.type.status) ? String(b.type.status.name || "") : "";
            if (stNm.indexOf("burn") >= 0 || stNm.indexOf("melt") >= 0 || stNm.indexOf("thermal") >= 0) {
                recordFirmwarePressure(u.team, "thermal", 6, procs);
            } else if (stNm.indexOf("freez") >= 0 || stNm.indexOf("wet") >= 0) {
                recordFirmwarePressure(u.team, "cryo", 6, procs);
            } else if (b.owner && b.owner.isFlying && b.owner.isFlying()) {
                recordFirmwarePressure(u.team, "flak", 5, procs);
            } else {
                recordFirmwarePressure(u.team, "armor", 4, procs);
            }
        }));
    } catch (eD) {}
    try {
        Events.on(EventType.UnitDestroyEvent, cons(function(ev) {
            if ((Vars.net && Vars.net.client()) || !ev || !ev.unit) return;
            var u = ev.unit;
            if (!isFerroUnitFn(u.type)) return;
            var tid = String(u.team.id);
            var sw = latestTeamSwarms ? latestTeamSwarms[tid] : null;
            var procs = (sw && sw.processors) ? sw.processors.length : 0;
            recordFirmwarePressure(u.team, "swarm", 14, procs);

            var fr = cachedFRefs;
            // FERRO-VOLT EMP DETONATION: capacitor rupture blasts nearby turrets & units!
            if (fr && fr.volt && u.type === fr.volt) {
                triggerVoltEmpBurst(u.team, u.x, u.y, fr);
            }

            // PHOENIX CHASSIS RECONSTRUCTION: fallen T3+ Ferro units drop a glowing Holographic Chassis Core!
            var uid = String(u.id);
            if (reconstructedUnitIds[uid]) {
                delete reconstructedUnitIds[uid];
                return;
            }
            if (!fr || !sw || sw.nexuses.length === 0) return;
            var isT3Plus = (u.type === fr.wraith || u.type === fr.reaper || u.type === fr.prism ||
                u.type === fr.aegis || u.type === fr.tachyon || u.type === fr.overseer || u.type === fr.colossus);
            if (!isT3Plus) return;
            var isBoss = (u.type === fr.colossus);
            if (isBoss && (bossChassisCdByTeam[tid] || 0) > 0) return;

            var teamCores = 0;
            for (var ci = 0; ci < chassisCores.length; ci++) {
                if (chassisCores[ci].tid === tid) teamCores++;
            }
            if (teamCores >= 4) return;

            // Eligible if near a friendly Nexus (360px) or near friendly Nano-Mesh!
            var nearGrid = false;
            var ts = Vars.tilesize;
            var utx = Math.floor(u.x / ts);
            var uty = Math.floor(u.y / ts);
            for (var oy = -3; oy <= 3 && !nearGrid; oy += 3) {
                for (var ox = -3; ox <= 3 && !nearGrid; ox += 3) {
                    var me = meshByKey[packXY(utx + ox, uty + oy)];
                    if (me && me.team === u.team) nearGrid = true;
                }
            }
            if (!nearGrid) {
                for (var ni = 0; ni < sw.nexuses.length; ni++) {
                    var nb = sw.nexuses[ni];
                    if (!nb || nb.dead) continue;
                    var dxN = nb.x - u.x;
                    var dyN = nb.y - u.y;
                    if (dxN * dxN + dyN * dyN <= 360 * 360) { nearGrid = true; break; }
                }
            }
            if (!nearGrid) return;

            if (isBoss) bossChassisCdByTeam[tid] = 45.0;
            chassisCores.push({
                team: u.team,
                tid: tid,
                ut: u.type,
                x: u.x,
                y: u.y,
                hp: isBoss ? 480 : 250,
                maxHp: isBoss ? 480 : 250,
                prog: 0,
                dur: isBoss ? 8.5 : 6.0,
                isBoss: isBoss
            });
        }));
    } catch (eU) {}
    try {
        Events.on(EventType.BlockDestroyEvent, cons(function(ev) {
            if ((Vars.net && Vars.net.client()) || !ev || !ev.tile || !ev.tile.build) return;
            var b = ev.tile.build;
            if (!isFerroBlockFn(b.block)) return;
            var sw = latestTeamSwarms ? latestTeamSwarms[String(b.team.id)] : null;
            var procs = (sw && sw.processors) ? sw.processors.length : 0;
            recordFirmwarePressure(b.team, "armor", 10, procs);
            recordFirmwarePressure(b.team, "breach", 6, procs);
        }));
    } catch (eB) {}
}

// =============================================================================
// 8. ORBITING ION KILL-SATS (Powered by ferro-orbital-uplink + LIDAR/Ping lock!)
// =============================================================================
function findDensestEnemyPoint(team, fallbackX, fallbackY, findEnemyFn) {
    // Priority 1: Player manual Ping Strike OR LIDAR-painted high-value structure!
    var prio = getPriorityTargetForTeam(team);
    if (prio) return { x: prio.x, y: prio.y, found: true };

    var bestX = fallbackX;
    var bestY = fallbackY;
    var bestScore = -1;
    if (Groups && Groups.unit) {
        var sample = [];
        Groups.unit.each(cons(function(u) {
            if (u && !u.dead && u.team !== team && sample.length < 40) sample.push(u);
        }));
        for (var i = 0; i < sample.length; i++) {
            var a = sample[i];
            var sc = 1 + Math.min(4, (a.maxHealth || 200) / 800);
            for (var j = 0; j < sample.length; j++) {
                if (i === j) continue;
                var b = sample[j];
                var dx = b.x - a.x;
                var dy = b.y - a.y;
                if (dx * dx + dy * dy <= 96 * 96) sc += 1.2;
            }
            if (sc > bestScore) {
                bestScore = sc;
                bestX = a.x;
                bestY = a.y;
            }
        }
    }
    if (bestScore > 0) return { x: bestX, y: bestY, found: true };
    var obj = findEnemyFn(team, Math.floor(fallbackX / Vars.tilesize), Math.floor(fallbackY / Vars.tilesize));
    if (obj) return { x: obj.x * Vars.tilesize, y: obj.y * Vars.tilesize, found: true };
    return { x: fallbackX, y: fallbackY, found: false };
}

function updateKillSats(dtSec, teamSwarms, fRefs, findEnemyFn) {
    // Sync Kill-Sat count with live ferro-orbital-uplink count (destroy uplinks -> Kill-Sats de-orbit!)
    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (!sw || sw.nexuses.length === 0) continue;
        var want = (sw.orbitalUplinks && sw.stage >= 3) ? Math.min(2, sw.orbitalUplinks.length) : 0;
        var have = 0;
        for (var i = 0; i < killSats.length; i++) {
            if (killSats[i].tid === tid) have++;
        }
        while (have < want) {
            var hub = sw.nexuses[0];
            killSats.push({
                team: sw.team,
                tid: tid,
                x: hub.x + (have === 0 ? 40 : -40),
                y: hub.y + 40,
                state: "TRACK",
                timer: 8.0 + have * 4.0,
                lockX: hub.x,
                lockY: hub.y,
                sweepAng: 0,
                stage: sw.stage,
                tickCd: 0
            });
            have++;
        }
    }

    for (var ki = killSats.length - 1; ki >= 0; ki--) {
        var sat = killSats[ki];
        var swS = teamSwarms[sat.tid];
        var maxAllowed = (swS && swS.orbitalUplinks && swS.nexuses.length > 0) ? Math.min(2, swS.orbitalUplinks.length) : 0;
        if (maxAllowed <= 0) {
            killSats.splice(ki, 1);
            continue;
        }
        sat.stage = swS.stage;
        sat.timer -= dtSec;

        if (sat.state === "TRACK") {
            var tgt = findDensestEnemyPoint(sat.team, sat.x, sat.y, findEnemyFn);
            var dx = tgt.x - sat.x;
            var dy = tgt.y - sat.y;
            var dist = Math.sqrt(dx * dx + dy * dy);
            if (dist > 8) {
                var spd = Math.min(dist, 96 * dtSec);
                sat.x += (dx / dist) * spd;
                sat.y += (dy / dist) * spd;
            }
            if (sat.timer <= 0 && tgt.found && dist <= 180) {
                sat.state = "LOCK";
                sat.timer = 1.6;
                sat.lockX = tgt.x;
                sat.lockY = tgt.y;
                sat.sweepAng = Math.random() * Math.PI * 2;
                audioMod.playOrbitalCharge(sat.x, sat.y);
            }
        } else if (sat.state === "LOCK") {
            sat.x += (sat.lockX - sat.x) * Math.min(1.0, dtSec * 2.5);
            sat.y += (sat.lockY - sat.y) * Math.min(1.0, dtSec * 2.5);
            if (sat.timer <= 0) {
                sat.state = "FIRE";
                sat.timer = 3.2;
                sat.tickCd = 0;
                audioMod.playOrbitalStrike(sat.x, sat.y);
                getTeamStats(sat.tid).satBeams++;
            }
        } else {
            // FIRE: Sweep blazing Orbital Ion Beam across enemy cluster (Stage 4: Twin Solar Lance!)
            sat.x += Math.cos(sat.sweepAng) * 26 * dtSec;
            sat.y += Math.sin(sat.sweepAng) * 26 * dtSec;
            sat.tickCd -= dtSec;
            if (sat.tickCd <= 0) {
                sat.tickCd = 0.45;
                var bDmg = (sat.stage >= 4) ? 74 : 52;
                var bRad = (sat.stage >= 4) ? 62 : 48;
                try {
                    if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
                        Units.nearbyEnemies(sat.team, sat.x - bRad, sat.y - bRad, bRad * 2, bRad * 2, cons(function(eu) {
                            if (!eu || eu.dead) return;
                            eu.damage(bDmg);
                            if (fRefs.shocked && eu.apply) eu.apply(fRefs.shocked, 120);
                        }));
                    }
                    if (Vars.world) {
                        var btx = Math.floor(sat.x / Vars.tilesize);
                        var bty = Math.floor(sat.y / Vars.tilesize);
                        for (var oy = -2; oy <= 2; oy += 2) {
                            for (var ox = -2; ox <= 2; ox += 2) {
                                var bt = Vars.world.tile(btx + ox, bty + oy);
                                if (bt && bt.build && !bt.build.dead && bt.build.team !== sat.team) {
                                    bt.build.damage(bDmg * 0.85);
                                }
                            }
                        }
                    }
                    if (creepMod && typeof creepMod.scrubCreepRadius === "function") {
                        creepMod.scrubCreepRadius(sat.x, sat.y, 76, sat.team, false);
                    }
                } catch (eSat) {}
            }
            if (sat.timer <= 0) {
                sat.state = "TRACK";
                sat.timer = (sat.stage >= 4 || (swS && swS.overclockTime > 0)) ? 11.0 : 15.0;
            }
        }
    }
}

// =============================================================================
// 9. PHOENIX CHASSIS RECONSTRUCTION (Field Re-Assembly of Fallen T3+ Mechs!)
// =============================================================================
function updatePhoenixReconstruction(dtSec, teamSwarms, fRefs) {
    for (var tidB in bossChassisCdByTeam) {
        if (!Object.prototype.hasOwnProperty.call(bossChassisCdByTeam, tidB)) continue;
        bossChassisCdByTeam[tidB] = Math.max(0, bossChassisCdByTeam[tidB] - dtSec);
    }
    if (chassisCores.length === 0) return;

    for (var i = chassisCores.length - 1; i >= 0; i--) {
        var cc = chassisCores[i];
        var sw = teamSwarms[cc.tid];
        if (!sw || sw.nexuses.length === 0) {
            chassisCores.splice(i, 1);
            continue;
        }
        // Enemies near the glowing Chassis Core can crush it before re-assembly finishes!
        if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
            Units.nearbyEnemies(cc.team, cc.x - 84, cc.y - 84, 168, 168, cons(function(eu) {
                if (eu && !eu.dead) cc.hp -= 65 * dtSec;
            }));
        }
        if (cc.hp <= 0) {
            chassisCores.splice(i, 1);
            continue;
        }
        // Nearby Ferro-Drones & Overseers accelerate Phoenix re-assembly with visible welding beams!
        var speedMult = 1.0;
        if (typeof Units !== "undefined" && typeof Units.nearby === "function") {
            Units.nearby(cc.team, cc.x - 190, cc.y - 190, 380, 380, cons(function(ally) {
                if (!ally || ally.dead) return;
                if (ally.type === fRefs.drone || ally.type === fRefs.overseer) {
                    speedMult += 0.45;
                    if (staticArcs.length < 28) {
                        staticArcs.push({ x1: ally.x, y1: ally.y, x2: cc.x, y2: cc.y, alpha: 0.9, kind: 1 });
                    }
                }
            }));
        }
        cc.prog += (dtSec / cc.dur) * Math.min(2.3, speedMult);
        if (cc.prog >= 1.0) {
            chassisCores.splice(i, 1);
            try {
                var nu = cc.ut.spawn(cc.team, cc.x, cc.y);
                if (nu) {
                    nu.health = Math.max(100, nu.maxHealth * 0.68);
                    if (typeof nu.shield === "number") nu.shield = Math.max(nu.shield, nu.maxHealth * 0.25);
                    if (fRefs.overclock && nu.apply) nu.apply(fRefs.overclock, 180);
                    reconstructedUnitIds[String(nu.id)] = true;
                    getTeamStats(cc.tid).phoenixRevives++;
                    if (cc.isBoss) {
                        showAlert("[#6dffb3]PHOENIX PROTOCOL: Ferro-Colossus re-assembled on the battlefield![]");
                    }
                }
            } catch (ePh) {}
        }
    }
}

// =============================================================================
// 10. OVERSEER INTERCEPTOR LAUNCH, COLOSSUS MATRIX & NEW UNIT GIMMICKS
//     (Ferro-Volt EMP Detonation, Ferro-Wraith Phase-Blink, Ferro-Tachyon Arc)
// =============================================================================
function triggerVoltEmpBurst(team, wx, wy, fRefs) {
    if (!team || !fRefs) return;
    var tid = String(team.id);
    try {
        if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
            var zapped = 0;
            Units.nearbyEnemies(team, wx - 76, wy - 76, 152, 152, cons(function(eu) {
                if (!eu || eu.dead) return;
                eu.damage(95);
                if (fRefs.shocked && eu.apply) eu.apply(fRefs.shocked, 220);
                if (zapped < 4 && staticArcs.length < 28) {
                    staticArcs.push({ x1: wx, y1: wy, x2: eu.x, y2: eu.y, alpha: 1.0, kind: 0 });
                }
                zapped++;
            }));
        }
        // Disrupt nearby enemy turrets (reload drain + shock chip damage!)
        if (Vars.world) {
            var ts = Vars.tilesize || 8;
            var tx0 = Math.floor(wx / ts);
            var ty0 = Math.floor(wy / ts);
            var seenB = {};
            for (var oy = -6; oy <= 6; oy += 2) {
                for (var ox = -6; ox <= 6; ox += 2) {
                    var t = Vars.world.tile(tx0 + ox, ty0 + oy);
                    if (!t || !t.build || t.build.dead || t.build.team === team) continue;
                    var bid = String(t.build.id);
                    if (seenB[bid]) continue;
                    seenB[bid] = true;
                    t.build.damage(65);
                    try {
                        if (typeof t.build.reloadCounter === "number") {
                            t.build.reloadCounter = 0;
                        }
                    } catch (eRel) {}
                    if (staticArcs.length < 28) {
                        staticArcs.push({ x1: wx, y1: wy, x2: t.build.x, y2: t.build.y, alpha: 1.0, kind: 0 });
                    }
                }
            }
        }
        if (creepMod && typeof creepMod.scrubCreepRadius === "function") {
            creepMod.scrubCreepRadius(wx, wy, 84, team, false);
        }
        if (blinkFlashes.length < 18) {
            blinkFlashes.push({ x1: wx, y1: wy, x2: wx, y2: wy, alpha: 1.0, isAmber: false });
        }
        audioMod.playArcZap(wx, wy);
        getTeamStats(tid).voltBursts++;
    } catch (eVb) {}
}

function isPassableForWalker(wx, wy) {
    if (!Vars.world) return false;
    var ts = Vars.tilesize || 8;
    var tx = Math.floor(wx / ts);
    var ty = Math.floor(wy / ts);
    if (tx < 3 || ty < 3 || tx >= Vars.world.width() - 3 || ty >= Vars.world.height() - 3) return false;
    var t = Vars.world.tile(tx, ty);
    if (!t || t.solid()) return false;
    try {
        var fl = t.floor ? t.floor() : null;
        if (fl && typeof fl.isDeep === "function" && fl.isDeep()) return false;
    } catch (eF) {}
    return true;
}

function updateCarrierAndTitanGimmicks(dtSec, teamSwarms, fRefs, isFerroUnitFn) {
    if (!Groups || !Groups.unit) return;
    for (var k in unitAbilityCd) {
        if (!Object.prototype.hasOwnProperty.call(unitAbilityCd, k)) continue;
        unitAbilityCd[k] -= dtSec;
        if (unitAbilityCd[k] <= 0) delete unitAbilityCd[k];
    }

    Groups.unit.each(cons(function(u) {
        if (!u || u.dead || !u.team) return;
        var isOver = !!(fRefs.overseer && u.type === fRefs.overseer);
        var isCol = !!(fRefs.colossus && u.type === fRefs.colossus);
        var isVolt = !!(fRefs.volt && u.type === fRefs.volt);
        var isWraith = !!(fRefs.wraith && u.type === fRefs.wraith);
        var isTach = !!(fRefs.tachyon && u.type === fRefs.tachyon);
        if (!isOver && !isCol && !isVolt && !isWraith && !isTach) return;
        var tid = String(u.team.id);
        var sw = teamSwarms[tid];
        var uid = String(u.id);

        if (isOver && sw) {
            // Overseer Carrier: repair/shield up to 3 nearby allies + single capped Interceptor Mite launch!
            var linked = 0;
            if (typeof Units !== "undefined" && typeof Units.nearby === "function") {
                Units.nearby(u.team, u.x - 165, u.y - 165, 330, 330, cons(function(ally) {
                    if (linked >= 3 || !ally || ally === u || ally.dead || !isFerroUnitFn(ally.type)) return;
                    if (ally.health < ally.maxHealth) ally.heal(55);
                    if (typeof ally.shield === "number") ally.shield = Math.min(ally.maxHealth * 0.35, ally.shield + 45);
                    if (staticArcs.length < 28) {
                        staticArcs.push({ x1: u.x, y1: u.y, x2: ally.x, y2: ally.y, alpha: 0.9, kind: 1 });
                    }
                    linked++;
                }));
            }
            if (!unitAbilityCd[uid] && fRefs.mite) {
                var cnt = (u.team.data && u.team.data().unitCount) ? u.team.data().unitCount : 0;
                if (cnt < 50) {
                    try {
                        var ang = Math.random() * Math.PI * 2;
                        var sx = u.x + Math.cos(ang) * 18;
                        var sy = u.y + Math.sin(ang) * 18;
                        fRefs.mite.spawn(u.team, sx, sy);
                        unitAbilityCd[uid] = 8.5;
                        if (blinkFlashes.length < 18) {
                            blinkFlashes.push({ x1: u.x, y1: u.y, x2: sx, y2: sy, alpha: 0.9, isAmber: true });
                        }
                        getTeamStats(tid).interceptors++;
                    } catch (eInt) {}
                }
            }
        } else if (isCol && sw) {
            // Colossus Titan: Singularity Capacitor Tethers to 4 nearby allies + 160px Anti-Swarm EMP Pulse!
            var tLinked = 0;
            if (typeof Units !== "undefined" && typeof Units.nearby === "function") {
                Units.nearby(u.team, u.x - 175, u.y - 175, 350, 350, cons(function(ally) {
                    if (tLinked >= 4 || !ally || ally === u || ally.dead || !isFerroUnitFn(ally.type)) return;
                    if (typeof ally.shield === "number") ally.shield = Math.min(ally.maxHealth * 0.40, ally.shield + 75);
                    if (fRefs.overclock && ally.apply) ally.apply(fRefs.overclock, 90);
                    if (staticArcs.length < 28) {
                        staticArcs.push({ x1: u.x, y1: u.y, x2: ally.x, y2: ally.y, alpha: 0.95, kind: 2 });
                    }
                    tLinked++;
                }));
            }
            if (!unitAbilityCd[uid]) {
                unitAbilityCd[uid] = 3.5;
                if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
                    var hit = 0;
                    Units.nearbyEnemies(u.team, u.x - 160, u.y - 160, 320, 320, cons(function(eu) {
                        if (!eu || eu.dead) return;
                        eu.damage(68);
                        if (fRefs.shocked && eu.apply) eu.apply(fRefs.shocked, 140);
                        if (hit < 4 && staticArcs.length < 28) {
                            staticArcs.push({ x1: u.x, y1: u.y, x2: eu.x, y2: eu.y, alpha: 1.0, kind: 0 });
                        }
                        hit++;
                    }));
                }
                if (creepMod && typeof creepMod.scrubCreepRadius === "function") {
                    creepMod.scrubCreepRadius(u.x, u.y, 140, u.team, false);
                }
            }
        } else if (isVolt && !unitAbilityCd[uid]) {
            // Ferro-Volt EMP Runner: triggers a proximity EMP discharge when reaching enemy clusters/turrets!
            var hasCloseEnemy = false;
            if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
                Units.nearbyEnemies(u.team, u.x - 44, u.y - 44, 88, 88, cons(function(eu) {
                    if (eu && !eu.dead) hasCloseEnemy = true;
                }));
            }
            if (!hasCloseEnemy && Vars.world) {
                var vtx = Math.floor(u.x / Vars.tilesize);
                var vty = Math.floor(u.y / Vars.tilesize);
                for (var voy = -4; voy <= 4 && !hasCloseEnemy; voy += 2) {
                    for (var vox = -4; vox <= 4 && !hasCloseEnemy; vox += 2) {
                        var vt = Vars.world.tile(vtx + vox, vty + voy);
                        if (vt && vt.build && !vt.build.dead && vt.build.team !== u.team) hasCloseEnemy = true;
                    }
                }
            }
            if (hasCloseEnemy) {
                unitAbilityCd[uid] = 4.5;
                triggerVoltEmpBurst(u.team, u.x, u.y, fRefs);
            }
        } else if (isWraith && !unitAbilityCd[uid]) {
            // Ferro-Wraith Phase-Blink Assassin: blinks past walls onto backline generators/turrets, or blinks out when low HP!
            var lowHp = (u.health < u.maxHealth * 0.48);
            var blinkTargetX = 0;
            var blinkTargetY = 0;
            var foundBlink = false;
            if (lowHp) {
                // Emergency evade blink back toward friendly Nexus or away from closest enemy
                var retreatAng = Math.random() * Math.PI * 2;
                if (sw && sw.nexuses && sw.nexuses.length > 0 && sw.nexuses[0]) {
                    retreatAng = Math.atan2(sw.nexuses[0].y - u.y, sw.nexuses[0].x - u.x);
                }
                for (var rStep = 92; rStep >= 56 && !foundBlink; rStep -= 18) {
                    var rx = u.x + Math.cos(retreatAng) * rStep;
                    var ry = u.y + Math.sin(retreatAng) * rStep;
                    if (isPassableForWalker(rx, ry)) {
                        blinkTargetX = rx;
                        blinkTargetY = ry;
                        foundBlink = true;
                    }
                }
            } else if (Vars.world) {
                // Offensive assassin blink toward a nearby enemy generator/reactor/turret/factory at 84..220px!
                var wtx = Math.floor(u.x / Vars.tilesize);
                var wty = Math.floor(u.y / Vars.tilesize);
                var bestPri = -1;
                var tgtB = null;
                for (var woy = -26; woy <= 26; woy += 4) {
                    for (var wox = -26; wox <= 26; wox += 4) {
                        var wt = Vars.world.tile(wtx + wox, wty + woy);
                        if (!wt || !wt.build || wt.build.dead || wt.build.team === u.team) continue;
                        var bdx = wt.build.x - u.x;
                        var bdy = wt.build.y - u.y;
                        var bd2 = bdx * bdx + bdy * bdy;
                        if (bd2 < 84 * 84 || bd2 > 224 * 224) continue;
                        var bn = String(wt.build.block.name || "").toLowerCase();
                        var pri = 1;
                        if (bn.indexOf("reactor") >= 0 || bn.indexOf("generator") >= 0 || bn.indexOf("overclock") >= 0) pri = 4;
                        else if ((typeof Turret !== "undefined" && wt.build.block instanceof Turret) || bn.indexOf("turret") >= 0) pri = 3;
                        else if (bn.indexOf("factory") >= 0 || bn.indexOf("pod") >= 0 || bn.indexOf("printer") >= 0) pri = 2;
                        if (pri > bestPri) {
                            bestPri = pri;
                            tgtB = wt.build;
                        }
                    }
                }
                if (tgtB) {
                    var bang = Math.atan2(tgtB.y - u.y, tgtB.x - u.x);
                    var bDist = Math.min(92, Math.max(58, Math.sqrt((tgtB.x - u.x) * (tgtB.x - u.x) + (tgtB.y - u.y) * (tgtB.y - u.y)) - 44));
                    var tryOffs = [0, 0.45, -0.45];
                    for (var bi2 = 0; bi2 < tryOffs.length && !foundBlink; bi2++) {
                        var bx = u.x + Math.cos(bang + tryOffs[bi2]) * bDist;
                        var by = u.y + Math.sin(bang + tryOffs[bi2]) * bDist;
                        if (isPassableForWalker(bx, by)) {
                            blinkTargetX = bx;
                            blinkTargetY = by;
                            foundBlink = true;
                        }
                    }
                }
            }
            if (foundBlink) {
                var oxW = u.x;
                var oyW = u.y;
                try {
                    u.set(blinkTargetX, blinkTargetY);
                    if (typeof u.shield === "number") u.shield = Math.min(u.maxHealth * 0.45, u.shield + 260);
                    if (fRefs.overclock && u.apply) u.apply(fRefs.overclock, 90);
                    unitAbilityCd[uid] = 6.5;
                    if (blinkFlashes.length < 18) {
                        blinkFlashes.push({ x1: oxW, y1: oyW, x2: blinkTargetX, y2: blinkTargetY, alpha: 1.0, isAmber: false });
                    }
                    audioMod.playArcZap(blinkTargetX, blinkTargetY);
                    getTeamStats(tid).wraithBlinks++;
                } catch (eWb) {}
            }
        } else if (isTach && !unitAbilityCd[uid]) {
            // Ferro-Tachyon Siege Rail-Artillery: resonant EMP follow-up arc on high-HP targets within 330px!
            if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
                var heavyFoe = null;
                Units.nearbyEnemies(u.team, u.x - 330, u.y - 330, 660, 660, cons(function(eu) {
                    if (!eu || eu.dead) return;
                    if (!heavyFoe || eu.maxHealth > heavyFoe.maxHealth) heavyFoe = eu;
                }));
                if (heavyFoe) {
                    unitAbilityCd[uid] = 4.2;
                    heavyFoe.damage(85);
                    if (typeof heavyFoe.shield === "number" && heavyFoe.shield > 0) {
                        heavyFoe.shield = Math.max(0, heavyFoe.shield - 140);
                    }
                    if (fRefs.shocked && heavyFoe.apply) heavyFoe.apply(fRefs.shocked, 140);
                    if (staticArcs.length < 28) {
                        staticArcs.push({ x1: u.x, y1: u.y, x2: heavyFoe.x, y2: heavyFoe.y, alpha: 1.0, kind: 2 });
                    }
                    getTeamStats(tid).tachyonStrikes++;
                }
            }
        }
    }));
}

// =============================================================================
// 11. EW JAMMER SPIRES (Turret Reload Jamming + Slow Missile Scrambler!)
// =============================================================================
function getJammerBulletCons() {
    if (cachedJammerBulletCons) return cachedJammerBulletCons;
    cachedJammerBulletCons = cons(function(bul) {
        if (curJamLeft <= 0 || !bul || !bul.type || bul.team === curJamTeam) return;
        if (bul.type.absorbable === false) return;
        var dx = bul.x - curJamX;
        var dy = bul.y - curJamY;
        if (dx * dx + dy * dy > 136 * 136) return;
        // Scramble missiles, artillery & homing projectiles (leaves fast rail/laser shots intact for fair counterplay!)
        var spd = (bul.type.speed || 0);
        var isMissile = !!(bul.type.homingPower && bul.type.homingPower > 0.01) || (spd > 0.5 && spd <= 6.2);
        if (!isMissile) return;
        try {
            if (typeof bul.absorb === "function") bul.absorb();
            else bul.remove();
            curJamLeft--;
            if (jammerArcs.length < 24) {
                jammerArcs.push({ x1: curJamX, y1: curJamY, x2: bul.x, y2: bul.y, alpha: 0.95 });
            }
            if (curJamTid) getTeamStats(curJamTid).jammedShots++;
        } catch (eJb) {}
    });
    return cachedJammerBulletCons;
}

var cachedJammerTurretCons = null;
var curJamTTeam = null;
var curJamTX = 0;
var curJamTY = 0;
var curJamTTid = "";
var curJamTDt = 0.42;
var curJamTLeft = 0;

function getJammerTurretCons() {
    if (cachedJammerTurretCons) return cachedJammerTurretCons;
    cachedJammerTurretCons = cons(function(tb) {
        if (curJamTLeft <= 0 || !tb || tb.dead || !tb.block || !tb.team || tb.team === curJamTTeam) return;
        if (typeof Team !== "undefined" && tb.team === Team.derelict) return;
        var dx = tb.x - curJamTX;
        var dy = tb.y - curJamTY;
        if (dx * dx + dy * dy > 152 * 152) return;
        var isTur = false;
        try {
            if (typeof BlockFlag !== "undefined" && tb.block.flags && tb.block.flags.contains(BlockFlag.turret)) isTur = true;
        } catch (eTf) {}
        if (!isTur && typeof tb.reloadCounter === "number") isTur = true;
        if (!isTur) return;
        try {
            if (typeof tb.reloadCounter === "number") {
                tb.reloadCounter = Math.max(0, tb.reloadCounter - 24 * curJamTDt);
            }
            if (jammerArcs.length < 24) {
                jammerArcs.push({ x1: curJamTX, y1: curJamTY, x2: tb.x, y2: tb.y, alpha: 0.90 });
            }
            curJamTLeft--;
            if (curJamTTid) getTeamStats(curJamTTid).jammedTurrets++;
        } catch (eJt) {}
    });
    return cachedJammerTurretCons;
}

function updateJammerSpires(dtSec, teamSwarms, doBulletScramble) {
    if (!Vars.world) return;
    var bCons = doBulletScramble ? getJammerBulletCons() : null;
    var tCons = getJammerTurretCons();
    var hasAllB = (typeof Vars.indexer !== "undefined" && Vars.indexer && typeof Vars.indexer.allBuildings === "function");

    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (!sw || !sw.jammers || sw.jammers.length === 0) continue;

        for (var i = 0; i < sw.jammers.length; i++) {
            var jb = sw.jammers[i];
            if (!jb || jb.dead || !jb.tile) continue;

            // 1. Slow/disrupt up to 5 enemy turrets within 152px (~19 tiles) regardless of turret footprint!
            curJamTTeam = sw.team;
            curJamTX = jb.x;
            curJamTY = jb.y;
            curJamTTid = tid;
            curJamTDt = dtSec;
            curJamTLeft = 5;
            try {
                if (hasAllB) {
                    Vars.indexer.allBuildings(jb.x, jb.y, 152, tCons);
                } else if (Groups && Groups.build) {
                    Groups.build.each(tCons);
                }
            } catch (eJt2) {}
            curJamTTeam = null;

            // 2. Scramble up to 2 slow missiles/artillery shells per sweep within 136px!
            if (doBulletScramble && bCons && Groups && Groups.bullet && typeof Groups.bullet.intersect === "function") {
                curJamTeam = sw.team;
                curJamX = jb.x;
                curJamY = jb.y;
                curJamTid = tid;
                curJamLeft = 2;
                try {
                    Groups.bullet.intersect(jb.x - 136, jb.y - 136, 272, 272, bCons);
                } catch (eBi) {}
                curJamTeam = null;
            }
        }
    }
}

// =============================================================================
// 12. LIDAR TARGET DESIGNATORS & PLAYER MANUAL PING STRIKE BEACONS
// =============================================================================
function setManualStrikeTarget(team, wx, wy) {
    if (!team || !Vars.world) return false;
    var ts = Vars.tilesize || 8;
    var tx = Math.max(3, Math.min(Vars.world.width() - 4, Math.floor(wx / ts)));
    var ty = Math.max(3, Math.min(Vars.world.height() - 4, Math.floor(wy / ts)));
    var tid = String(team.id);
    manualStrikeByTeam[tid] = {
        x: tx * ts,
        y: ty * ts,
        tx: tx,
        ty: ty,
        timer: 35.0,
        maxTimer: 35.0
    };
    audioMod.playOrbitalCharge(tx * ts, ty * ts);
    return true;
}

function getManualStrikeTarget(team) {
    if (!team) return null;
    var m = manualStrikeByTeam[String(team.id)];
    return (m && m.timer > 0) ? m : null;
}

function getLidarLock(team) {
    if (!team) return null;
    var lk = lidarLocksByTeam[String(team.id)];
    if (lk && lk.build && !lk.build.dead) return lk;
    return null;
}

function getPriorityTargetForTeam(team) {
    if (!team) return null;
    var man = getManualStrikeTarget(team);
    if (man) return { x: man.x, y: man.y, tx: man.tx, ty: man.ty, kind: "PING" };
    var lk = getLidarLock(team);
    if (lk) return { x: lk.x, y: lk.y, tx: lk.tx, ty: lk.ty, kind: "LIDAR" };
    return null;
}

function updateLidarDesignators(dtSec, teamSwarms) {
    // Decay manual Ping Strike beacons
    for (var mTid in manualStrikeByTeam) {
        if (!Object.prototype.hasOwnProperty.call(manualStrikeByTeam, mTid)) continue;
        manualStrikeByTeam[mTid].timer -= dtSec;
        if (manualStrikeByTeam[mTid].timer <= 0) delete manualStrikeByTeam[mTid];
    }

    if (!Groups || !Groups.build) return;

    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (!sw || !sw.lidarSpires || sw.lidarSpires.length === 0) {
            delete lidarLocksByTeam[tid];
            continue;
        }
        var spire = sw.lidarSpires[0];
        if (!spire || spire.dead) {
            delete lidarLocksByTeam[tid];
            continue;
        }
        var cur = lidarLocksByTeam[tid];
        if (!cur || !cur.build || cur.build.dead || cur.build.team === sw.team) {
            // Paint highest-value enemy structure across the battlefield!
            var bestB = null;
            var bestScore = -999999;
            Groups.build.each(cons(function(eb) {
                if (!eb || eb.dead || !eb.tile || !eb.team || eb.team === sw.team) return;
                if (typeof Team !== "undefined" && eb.team === Team.derelict) return;
                var bn = String(eb.block.name || "").toLowerCase();
                var isTur = ((typeof BlockFlag !== "undefined" && eb.block.flags && eb.block.flags.contains(BlockFlag.turret)) || bn.indexOf("turret") >= 0 || bn.indexOf("ion") >= 0);
                // Active LIDAR turret telemetry: paints hostile turret kill-zones into independent FerroTacticalGrid!
                if (isTur && Math.abs(eb.x - spire.x) <= 520 && Math.abs(eb.y - spire.y) <= 520) {
                    try {
                        var tAir = (typeof eb.block.targetAir === "boolean") ? eb.block.targetAir : true;
                        var tGnd = (typeof eb.block.targetGround === "boolean") ? eb.block.targetGround : true;
                        var mask = (tAir ? 1 : 0) | (tGnd ? 2 : 0);
                        if (typeof Packages !== "undefined" && Packages.classicMod && Packages.classicMod.library &&
                            Packages.classicMod.library.ai && Packages.classicMod.library.ai.FerroTacticalGrid &&
                            typeof Packages.classicMod.library.ai.FerroTacticalGrid.jsInvoke === "function") {
                            Packages.classicMod.library.ai.FerroTacticalGrid.jsInvoke("markTurret", sw.team, eb.x, eb.y, mask, 1.4);
                        } else {
                            var fgCls = colonyMod.loadClassicClass("classicMod.library.ai.FerroTacticalGrid");
                            if (fgCls) {
                                var ms = fgCls.getMethods();
                                for (var mi = 0; mi < ms.length; mi++) {
                                    if (String(ms[mi].getName()) === "jsInvoke" && ms[mi].getParameterTypes().length === 6) {
                                        ms[mi].invoke(null, ["markTurret", sw.team, eb.x, eb.y, mask, 1.4]);
                                        break;
                                    }
                                }
                            }
                        }
                    } catch (eFg) {}
                }
                var val = 0;
                if (bn.indexOf("cardius") >= 0 || bn.indexOf("ferro-nexus") >= 0) val = 95;
                else if (bn.indexOf("reactor") >= 0 || bn.indexOf("overclock") >= 0 || bn.indexOf("uplink") >= 0 || bn.indexOf("breacher") >= 0) val = 85;
                else if (bn.indexOf("pod") >= 0 || bn.indexOf("foundry") >= 0 || bn.indexOf("factory") >= 0 || bn.indexOf("hangar") >= 0) val = 68;
                else if (isTur) val = 55;
                else if ((eb.block.size || 1) >= 3) val = 45;
                else return;
                var distTiles = (Math.abs(eb.tile.x - spire.tile.x) + Math.abs(eb.tile.y - spire.tile.y));
                var sc = val - distTiles * 0.22;
                if (sc > bestScore) {
                    bestScore = sc;
                    bestB = eb;
                }
            }));
            if (bestB && bestB.tile) {
                lidarLocksByTeam[tid] = {
                    build: bestB,
                    x: bestB.x,
                    y: bestB.y,
                    tx: bestB.tile.x,
                    ty: bestB.tile.y,
                    spireX: spire.x,
                    spireY: spire.y
                };
                getTeamStats(tid).lidarLocks++;
            } else {
                delete lidarLocksByTeam[tid];
            }
        } else {
            cur.spireX = spire.x;
            cur.spireY = spire.y;
            cur.x = cur.build.x;
            cur.y = cur.build.y;
            // Subtle LIDAR laser resonance damage on painted non-core structures!
            try {
                var isCore = false;
                if (cur.build.block && cur.build.block.flags && typeof BlockFlag !== "undefined") {
                    isCore = cur.build.block.flags.contains(BlockFlag.core);
                }
                if (!isCore) cur.build.damage(20 * dtSec);
            } catch (eLd) {}
        }
    }
}

// =============================================================================
// 13. COUNTERPLAY API (Orbital Sterilization Beacon + Quarantine Containment)
//     & URGENT HUD BANNER + STRIKE PHASE ACCESSOR
// =============================================================================
function scrubNanoMeshRadius(wx, wy, radiusPx, cleanerTeam) {
    var removed = 0;
    if (meshKeys.length === 0) return 0;
    var r2 = radiusPx * radiusPx;
    for (var i = meshKeys.length - 1; i >= 0; i--) {
        var ent = meshByKey[meshKeys[i]];
        if (!ent) continue;
        if (cleanerTeam && ent.team === cleanerTeam) continue;
        var dx = ent.wx - wx;
        var dy = ent.wy - wy;
        if (dx * dx + dy * dy <= r2) {
            removeMeshEnt(ent);
            removed++;
        }
    }
    return removed;
}

function cleanseFerroSabotageUnit(u, amount) {
    if (!u) return false;
    var uid = String(u.id);
    var ov = unitOverrides[uid];
    if (!ov) return false;
    ov.prog -= (amount || 0.45);
    if (ov.prog <= 0) delete unitOverrides[uid];
    return true;
}

function disruptFerroAt(wx, wy, radiusPx, cleanerTeam, power) {
    var pwr = power || 1.0;
    var r2 = radiusPx * radiusPx;
    var summary = { mesh: 0, cores: 0, rifts: 0, worms: 0, hacks: 0 };

    summary.mesh = scrubNanoMeshRadius(wx, wy, radiusPx, cleanerTeam);

    // Damage or vaporize Phoenix Chassis Reconstruction Cores!
    for (var ci = chassisCores.length - 1; ci >= 0; ci--) {
        var cc = chassisCores[ci];
        if (cleanerTeam && cc.team === cleanerTeam) continue;
        var cdx = cc.x - wx;
        var cdy = cc.y - wy;
        if (cdx * cdx + cdy * cdy <= r2) {
            cc.hp -= 420 * pwr;
            if (cc.hp <= 0) {
                chassisCores.splice(ci, 1);
                summary.cores++;
            }
        }
    }

    // Destabilize active Subspace Phase Rifts!
    for (var ri = phaseRifts.length - 1; ri >= 0; ri--) {
        var rf = phaseRifts[ri];
        if (cleanerTeam && rf.team === cleanerTeam) continue;
        var rdx = rf.x - wx;
        var rdy = rf.y - wy;
        if (rdx * rdx + rdy * rdy <= r2) {
            rf.hp -= 650 * pwr;
            if (rf.hp <= 0) {
                phaseRifts.splice(ri, 1);
                summary.rifts++;
            }
        }
    }

    // Purge Nano-Worm viruses on friendly structures inside containment radius!
    for (var wk in wormTargets) {
        if (!Object.prototype.hasOwnProperty.call(wormTargets, wk)) continue;
        var wt = wormTargets[wk];
        if (!wt || !wt.build || wt.build.dead) continue;
        if (cleanerTeam && wt.team === cleanerTeam) continue;
        var wdx = wt.build.x - wx;
        var wdy = wt.build.y - wy;
        if (wdx * wdx + wdy * wdy <= r2) {
            delete wormTargets[wk];
            summary.worms++;
        }
    }

    // Interrupt active Building Nano-Hijacks!
    for (var hk in hackTargets) {
        if (!Object.prototype.hasOwnProperty.call(hackTargets, hk)) continue;
        var ht = hackTargets[hk];
        if (!ht) continue;
        if (cleanerTeam && ht.team === cleanerTeam) continue;
        var hdx = ht.x - wx;
        var hdy = ht.y - wy;
        if (hdx * hdx + hdy * hdy <= r2) {
            ht.prog -= 0.65 * pwr;
            if (ht.prog <= 0) {
                delete hackTargets[hk];
                summary.hacks++;
            }
        }
    }
    return summary;
}

function getUrgentApexBanner(excludeTeam) {
    // 1. Active hostile Subspace Phase Rift
    for (var ri = 0; ri < phaseRifts.length; ri++) {
        var rf = phaseRifts[ri];
        if (excludeTeam && rf.team === excludeTeam) continue;
        var rtx = Math.round(rf.x / (Vars.tilesize || 8));
        var rty = Math.round(rf.y / (Vars.tilesize || 8));
        var rState = (rf.state === "WARNING") ? ("OPENING in " + Math.ceil(rf.timer) + "s") : ("OPEN (" + rf.wavesLeft + " waves)");
        return "[#5ce1ff]FERRO SUBSPACE RIFT — " + rState + "[]\n[white]Coordinates (" + rtx + ", " + rty + ")  |  Anchor HP: " + Math.max(0, Math.round(rf.hp)) + "/" + rf.maxHp;
    }
    // 2. Incoming hostile Orbital Drop-Pod Strike
    for (var oi = 0; oi < orbitalDrops.length; oi++) {
        var od = orbitalDrops[oi];
        if (excludeTeam && od.team === excludeTeam) continue;
        return "[#ffaa3b]INCOMING FERRO ORBITAL DROP-POD (" + Math.ceil(od.timer) + "s)[]\n[white]Impact Zone: (" + od.tx + ", " + od.ty + ") — Brace for EMP Strike Squad!";
    }
    // 3. Fleeing hostile Cloud-Seed Escape Drones
    var seeds = 0;
    for (var si = 0; si < escapeSeeds.length; si++) {
        var es = escapeSeeds[si];
        if (!es || !es.unit || es.unit.dead) continue;
        if (excludeTeam && es.team === excludeTeam) continue;
        seeds++;
    }
    if (seeds > 0) {
        return "[#5ce1ff]CLOUD-SEED PROTOCOL ACTIVE — INTERCEPT SEED-DRONES![]\n[white]Active Escape Seed-Drones: " + seeds + " — Destroy before Nexus reconstruction!";
    }
    return null;
}

function getStrikePhase(team) {
    if (!team) return "SURGE";
    var st = strikeStateByTeam[String(team.id)];
    return st ? st.phase : "SURGE";
}

// =============================================================================
// 14. COOLANT & GEOTHERMAL TERRAIN SYNERGY (Machine Biome Counterpart!)
// =============================================================================
function updateTerrainSynergy(teamSwarms) {
    if (!Vars.world) return;
    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (!sw || sw.nexuses.length === 0) continue;
        var cryoCnt = 0;
        var geoCnt = 0;
        for (var ni = 0; ni < sw.nexuses.length; ni++) {
            var nb = sw.nexuses[ni];
            if (!nb || nb.dead || !nb.tile) continue;
            for (var oy = -10; oy <= 10; oy += 2) {
                for (var ox = -10; ox <= 10; ox += 2) {
                    var t = Vars.world.tile(nb.tile.x + ox, nb.tile.y + oy);
                    if (!t || !t.floor()) continue;
                    var fn = String(t.floor().name || "").toLowerCase();
                    if (fn.indexOf("cryo") >= 0 || fn.indexOf("water") >= 0 || fn.indexOf("ice") >= 0 || fn.indexOf("snow") >= 0) {
                        cryoCnt++;
                    } else if (fn.indexOf("slag") >= 0 || fn.indexOf("magma") >= 0 || fn.indexOf("hotrock") >= 0 || fn.indexOf("vent") >= 0) {
                        geoCnt++;
                    }
                }
            }
        }
        var hasCryo = cryoCnt >= 4;
        var hasGeo = geoCnt >= 4;
        var lbl = (hasCryo && hasGeo) ? "Dual-Phase" : (hasCryo ? "Cryo-Cooled" : (hasGeo ? "Geothermal" : ""));
        terrainSynergyByTeam[tid] = { cryo: hasCryo, geo: hasGeo, label: lbl };
    }
}

function getTerrainSynergy(team) {
    if (!team) return { cryo: false, geo: false, label: "" };
    return terrainSynergyByTeam[String(team.id)] || { cryo: false, geo: false, label: "" };
}

function updateFerroApex(dt, teamSwarms, fRefs, isFerroBlockFn, isFerroUnitFn, findEnemyFn, placeFerroBlockFn) {
    cachedFRefs = fRefs;
    // 60 FPS VFX fades
    for (var bi = hackBeams.length - 1; bi >= 0; bi--) {
        hackBeams[bi].alpha -= dt * 2.4;
        if (hackBeams[bi].alpha <= 0) hackBeams.splice(bi, 1);
    }
    for (var di = dropStreaks.length - 1; di >= 0; di--) {
        dropStreaks[di].alpha -= dt * 1.6;
        if (dropStreaks[di].alpha <= 0) dropStreaks.splice(di, 1);
    }
    for (var ai = staticArcs.length - 1; ai >= 0; ai--) {
        staticArcs[ai].alpha -= dt * 2.6;
        if (staticArcs[ai].alpha <= 0) staticArcs.splice(ai, 1);
    }
    for (var fli = blinkFlashes.length - 1; fli >= 0; fli--) {
        blinkFlashes[fli].alpha -= dt * 2.4;
        if (blinkFlashes[fli].alpha <= 0) blinkFlashes.splice(fli, 1);
    }
    for (var ji = jammerArcs.length - 1; ji >= 0; ji--) {
        jammerArcs[ji].alpha -= dt * 2.8;
        if (jammerArcs[ji].alpha <= 0) jammerArcs.splice(ji, 1);
    }

    if (Vars.net && Vars.net.client()) return;
    bindApexEvents(teamSwarms, isFerroUnitFn, isFerroBlockFn);

    // Smooth 60 FPS flight steering for active Emergency Escape Seed-Drones (zero teleport jitter!)
    if (escapeSeeds.length > 0) {
        if (!seedSteerVec) seedSteerVec = new Vec2();
        for (var esi = 0; esi < escapeSeeds.length; esi++) {
            var es = escapeSeeds[esi];
            if (!es || !es.unit || es.unit.dead) continue;
            var sdx = es.gx - es.unit.x;
            var sdy = es.gy - es.unit.y;
            var sd2 = sdx * sdx + sdy * sdy;
            if (sd2 > 16 * 16) {
                try {
                    var sSpd = (es.unit.type && es.unit.type.speed) ? es.unit.type.speed : 2.6;
                    seedSteerVec.set(sdx, sdy).setLength(sSpd);
                    if (typeof es.unit.movePref === "function") es.unit.movePref(seedSteerVec);
                    else if (typeof es.unit.moveAt === "function") es.unit.moveAt(seedSteerVec);
                    if (typeof es.unit.lookAt === "function") es.unit.lookAt(es.gx, es.gy);
                } catch (eSeedMv) {}
            }
        }
    }

    // Passive Quantum Processor firmware compilation (boosted +25% by Cryo-Cooled terrain!)
    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (!sw || sw.nexuses.length === 0) continue;
        var syn = terrainSynergyByTeam[tid];
        if (sw.processors && sw.processors.length > 0 && Math.random() < dt * 0.45) {
            var ax = AXES[Math.floor(Math.random() * AXES.length)];
            var cryoMult = (syn && syn.cryo) ? 1.25 : 1.0;
            recordFirmwarePressure(sw.team, ax, 3.5 * sw.processors.length * cryoMult, sw.processors.length);
        }
        // Geothermal Tap: passive thermoelectric Salvage trickle!
        if (syn && syn.geo) {
            sw.salvage = Math.min(sw.salvageCap || 600, (sw.salvage || 0) + 2.5 * dt);
        }
    }

    meshSpreadAccum += dt;
    if (meshSpreadAccum >= 0.95) {
        meshSpreadAccum = 0;
        updateNanoMesh(teamSwarms, fRefs, isFerroBlockFn, isFerroUnitFn);
    }

    firmwareAccum += dt;
    if (firmwareAccum >= 0.90) {
        firmwareAccum = 0;
        updateFirmwareCombatEffects(teamSwarms, fRefs, isFerroUnitFn);
    }

    hackAccum += dt;
    if (hackAccum >= 0.45) {
        var hDt = hackAccum;
        hackAccum = 0;
        updateNanoHijacking(hDt, teamSwarms, fRefs, isFerroBlockFn, placeFerroBlockFn);
        updateUnitCyberHijacking(hDt, teamSwarms, fRefs, isFerroUnitFn);
        updatePhoenixReconstruction(hDt, teamSwarms, fRefs);
    }

    jammerTickAccum += dt;
    jammerBulletAccum += dt;
    if (jammerTickAccum >= 0.42 || jammerBulletAccum >= 0.14) {
        var doBul = (jammerBulletAccum >= 0.14);
        var jDt = (jammerTickAccum >= 0.42) ? jammerTickAccum : 0;
        if (jDt > 0) jammerTickAccum = 0;
        if (doBul) jammerBulletAccum = 0;
        if (jDt > 0 || doBul) {
            updateJammerSpires(jDt > 0 ? jDt : 0.14, teamSwarms, doBul);
        }
    }

    lidarAccum += dt;
    if (lidarAccum >= 0.60) {
        var lDt = lidarAccum;
        lidarAccum = 0;
        updateLidarDesignators(lDt, teamSwarms);
    }

    specialAccum += dt;
    if (specialAccum >= 0.35) {
        var sDt = specialAccum;
        specialAccum = 0;
        updateSpecialOperations(sDt, teamSwarms, fRefs, findEnemyFn, placeFerroBlockFn);
        updateKillSats(sDt, teamSwarms, fRefs, findEnemyFn);
    }

    carrierAccum += dt;
    if (carrierAccum >= 0.85) {
        var cDt = carrierAccum;
        carrierAccum = 0;
        updateCarrierAndTitanGimmicks(cDt, teamSwarms, fRefs, isFerroUnitFn);
    }

    terrainAccum += dt;
    if (terrainAccum >= 5.0) {
        terrainAccum = 0;
        updateTerrainSynergy(teamSwarms);
    }
}

function drawFerroApexEffects(teamSwarms) {
    if (!Vars.state || !Vars.state.isPlaying()) return;
    ensureColors();
    if (!COL.ready) return;

    var hasHacks = false;
    for (var hk0 in hackTargets) { if (Object.prototype.hasOwnProperty.call(hackTargets, hk0)) { hasHacks = true; break; } }
    var hasOv = false;
    for (var uk0 in unitOverrides) { if (Object.prototype.hasOwnProperty.call(unitOverrides, uk0)) { hasOv = true; break; } }
    var hasWorms = false;
    for (var wk0 in wormTargets) { if (Object.prototype.hasOwnProperty.call(wormTargets, wk0)) { hasWorms = true; break; } }
    var hasLidar = false;
    for (var lk0 in lidarLocksByTeam) { if (Object.prototype.hasOwnProperty.call(lidarLocksByTeam, lk0)) { hasLidar = true; break; } }
    var hasMan = false;
    for (var mk0 in manualStrikeByTeam) { if (Object.prototype.hasOwnProperty.call(manualStrikeByTeam, mk0)) { hasMan = true; break; } }

    if (meshKeys.length === 0 && !hasHacks && !hasOv && !hasWorms && !hasLidar && !hasMan &&
        hackBeams.length === 0 && orbitalDrops.length === 0 && dropStreaks.length === 0 &&
        phaseRifts.length === 0 && escapeSeeds.length === 0 && blinkFlashes.length === 0 &&
        jammerArcs.length === 0 && killSats.length === 0 && chassisCores.length === 0 && staticArcs.length === 0) return;

    try {
        var cam = Core.camera;
        if (!cam) return;
        var camX = cam.position.x;
        var camY = cam.position.y;
        var hw = cam.width * 0.5 + 96;
        var hh = cam.height * 0.5 + 96;
        var tNow = Time.time;
        var pulse = 0.5 + 0.5 * Math.sin(tNow / 14.0);
        var ts = Vars.tilesize;

        // 1. NANO-MESH CIRCUIT FLOOR (drawn cleanly on Layer.floor + 0.6!)
        if (meshKeys.length > 0) {
            Draw.z((Layer.floor || 10) + 0.6);
            var minCx = Math.floor((camX - hw) / (ts * 16));
            var maxCx = Math.floor((camX + hw) / (ts * 16));
            var minCy = Math.floor((camY - hh) / (ts * 16));
            var maxCy = Math.floor((camY + hh) / (ts * 16));
            for (var cy = minCy; cy <= maxCy; cy++) {
                for (var cx = minCx; cx <= maxCx; cx++) {
                    var bkt = meshChunks[cx + "," + cy];
                    if (!bkt) continue;
                    for (var mi = 0; mi < bkt.length; mi++) {
                        var me = bkt[mi];
                        var shimmer = 0.5 + 0.5 * Math.sin(tNow * 0.06 + me.phase);
                        Draw.color(COL.cyn0);
                        Draw.alpha(0.24 + shimmer * 0.10);
                        Fill.rect(me.wx, me.wy, ts - 0.6, ts - 0.6);
                        Draw.color(shimmer > 0.7 ? COL.cyn2 : COL.cyn1);
                        Draw.alpha(0.28 + shimmer * 0.28);
                        Lines.stroke(0.75);
                        Lines.poly(me.wx, me.wy, 6, 3.2, 0);
                    }
                }
            }
        }

        // 2. HIGH-VISIBILITY CYBER-WARFARE, KILL-SAT, PHOENIX, JAMMER, LIDAR & BLINK VFX
        Draw.z(Layer.effect);

        // 2a. Nano-Hijacking & Cyber-Override Beams
        for (var bi = 0; bi < hackBeams.length; bi++) {
            var bm = hackBeams[bi];
            Draw.color(bm.isUnit ? COL.cyn3 : COL.amb2);
            Draw.alpha(bm.alpha * 0.85);
            Lines.stroke(1.6 * bm.alpha);
            Lines.line(bm.x1, bm.y1, bm.x2, bm.y2);
        }

        // 2b. Building Nano-Hijack Progress Rings
        for (var hk in hackTargets) {
            if (!Object.prototype.hasOwnProperty.call(hackTargets, hk)) continue;
            var ht = hackTargets[hk];
            if (!ht || !ht.build || ht.build.dead) continue;
            if (Math.abs(ht.x - camX) > hw || Math.abs(ht.y - camY) > hh) continue;
            var rH = (ht.size * ts * 0.55) + 2;
            Draw.color(COL.cyn2);
            Draw.alpha(0.75);
            Lines.stroke(1.6);
            Lines.poly(ht.x, ht.y, 6, rH, (tNow * 1.4) % 360);
            Draw.color(COL.amb2);
            Draw.alpha(0.95);
            Lines.stroke(2.2);
            Lines.arc(ht.x, ht.y, rH + 2.5, Math.min(1.0, ht.prog));
        }

        // 2c. Unit Cyber-Override Progress Rings
        for (var uk in unitOverrides) {
            if (!Object.prototype.hasOwnProperty.call(unitOverrides, uk)) continue;
            var uo = unitOverrides[uk];
            if (!uo || !uo.unit || uo.unit.dead) continue;
            var ux = uo.unit.x, uy = uo.unit.y;
            if (Math.abs(ux - camX) > hw || Math.abs(uy - camY) > hh) continue;
            var ur = (uo.unit.hitSize || 12) * 0.8 + 4;
            Draw.color(COL.cyn3);
            Draw.alpha(0.90);
            Lines.stroke(2.0);
            Lines.arc(ux, uy, ur, Math.min(1.0, uo.prog));
        }

        // 2d. Nano-Worm Virus Infected Structures
        for (var wk in wormTargets) {
            if (!Object.prototype.hasOwnProperty.call(wormTargets, wk)) continue;
            var wt = wormTargets[wk];
            if (!wt || !wt.build || wt.build.dead) continue;
            if (Math.abs(wt.build.x - camX) > hw || Math.abs(wt.build.y - camY) > hh) continue;
            Draw.color(COL.mint);
            Draw.alpha(0.55 + pulse * 0.35);
            Lines.stroke(1.3);
            Lines.poly(wt.build.x, wt.build.y, 4, (wt.build.block.size || 2) * 4.5 + pulse * 2.5, -(tNow * 2.5) % 360);
        }

        // 2e. Orbital Drop-Pod Crosshair Telegraphs & Re-Entry Streaks
        for (var oi = 0; oi < orbitalDrops.length; oi++) {
            var od = orbitalDrops[oi];
            if (Math.abs(od.x - camX) > hw || Math.abs(od.y - camY) > hh) continue;
            var frac = 1.0 - Math.max(0, od.timer / Math.max(0.1, od.maxTimer));
            var rad = 46 * (1.0 - frac * 0.55);
            Draw.color(COL.amb2);
            Draw.alpha(0.55 + pulse * 0.40);
            Lines.stroke(2.0);
            Lines.circle(od.x, od.y, rad);
            Lines.line(od.x - rad - 6, od.y, od.x + rad + 6, od.y);
            Lines.line(od.x, od.y - rad - 6, od.x, od.y + rad + 6);
            Draw.color(COL.cyn3);
            Draw.alpha(0.85);
            Lines.poly(od.x, od.y, 6, 12 + frac * 14, (tNow * 3.0) % 360);
        }
        for (var di = 0; di < dropStreaks.length; di++) {
            var ds = dropStreaks[di];
            Draw.color(COL.amb2);
            Draw.alpha(ds.alpha * 0.85);
            Lines.stroke(5.0 * ds.alpha);
            Lines.line(ds.x + 80 * ds.alpha, ds.y + 220 * ds.alpha, ds.x, ds.y);
            Draw.color(COL.cyn3);
            Draw.alpha(ds.alpha);
            Lines.stroke(2.2 * ds.alpha);
            Lines.line(ds.x + 80 * ds.alpha, ds.y + 220 * ds.alpha, ds.x, ds.y);
            Lines.circle(ds.x, ds.y, (1.0 - ds.alpha) * 96);
        }

        // 2f. Subspace Phase Rifts (Spinning Dual-Hex Cyan Singularity Portals!)
        for (var ri = 0; ri < phaseRifts.length; ri++) {
            var rf = phaseRifts[ri];
            if (Math.abs(rf.x - camX) > hw || Math.abs(rf.y - camY) > hh) continue;
            var isOpen = (rf.state === "OPEN");
            var rRad = isOpen ? (24 + pulse * 5) : (12 + (1.0 - rf.timer / 6.0) * 14);
            Draw.color(COL.cyn1);
            Draw.alpha(isOpen ? 0.35 : 0.20);
            Fill.poly(rf.x, rf.y, 6, rRad, (tNow * 1.8) % 360);
            Draw.color(isOpen ? COL.cyn3 : COL.cyn2);
            Draw.alpha(0.85);
            Lines.stroke(isOpen ? 2.6 : 1.8);
            Lines.poly(rf.x, rf.y, 6, rRad, (tNow * 2.2) % 360);
            Draw.color(COL.amb2);
            Draw.alpha(0.75);
            Lines.stroke(1.4);
            Lines.poly(rf.x, rf.y, 6, rRad * 0.65, -(tNow * 3.1) % 360);
        }

        // 2g. Emergency Escape Seed-Drones (Glowing Cyan Shield Halos!)
        for (var si = 0; si < escapeSeeds.length; si++) {
            var es = escapeSeeds[si];
            if (!es.unit || es.unit.dead) continue;
            Draw.color(COL.cyn3);
            Draw.alpha(0.75 + pulse * 0.25);
            Lines.stroke(1.6);
            Lines.poly(es.unit.x, es.unit.y, 6, 13 + pulse * 2.5, (tNow * 2.5) % 360);
        }

        // 2h. Orbiting Ion Kill-Sats (Tracking Reticle, Lock-On Laser & Blazing Sweeping Ion Beam!)
        for (var ki = 0; ki < killSats.length; ki++) {
            var sat = killSats[ki];
            if (Math.abs(sat.x - camX) > hw + 120 || Math.abs(sat.y - camY) > hh + 120) continue;
            if (sat.state === "TRACK") {
                Draw.color(COL.cyn2);
                Draw.alpha(0.32 + pulse * 0.20);
                Lines.stroke(1.2);
                Lines.poly(sat.x, sat.y, 6, 16, (tNow * 1.2) % 360);
                Lines.circle(sat.x, sat.y, 6);
            } else if (sat.state === "LOCK") {
                Draw.color(COL.amb2);
                Draw.alpha(0.65 + pulse * 0.35);
                Lines.stroke(1.8);
                Lines.circle(sat.x, sat.y, 24 - (1.6 - sat.timer) * 8);
                Lines.line(sat.x, sat.y + 260, sat.x, sat.y);
                Lines.poly(sat.x, sat.y, 4, 14, (tNow * 4.0) % 360);
            } else {
                var bW = (sat.stage >= 4) ? 14 : 10;
                Draw.color(COL.cyn2);
                Draw.alpha(0.45 + pulse * 0.25);
                Lines.stroke(bW + pulse * 4);
                Lines.line(sat.x + 28, sat.y + 300, sat.x, sat.y);
                Fill.circle(sat.x, sat.y, (sat.stage >= 4 ? 26 : 18) + pulse * 6);
                Draw.color(COL.cyn3);
                Draw.alpha(0.95);
                Lines.stroke(bW * 0.45);
                Lines.line(sat.x + 28, sat.y + 300, sat.x, sat.y);
                Fill.circle(sat.x, sat.y, 10 + pulse * 3);
                if (sat.stage >= 4) {
                    Draw.color(COL.amb2);
                    Draw.alpha(0.75);
                    Lines.stroke(2.4);
                    Lines.line(sat.x - 16, sat.y + 300, sat.x - 14, sat.y);
                    Lines.line(sat.x + 44, sat.y + 300, sat.x + 14, sat.y);
                }
            }
        }

        // 2i. Phoenix Chassis Reconstruction Cores (Floating Holographic Blueprint + Assembly Arc!)
        for (var ci = 0; ci < chassisCores.length; ci++) {
            var cc = chassisCores[ci];
            if (Math.abs(cc.x - camX) > hw || Math.abs(cc.y - camY) > hh) continue;
            var cRad = cc.isBoss ? 22 : 12;
            Draw.color(COL.cyn1);
            Draw.alpha(0.25 + cc.prog * 0.35);
            Fill.poly(cc.x, cc.y, 6, cRad * (0.5 + 0.5 * cc.prog), (tNow * 1.5) % 360);
            Draw.color(COL.mint);
            Draw.alpha(0.85);
            Lines.stroke(cc.isBoss ? 2.4 : 1.6);
            Lines.poly(cc.x, cc.y, 6, cRad, (tNow * 2.0) % 360);
            Draw.color(COL.cyn3);
            Draw.alpha(0.95);
            Lines.stroke(2.0);
            Lines.arc(cc.x, cc.y, cRad + 3.5, Math.min(1.0, cc.prog));
        }

        // 2j. Chain-Static EM Induction Arcs, Phoenix Welds & Titan Capacitor Tethers!
        for (var ai = 0; ai < staticArcs.length; ai++) {
            var ar = staticArcs[ai];
            var mx = (ar.x1 + ar.x2) * 0.5 + Math.sin(tNow * 0.5 + ai * 2.3) * (ar.kind === 0 ? 7.0 : 2.5);
            var my = (ar.y1 + ar.y2) * 0.5 + Math.cos(tNow * 0.45 + ai * 1.9) * (ar.kind === 0 ? 7.0 : 2.5);
            Draw.color(ar.kind === 1 ? COL.mint : (ar.kind === 2 ? COL.amb2 : COL.cyn3));
            Draw.alpha(ar.alpha * 0.88);
            Lines.stroke((ar.kind === 0 ? 2.1 : 1.6) * ar.alpha);
            Lines.line(ar.x1, ar.y1, mx, my);
            Lines.line(mx, my, ar.x2, ar.y2);
        }

        // 2k. Ferro-Wraith Phase-Blink & Volt EMP Flash Streaks!
        for (var fli = 0; fli < blinkFlashes.length; fli++) {
            var bf = blinkFlashes[fli];
            Draw.color(bf.isAmber ? COL.amb2 : COL.cyn2);
            Draw.alpha(bf.alpha * 0.80);
            Lines.stroke(2.6 * bf.alpha);
            Lines.line(bf.x1, bf.y1, bf.x2, bf.y2);
            Draw.color(bf.isAmber ? COL.amb3 : COL.cyn3);
            Draw.alpha(bf.alpha);
            Lines.stroke(1.4 * bf.alpha);
            Lines.poly(bf.x2, bf.y2, 6, 8 + (1.0 - bf.alpha) * 28, (tNow * 3.0) % 360);
        }

        // 2l. EW Jammer Spire Disruption Arcs!
        for (var ji = 0; ji < jammerArcs.length; ji++) {
            var ja = jammerArcs[ji];
            Draw.color(COL.cyn2);
            Draw.alpha(ja.alpha * 0.72);
            Lines.stroke(1.6 * ja.alpha);
            Lines.line(ja.x1, ja.y1, ja.x2, ja.y2);
            Draw.color(COL.cyn3);
            Draw.alpha(ja.alpha * 0.85);
            Lines.poly(ja.x2, ja.y2, 4, 7 + (1.0 - ja.alpha) * 6, (tNow * 4.5) % 360);
        }

        // 2m. LIDAR Target Designator Lock Beams & Painted Diamond Reticle!
        for (var lTid in lidarLocksByTeam) {
            if (!Object.prototype.hasOwnProperty.call(lidarLocksByTeam, lTid)) continue;
            var lk = lidarLocksByTeam[lTid];
            if (!lk || !lk.build || lk.build.dead) continue;
            if (Math.abs(lk.x - camX) <= hw + 120 && Math.abs(lk.y - camY) <= hh + 120) {
                Draw.color(COL.amb2);
                Draw.alpha(0.32 + pulse * 0.25);
                Lines.stroke(1.2);
                Lines.line(lk.spireX, lk.spireY, lk.x, lk.y);
                Draw.color(COL.amb2);
                Draw.alpha(0.85);
                Lines.stroke(1.8);
                Lines.poly(lk.x, lk.y, 4, 15 + pulse * 3, 45);
                Draw.color(COL.cyn3);
                Draw.alpha(0.90);
                Lines.stroke(1.2);
                Lines.poly(lk.x, lk.y, 4, 9, (tNow * 2.4) % 360);
            }
        }

        // 2n. Player Manual Ping Strike Target Beacon!
        for (var mTid in manualStrikeByTeam) {
            if (!Object.prototype.hasOwnProperty.call(manualStrikeByTeam, mTid)) continue;
            var ms = manualStrikeByTeam[mTid];
            if (!ms || ms.timer <= 0) continue;
            if (Math.abs(ms.x - camX) > hw || Math.abs(ms.y - camY) > hh) continue;
            Draw.color(COL.cyn3);
            Draw.alpha(0.85);
            Lines.stroke(2.0);
            Lines.circle(ms.x, ms.y, 18 + pulse * 4);
            Lines.line(ms.x - 24, ms.y, ms.x + 24, ms.y);
            Lines.line(ms.x, ms.y - 24, ms.x, ms.y + 24);
            Draw.color(COL.amb2);
            Draw.alpha(0.90);
            Lines.stroke(2.2);
            Lines.arc(ms.x, ms.y, 24, Math.max(0.05, ms.timer / Math.max(1, ms.maxTimer)));
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (eDraw) {}
}

function getApexSummary(team) {
    if (!team) return null;
    var tid = String(team.id);
    var fw = firmwareByTeam[tid];
    var st = getTeamStats(tid);
    var swWave = strikeStateByTeam[tid];
    var syn = terrainSynergyByTeam[tid] || { cryo: false, geo: false, label: "" };
    var meshCnt = 0;
    for (var i = 0; i < meshKeys.length; i++) {
        var e = meshByKey[meshKeys[i]];
        if (e && e.team === team) meshCnt++;
    }
    var satCnt = 0;
    for (var k = 0; k < killSats.length; k++) {
        if (killSats[k].tid === tid) satCnt++;
    }
    var chCnt = 0;
    for (var c = 0; c < chassisCores.length; c++) {
        if (chassisCores[c].tid === tid) chCnt++;
    }
    return {
        meshTiles: meshCnt,
        firmwareTiers: fw ? fw.totalTiers : 0,
        fwTag: buildFirmwareTag(fw),
        bHacks: st.bHacks,
        uHacks: st.uHacks,
        drops: st.drops,
        rifts: st.rifts,
        worms: st.worms,
        seeds: st.seeds,
        satBeams: st.satBeams,
        phoenixRevives: st.phoenixRevives,
        staticArcs: st.staticArcs,
        interceptors: st.interceptors,
        voltBursts: st.voltBursts,
        wraithBlinks: st.wraithBlinks,
        tachyonStrikes: st.tachyonStrikes,
        jammedTurrets: st.jammedTurrets,
        jammedShots: st.jammedShots,
        lidarLocks: st.lidarLocks,
        fwActions: st.fwActions,
        hasLidarLock: !!getLidarLock(team),
        hasManualPing: !!getManualStrikeTarget(team),
        activeSats: satCnt,
        activeChassis: chCnt,
        activeRifts: phaseRifts.length,
        activeDrops: orbitalDrops.length,
        synergy: syn.label,
        wavePhase: swWave ? swWave.phase : "SURGE"
    };
}

function exportApexPersist() {
    var out = {};
    var hasAny = false;
    for (var tid in firmwareByTeam) {
        if (!Object.prototype.hasOwnProperty.call(firmwareByTeam, tid)) continue;
        out[tid] = { fw: firmwareByTeam[tid], st: statsByTeam[tid] || null };
        hasAny = true;
    }
    return hasAny ? out : null;
}

function importApexPersist(data) {
    if (!data || typeof data !== "object") return;
    for (var tid in data) {
        if (!Object.prototype.hasOwnProperty.call(data, tid)) continue;
        var entry = data[tid];
        if (!entry) continue;
        if (entry.fw) firmwareByTeam[tid] = entry.fw;
        if (entry.st) statsByTeam[tid] = entry.st;
    }
}

function resetWorld() {
    meshByKey = {};
    meshKeys = [];
    meshChunks = {};
    meshMaintCursor = 0;
    firmwareByTeam = {};
    hackTargets = {};
    hackBeams = [];
    unitOverrides = {};
    hijackedCountByTeam = {};
    wormTargets = {};
    orbitalDrops = [];
    dropStreaks = [];
    phaseRifts = [];
    escapeSeeds = [];
    strikeStateByTeam = {};
    killSats = [];
    chassisCores = [];
    reconstructedUnitIds = {};
    bossChassisCdByTeam = {};
    staticArcs = [];
    blinkFlashes = [];
    jammerArcs = [];
    lidarLocksByTeam = {};
    manualStrikeByTeam = {};
    terrainSynergyByTeam = {};
    unitAbilityCd = {};
    statsByTeam = {};
    meshSpreadAccum = 0;
    meshUnitAccum = 0;
    hackAccum = 0;
    specialAccum = 0;
    carrierAccum = 0;
    terrainAccum = 0;
    firmwareAccum = 0;
    jammerTickAccum = 0;
    jammerBulletAccum = 0;
    lidarAccum = 0;
    curJamTeam = null;
}

module.exports = {
    updateFerroApex: updateFerroApex,
    drawFerroApexEffects: drawFerroApexEffects,
    recordFirmwarePressure: recordFirmwarePressure,
    getFirmwareTier: getFirmwareTier,
    getFirmwareBonus: getFirmwareBonus,
    getTerrainSynergy: getTerrainSynergy,
    triggerEscapeSeedDrones: triggerEscapeSeedDrones,
    triggerVoltEmpBurst: triggerVoltEmpBurst,
    setManualStrikeTarget: setManualStrikeTarget,
    getManualStrikeTarget: getManualStrikeTarget,
    getPriorityTargetForTeam: getPriorityTargetForTeam,
    getLidarLock: getLidarLock,
    scrubNanoMeshRadius: scrubNanoMeshRadius,
    cleanseFerroSabotageUnit: cleanseFerroSabotageUnit,
    disruptFerroAt: disruptFerroAt,
    getUrgentApexBanner: getUrgentApexBanner,
    getStrikePhase: getStrikePhase,
    getApexSummary: getApexSummary,
    exportApexPersist: exportApexPersist,
    importApexPersist: importApexPersist,
    resetWorld: resetWorld
};
