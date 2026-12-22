// Neoplasm: Living Infection + Apex - Living Larvae & Adaptive Metamorphosis Cocoons (v2.4.1)
// - Cardius Hearts brood wriggling segmented Neoplasm Larvae around the nest
// - Large enemies killed on Vascular Creep or while Bio-Rotted can burst out fresh Larvae
// - Larvae forage across Vascular Creep and consume loose Biomass Clusters to accelerate maturation
// - Mature Larvae curl into stationary, killable Metamorphosis Cocoons (aborted by Quarantine Pylons!)
// - Cocoons hatch into evolution-adapted Neoplasm units driven by Colony Stage & active Specialization
//   (works in Campaign, Custom, Multiplayer & standalone Sandbox!)
// Strictly ES5 / Rhino / Mindustry 160.7+ / Android 14+ safe (zero per-tick proxy allocations).

var config = require("na-config");
var colonyMod = require("na-colony");
var evoMod = require("na-evolution");
var creepMod = require("na-creep");
var biomassMod = require("na-biomass");
var campaignMod = require("na-campaign");

var MAX_LARVAE_PER_HEART = 3;
var MAX_LARVAE_PER_COLONY = 12;
var MAX_COCOONS_PER_COLONY = 6;
var MATURE_TIME_SEC = 18.0;
var COCOON_TIME_SEC = 9.0;

var eventsHooked = false;
var broodAccum = 0;
var logicAccum = 0;
var steerAccum = 0;

var larvaStateById = {}; // uid -> { unit, age, matureTarget, fed, wanderX, wanderY, nextWanderAt, cocooning, cocoonProg, cocoonDur, morphKey, morphLabel }
var morphRings = [];     // { x, y, radius, maxRadius, alpha, isFeed }
var broodTimerByTeam = {}; // tid -> sec accumulator
var cocoonReg = null;
var cocoonRegTries = 0;
var tmpVec = null;

function ensureVec() {
    if (!tmpVec) tmpVec = new Vec2();
    return tmpVec;
}

function getCocoonRegion() {
    if (cocoonReg || cocoonRegTries >= 5) return cocoonReg;
    if (typeof Core === "undefined" || !Core.atlas) return null;
    cocoonRegTries++;
    try {
        var r1 = Core.atlas.find("restored-mind-neoplasm-larva-cocoon");
        if (r1 && r1.found && r1.found()) { cocoonReg = r1; return cocoonReg; }
    } catch (e1) {}
    try {
        var r2 = Core.atlas.find("neoplasm-larva-cocoon");
        if (r2 && r2.found && r2.found()) { cocoonReg = r2; return cocoonReg; }
    } catch (e2) {}
    return null;
}

function isUnitValid(u) {
    if (!u || u.dead || !u.type || !u.team) return false;
    try {
        if (typeof u.isValid === "function" && !u.isValid()) return false;
    } catch (eV) {}
    return true;
}

function isTileWalkable(tx, ty) {
    if (!Vars.world) return false;
    if (tx < 2 || ty < 2 || tx >= Vars.world.width() - 2 || ty >= Vars.world.height() - 2) return false;
    var t = Vars.world.tile(tx, ty);
    if (!t || t.solid()) return false;
    var fl = t.floor();
    if (fl && ((fl.isDeep && fl.isDeep()) || (typeof fl.damageTaken === "number" && fl.damageTaken > 0))) return false;
    return true;
}

function findSpawnPointNear(wx, wy, minR, maxR) {
    var ts = Vars.tilesize;
    for (var attempt = 0; attempt < 10; attempt++) {
        var ang = Math.random() * Math.PI * 2.0;
        var rad = minR + Math.random() * (maxR - minR);
        var sx = wx + Math.cos(ang) * rad;
        var sy = wy + Math.sin(ang) * rad;
        var tx = Math.floor(sx / ts);
        var ty = Math.floor(sy / ts);
        if (isTileWalkable(tx, ty)) return { x: sx, y: sy };
    }
    return null;
}

function countTeamLarvae(team, onlyCocoons) {
    var cnt = 0;
    for (var id in larvaStateById) {
        if (!Object.prototype.hasOwnProperty.call(larvaStateById, id)) continue;
        var st = larvaStateById[id];
        if (!st || !isUnitValid(st.unit) || st.unit.team !== team) continue;
        if (onlyCocoons && !st.cocooning) continue;
        cnt++;
    }
    return cnt;
}

function spawnLarvaAt(team, wx, wy, col) {
    var refs = colonyMod.refs;
    if (!refs.larvaUnit || !team) return null;
    try {
        if (refs.larvaUnit.isBanned && refs.larvaUnit.isBanned()) return null;
    } catch (eBan) {}

    if (col && campaignMod.isCampaignPacingActive() && !colonyMod.isTeamUnderGlobalBioCap(team, col)) {
        return null;
    }
    var cur = countTeamLarvae(team, false);
    var heartCap = col ? Math.min(MAX_LARVAE_PER_COLONY, Math.max(3, (col.hearts | 0) * MAX_LARVAE_PER_HEART)) : 8;
    if (cur >= heartCap) return null;

    var pt = findSpawnPointNear(wx, wy, 14, 34);
    if (!pt) return null;

    var u = null;
    try {
        u = refs.larvaUnit.spawn(team, pt.x, pt.y);
    } catch (eSp) {
        u = null;
    }
    if (!u || u.dead) return null;

    colonyMod.registerSpawnedBioUnit(u);
    ensureLarvaState(u);
    return u;
}

function ensureLarvaState(u) {
    var uid = u.id;
    var st = larvaStateById[uid];
    if (!st) {
        st = {
            unit: u,
            age: 0,
            matureTarget: MATURE_TIME_SEC * (0.85 + Math.random() * 0.30),
            fed: false,
            wanderX: u.x,
            wanderY: u.y,
            nextWanderAt: 0,
            cocooning: false,
            cocoonX: u.x,
            cocoonY: u.y,
            cocoonProg: 0,
            cocoonDur: COCOON_TIME_SEC,
            morphType: null,
            morphCount: 1,
            morphLabel: "Blight Mite"
        };
        larvaStateById[uid] = st;
    } else {
        st.unit = u;
    }
    return st;
}

// Adaptive Metamorphosis Picker: selects unit based on Colony Stage, Feeding & active Evolution Specialization!
function pickMetamorphosisTarget(u, st, col) {
    var refs = colonyMod.refs;
    var team = u.team;
    var stage = col ? (col.stage | 0) : 2;
    var spec = evoMod.getSpecialization(team);
    var fortT = evoMod.getTraitTier(team, "fortress");
    var thermT = evoMod.getTraitTier(team, "thermal");
    var aaT = evoMod.getTraitTier(team, "antiAir");
    var swT = evoMod.getTraitTier(team, "swarm");
    var contT = evoMod.getTraitTier(team, "containment");
    var secProf = campaignMod.isCampaignPacingActive() ? campaignMod.getSectorProfile() : null;
    var allowInf = (!secProf || secProf.allowAssimilate !== false);

    function underCap(uType, maxCnt) {
        if (!uType) return false;
        try {
            if (uType.isBanned && uType.isBanned()) return false;
            return team.data().countType(uType) < maxCnt;
        } catch (eC) {
            return true;
        }
    }

    // Well-fed Stage 3+ Larva can morph into a Subterranean Lurker, Brood Weaver, or Spore Matriarch!
    if (st.fed && stage >= 3 && refs.lurkerUnit && (spec === "saboteur" || contT >= 2) && underCap(refs.lurkerUnit, 5) && Math.random() < 0.34) {
        return { type: refs.lurkerUnit, count: 1, dur: 11.5, label: "Subterranean Lurker" };
    }
    if (st.fed && stage >= 3 && refs.weaverUnit && underCap(refs.weaverUnit, 3) && Math.random() < 0.25) {
        return { type: refs.weaverUnit, count: 1, dur: 11.5, label: "Brood Weaver" };
    }
    if (st.fed && stage >= 3 && refs.matriarchUnit && underCap(refs.matriarchUnit, 3) && Math.random() < 0.25) {
        return { type: refs.matriarchUnit, count: 1, dur: 12.5, label: "Spore Matriarch" };
    }

    // Specialization-driven adaptive morphing (Stage 2+ or Sandbox!)
    if (stage >= 2) {
        if ((spec === "saboteur" || contT >= 2) && allowInf && refs.infectorUnit && underCap(refs.infectorUnit, 8)) {
            return { type: refs.infectorUnit, count: 1, dur: 9.5, label: "Spore Infector" };
        }
        if ((spec === "juggernaut" || fortT >= 2) && refs.ramUnit && underCap(refs.ramUnit, 5) && Math.random() < 0.55) {
            return { type: refs.ramUnit, count: 1, dur: 11.0, label: "Carrion Ram" };
        }
        if ((spec === "skyraider" || spec === "pyrophile" || thermT >= 2) && aaT < 3 && refs.waspUnit && underCap(refs.waspUnit, 8) && Math.random() < 0.65) {
            return { type: refs.waspUnit, count: 1, dur: 9.0, label: "Blight Wasp" };
        }
        if ((spec === "predator" || swT >= 2) && refs.miteUnit && underCap(refs.miteUnit, 18)) {
            return { type: refs.miteUnit, count: 2, dur: 8.0, label: "Twin Blight Mites" };
        }
        if ((fortT >= 1 || aaT >= 2 || st.fed) && refs.viperUnit && underCap(refs.viperUnit, 8) && Math.random() < 0.55) {
            return { type: refs.viperUnit, count: 1, dur: 9.5, label: "Viper Siphon" };
        }
    }

    // Reliable baseline morph: Blight Mite (or Viper Siphon if fed at Stage 2+)
    if (st.fed && stage >= 2 && refs.viperUnit && underCap(refs.viperUnit, 8)) {
        return { type: refs.viperUnit, count: 1, dur: 9.0, label: "Viper Siphon" };
    }
    return { type: refs.miteUnit, count: 1, dur: 7.5, label: "Blight Mite" };
}

function beginCocooning(u, st, col) {
    if (countTeamLarvae(u.team, true) >= MAX_COCOONS_PER_COLONY) return false;
    var pick = pickMetamorphosisTarget(u, st, col);
    if (!pick || !pick.type) return false;

    st.cocooning = true;
    st.cocoonX = u.x;
    st.cocoonY = u.y;
    st.cocoonProg = 0;
    st.cocoonDur = pick.dur;
    st.morphType = pick.type;
    st.morphCount = pick.count || 1;
    st.morphLabel = pick.label;

    // Give the stationary chrysalis a modest protective shell (killable counterplay!)
    try {
        if (typeof u.shield === "number") u.shield = Math.max(u.shield, 240);
        if (u.vel) u.vel.set(0, 0);
    } catch (eSh) {}

    if (morphRings.length < 18) {
        morphRings.push({ x: u.x, y: u.y, radius: 6, maxRadius: 34, alpha: 0.9, isFeed: true });
    }
    return true;
}

function finishMetamorphosis(u, st, col) {
    if (!isUnitValid(u) || !st || !st.morphType) return;

    var team = u.team;
    var ux = u.x;
    var uy = u.y;
    var uRot = (typeof u.rotation === "number") ? u.rotation : 90;
    var uid = u.id;
    var mType = st.morphType;
    var mCount = st.morphCount || 1;

    // Respect Campaign global bio-cap before hatching
    if (col && campaignMod.isCampaignPacingActive() && !colonyMod.isTeamUnderGlobalBioCap(team, col)) {
        st.cocoonProg = 0.75; // Pause gently until army slot opens
        return;
    }

    var spawnedAny = false;
    for (var k = 0; k < mCount; k++) {
        try {
            var ox = (mCount > 1) ? ((k === 0 ? -10 : 10)) : 0;
            var oy = (mCount > 1) ? ((k === 0 ? -6 : 6)) : 0;
            var nu = mType.spawn(team, ux + ox, uy + oy);
            if (nu && !nu.dead) {
                try { nu.rotation = uRot; } catch (eR) {}
                if (col && col.adrenal && colonyMod.refs.frenzyStatus && nu.apply) {
                    try { nu.apply(colonyMod.refs.frenzyStatus, 360); } catch (eFr) {}
                }
                colonyMod.registerSpawnedBioUnit(nu);
                spawnedAny = true;
            }
        } catch (eSp) {}
    }

    if (spawnedAny) {
        delete larvaStateById[uid];
        try { u.remove(); } catch (eRm) { try { u.kill(); } catch (eKl) {} }

        try {
            var hFx = colonyMod.getHatchEffect();
            if (hFx) hFx.at(ux, uy);
        } catch (eFx) {}
        if (morphRings.length < 18) {
            morphRings.push({ x: ux, y: uy, radius: 8, maxRadius: 56, alpha: 0.95, isFeed: false });
        }
        colonyMod.chargeAdrenal(team, 0.025);
    }
}

function isInsideEnemyPylon(u, snap) {
    if (!snap || !snap.pylons || snap.pylons.length === 0) return false;
    var r2 = 132 * 132;
    for (var i = 0; i < snap.pylons.length; i++) {
        var py = snap.pylons[i];
        if (!py || !py.build || py.build.dead || py.team === u.team) continue;
        var dx = u.x - py.x;
        var dy = u.y - py.y;
        if (dx * dx + dy * dy <= r2) return true;
    }
    return false;
}

function updateHeartBrooding(snap, dtSec) {
    if (!snap || !snap.teamList || snap.teamList.length === 0) return;

    var campPace = campaignMod.getCampaignPaceDivisor();
    for (var i = 0; i < snap.teamList.length; i++) {
        var col = snap.teamList[i];
        if (!col || col.hearts <= 0 || col.stage < 2 || !col.autoExpand) continue;
        var tid = String(col.team.id);
        var swMult = (evoMod.getSpecialization(col.team) === "predator") ? 1.35 : (evoMod.getTraitTier(col.team, "swarm") >= 2 ? 1.20 : 1.0);
        var adrMult = col.adrenal ? 1.35 : 1.0;
        var interval = Math.max(10.0, (22.0 * campPace) / (swMult * adrMult));

        broodTimerByTeam[tid] = (broodTimerByTeam[tid] || 0) + dtSec;
        if (broodTimerByTeam[tid] < interval) continue;
        broodTimerByTeam[tid] = 0;

        // Pick a random living Cardius Heart from this colony to brood a Larva!
        var main = col.components && col.components[0];
        if (!main || !main.hearts || main.hearts.length === 0) continue;
        var heart = main.hearts[Math.floor(Math.random() * main.hearts.length)];
        if (!heart || heart.dead) continue;
        spawnLarvaAt(col.team, heart.x, heart.y, col);
    }
}

function updateLarvaeLogic(snap, dtSec) {
    var refs = colonyMod.refs;
    var larvaType = refs.larvaUnit;
    if (!larvaType || !snap || !snap.bioUnits) return;

    var units = snap.bioUnits;
    var seen = {};
    var now = Time.time;

    for (var i = 0; i < units.length; i++) {
        var u = units[i];
        if (!isUnitValid(u) || u.type !== larvaType) continue;

        var uid = u.id;
        seen[uid] = true;
        var st = ensureLarvaState(u);
        var col = snap.teams ? snap.teams[String(u.team.id)] : null;

        // 1. Cocooning / Metamorphosis Phase
        if (st.cocooning) {
            // Quarantine Pylons actively sear and abort pupating Cocoons!
            if (isInsideEnemyPylon(u, snap)) {
                try { u.damage(45 * dtSec); } catch (ePy) {}
                st.cocoonProg = Math.max(0, st.cocoonProg - 0.14 * dtSec);
                continue;
            }
            var creepBoost = 1.0;
            var cr = creepMod.getCreepAt(Math.floor(u.x / Vars.tilesize), Math.floor(u.y / Vars.tilesize));
            if (cr && cr.team === u.team) creepBoost = 1.30;
            st.cocoonProg += (dtSec / Math.max(4.0, st.cocoonDur)) * creepBoost;
            if (st.cocoonProg >= 1.0) {
                finishMetamorphosis(u, st, col);
            }
            continue;
        }

        // 2. Foraging & Maturation Phase
        var onCreep = false;
        var cTile = creepMod.getCreepAt(Math.floor(u.x / Vars.tilesize), Math.floor(u.y / Vars.tilesize));
        if (cTile && cTile.team === u.team) onCreep = true;

        var matSpeed = (onCreep ? 1.45 : 1.0) * ((col && col.adrenal) ? 1.30 : 1.0);
        st.age += dtSec * matSpeed;

        // Try eating a nearby dropped Biomass Cluster (instant huge maturation surge!)
        if (!st.fed && typeof biomassMod.consumeClusterForLarva === "function") {
            var eatenVal = biomassMod.consumeClusterForLarva(u.x, u.y, 26);
            if (eatenVal > 0) {
                st.fed = true;
                st.age += st.matureTarget * 0.55;
                if (u.health < u.maxHealth) u.heal(u.maxHealth * 0.5);
                evoMod.recordPressure(u.team, "swarm", Math.min(4.0, eatenVal * 0.12));
                if (morphRings.length < 18) {
                    morphRings.push({ x: u.x, y: u.y, radius: 5, maxRadius: 28, alpha: 0.9, isFeed: true });
                }
            }
        }

        // Update foraging target (prefer safe nearby Biomass orb, else crawl around safe Heart/Creep)
        if (now >= st.nextWanderAt) {
            st.nextWanderAt = now + 150 + Math.random() * 120;
            var nearOrb = (!st.fed && typeof biomassMod.findNearestClusterForLarva === "function")
                ? biomassMod.findNearestClusterForLarva(u.x, u.y, 220)
                : null;
            var orbSafe = false;
            if (nearOrb) {
                var otx = Math.floor(nearOrb.x / Vars.tilesize);
                var oty = Math.floor(nearOrb.y / Vars.tilesize);
                var oThr = colonyMod.isDeathAvoidanceEnabled() ? colonyMod.getGroundThreat(u.team, otx, oty) : 0;
                if (oThr < 2.5) orbSafe = true;
            }
            if (nearOrb && orbSafe) {
                st.wanderX = nearOrb.x;
                st.wanderY = nearOrb.y;
            } else {
                var anchorX = u.x;
                var anchorY = u.y;
                if (col && col.components && col.components[0] && col.components[0].hearts && col.components[0].hearts[0]) {
                    var h0 = col.components[0].hearts[0];
                    if (h0 && !h0.dead) {
                        anchorX = h0.x;
                        anchorY = h0.y;
                    }
                }
                for (var wp = 0; wp < 3; wp++) {
                    var pt = findSpawnPointNear(anchorX, anchorY, 24, 96);
                    if (!pt) break;
                    var wtx = Math.floor(pt.x / Vars.tilesize);
                    var wty = Math.floor(pt.y / Vars.tilesize);
                    if (!colonyMod.isDeathAvoidanceEnabled() || colonyMod.getGroundThreat(u.team, wtx, wty) < 2.5) {
                        st.wanderX = pt.x;
                        st.wanderY = pt.y;
                        break;
                    }
                }
            }
        }

        // Ready to pupate into a Metamorphosis Cocoon!
        if (st.age >= st.matureTarget && !isInsideEnemyPylon(u, snap)) {
            beginCocooning(u, st, col);
        }
    }

    for (var k in larvaStateById) {
        if (!Object.prototype.hasOwnProperty.call(larvaStateById, k)) continue;
        if (!seen[k]) delete larvaStateById[k];
    }
}

function holdCocoonsPerFrame() {
    for (var id in larvaStateById) {
        if (!Object.prototype.hasOwnProperty.call(larvaStateById, id)) continue;
        var st = larvaStateById[id];
        if (!st || !st.cocooning || !isUnitValid(st.unit)) continue;
        var u = st.unit;
        try {
            u.x = st.cocoonX;
            u.y = st.cocoonY;
            if (u.vel) u.vel.set(0, 0);
            if (typeof u.controlWeapons === "function") u.controlWeapons(false, false);
        } catch (eStop) {}
    }
}

function steerLarvaeAndHoldCocoons() {
    var v = ensureVec();
    var ts = Vars.tilesize;
    for (var id in larvaStateById) {
        if (!Object.prototype.hasOwnProperty.call(larvaStateById, id)) continue;
        var st = larvaStateById[id];
        if (!st || !isUnitValid(st.unit) || st.cocooning) continue;
        var u = st.unit;
        if (!colonyMod.useColonyAI(u)) continue;
        try { if (typeof u.isShooting === "function" && u.isShooting()) continue; } catch (eSh) {}

        var dx = st.wanderX - u.x;
        var dy = st.wanderY - u.y;
        if (dx * dx + dy * dy > 16 * 16) {
            var baseAng = Math.atan2(dy, dx);
            var moveAng = baseAng;
            var stepX = u.x + Math.cos(baseAng) * 12;
            var stepY = u.y + Math.sin(baseAng) * 12;
            var avoidOn = colonyMod.isDeathAvoidanceEnabled();
            var stepThr = avoidOn ? colonyMod.getGroundThreat(u.team, Math.floor(stepX / ts), Math.floor(stepY / ts)) : 0;
            if (!isTileWalkable(Math.floor(stepX / ts), Math.floor(stepY / ts)) || stepThr >= 2.2) {
                var aPos = baseAng + 0.70;
                var aNeg = baseAng - 0.70;
                var pX = Math.floor((u.x + Math.cos(aPos) * 14) / ts);
                var pY = Math.floor((u.y + Math.sin(aPos) * 14) / ts);
                var nX = Math.floor((u.x + Math.cos(aNeg) * 14) / ts);
                var nY = Math.floor((u.y + Math.sin(aNeg) * 14) / ts);
                var okP = isTileWalkable(pX, pY);
                var okN = isTileWalkable(nX, nY);
                if (okP && (!okN || !avoidOn || colonyMod.getGroundThreat(u.team, pX, pY) <= colonyMod.getGroundThreat(u.team, nX, nY))) {
                    moveAng = aPos;
                } else if (okN) {
                    moveAng = aNeg;
                }
            }
            try {
                var spd = (u.type && u.type.speed) ? u.type.speed : 0.78;
                v.set(Math.cos(moveAng), Math.sin(moveAng)).setLength(spd * 0.92);
                if (typeof u.movePref === "function") u.movePref(v);
                else if (typeof u.moveAt === "function") u.moveAt(v);
            } catch (eMv) {}
        }
    }
}

function hookLarvaEvents() {
    if (eventsHooked) return;
    eventsHooked = true;

    // Large enemy units dying on Vascular Creep or with Bio-Rot can burst out 1-2 Larvae!
    try {
        if (typeof UnitDestroyEvent !== "undefined") {
            Events.on(UnitDestroyEvent, function(e) {
                if (Vars.net && Vars.net.client()) return;
                if (!config.isEnabled()) return;
                if (!e || !e.unit || !e.unit.type || !e.unit.team) return;

                var u = e.unit;
                delete larvaStateById[u.id];

                var nm = String(u.type.name || "");
                if (colonyMod.isNeoplasmBioUnitName(nm)) return;
                if ((u.maxHealth || 0) < 550) return;

                var snap = colonyMod.getSnapshot();
                if (!snap || !snap.teamList || snap.teamList.length === 0) return;

                var hasRot = false;
                try {
                    if (colonyMod.refs.rotStatus && u.hasEffect && u.hasEffect(colonyMod.refs.rotStatus)) hasRot = true;
                } catch (eR) {}

                var cr = creepMod.getCreepAt(Math.floor(u.x / Vars.tilesize), Math.floor(u.y / Vars.tilesize));
                var creepTeam = (cr && cr.team && cr.team !== u.team) ? cr.team : null;
                if (!hasRot && !creepTeam) return;
                if (Math.random() > (hasRot && creepTeam ? 0.50 : 0.30)) return;

                var neoTeam = creepTeam || (snap.primaryColony && snap.primaryColony.team !== u.team ? snap.primaryColony.team : null);
                if (!neoTeam) return;
                var col = snap.teams ? snap.teams[String(neoTeam.id)] : null;
                var count = ((u.maxHealth || 0) >= 2200) ? 2 : 1;
                for (var c = 0; c < count; c++) {
                    spawnLarvaAt(neoTeam, u.x, u.y, col);
                }
            });
        }
    } catch (eEvt) {
        Log.err("[NeoplasmLarvae] UnitDestroyEvent hook error: " + eEvt);
    }
}

function initLarvae() {
    getCocoonRegion();
    hookLarvaEvents();
}

function updateLarvae() {
    if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;

    var dtSec = Time.delta / 60.0;
    if (dtSec <= 0) return;

    for (var ri = morphRings.length - 1; ri >= 0; ri--) {
        var r = morphRings[ri];
        r.radius += dtSec * (r.isFeed ? 85 : 135);
        r.alpha = Math.max(0, 1.0 - (r.radius / r.maxRadius));
        if (r.radius >= r.maxRadius) morphRings.splice(ri, 1);
    }

    if (Vars.net && Vars.net.client()) return;
    if (!config.isEnabled()) return;

    var snap = colonyMod.getSnapshot();
    if (!snap) return;

    broodAccum += dtSec;
    if (broodAccum >= 2.0) {
        var bDt = broodAccum;
        broodAccum = 0;
        updateHeartBrooding(snap, bDt);
    }

    logicAccum += dtSec;
    if (logicAccum >= 0.45) {
        var lDt = logicAccum;
        logicAccum = 0;
        updateLarvaeLogic(snap, lDt);
    }

    // Lock all pupating Cocoons stationary & smoothly steer active foraging Larvae every frame
    holdCocoonsPerFrame();
    steerLarvaeAndHoldCocoons();
}

function drawLarvaeEffects() {
    if (!Vars.state || !Vars.state.isPlaying()) return;
    var reg = getCocoonRegion();

    try {
        var hasCocoon = false;
        for (var k in larvaStateById) {
            if (Object.prototype.hasOwnProperty.call(larvaStateById, k) && larvaStateById[k] && larvaStateById[k].cocooning) {
                hasCocoon = true;
                break;
            }
        }
        if (!hasCocoon && morphRings.length === 0) return;

        var cam = Core.camera;
        if (!cam) return;
        var camX = cam.position.x;
        var camY = cam.position.y;
        var halfW = cam.width * 0.5 + 80;
        var halfH = cam.height * 0.5 + 80;
        var nowT = Time.time;

        if (hasCocoon) {
            Draw.z(Layer.groundUnit + 0.65);
            for (var id in larvaStateById) {
                if (!Object.prototype.hasOwnProperty.call(larvaStateById, id)) continue;
                var st = larvaStateById[id];
                if (!st || !st.cocooning || !isUnitValid(st.unit)) continue;
                var u = st.unit;
                if (Math.abs(u.x - camX) > halfW || Math.abs(u.y - camY) > halfH) continue;

                var pulse = 1.0 + Math.sin(nowT * 0.22 + (u.id & 15)) * 0.08;
                var sz = (13.0 + st.cocoonProg * 5.0) * pulse;
                if (reg) {
                    Draw.color();
                    Draw.alpha(0.98);
                    Draw.rect(reg, u.x, u.y, sz, sz, Math.sin(nowT * 0.08 + u.id) * 6.0);
                } else {
                    Draw.color(Pal.neoplasm2);
                    Draw.alpha(0.90);
                    Fill.circle(u.x, u.y, sz * 0.45);
                }

                // Crisp olive-lime metamorphosis progress bar above the Cocoon
                var barW = 18;
                var barY = u.y + 12;
                Draw.color(Color.black);
                Draw.alpha(0.70);
                Fill.rect(u.x, barY, barW + 2, 3.8);
                Draw.color(Pal.heal);
                Draw.alpha(0.95);
                Fill.rect(u.x - barW * 0.5 + (barW * st.cocoonProg) * 0.5, barY, barW * st.cocoonProg, 2.2);
            }
        }

        if (morphRings.length > 0) {
            Draw.z(Layer.effect + 0.6);
            for (var j = 0; j < morphRings.length; j++) {
                var mr = morphRings[j];
                if (Math.abs(mr.x - camX) > halfW + mr.radius || Math.abs(mr.y - camY) > halfH + mr.radius) continue;
                Draw.color(mr.isFeed ? Pal.heal : Pal.neoplasm1);
                Draw.alpha(mr.alpha * 0.85);
                Lines.stroke(2.2 * mr.alpha + 0.6);
                Lines.circle(mr.x, mr.y, mr.radius);
            }
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (eDraw) {}
}

function boostLarvaNear(uid, bonusSec) {
    var st = larvaStateById[uid];
    if (!st) return;
    if (st.cocooning) {
        st.cocoonProg = Math.min(0.99, st.cocoonProg + (bonusSec / Math.max(4.0, st.cocoonDur)));
    } else {
        st.age += bonusSec;
    }
}

function resetWorld() {
    larvaStateById = {};
    morphRings = [];
    broodTimerByTeam = {};
    broodAccum = 0;
    logicAccum = 0;
    steerAccum = 0;
}

module.exports = {
    initLarvae: initLarvae,
    updateLarvae: updateLarvae,
    drawLarvaeEffects: drawLarvaeEffects,
    spawnLarvaAt: spawnLarvaAt,
    boostLarvaNear: boostLarvaNear,
    resetWorld: resetWorld
};
