// Neoplasm: Living Infection + Apex - Parasitic Erekir Unit Infection & Transformation (v2.4.1)
// Infects all 15 vanilla Erekir combat units (T1-T5) and transforms them into their real
// Core Database Infested counterparts ('restored-mind-infested-stell' .. 'restored-mind-infested-disrupt'):
// - Balanced tier resistance (T5 is genuinely tough, NOT impossible):
//     * T1 (Stell, Merui, Elude):        fast takeover (~3.8s with 1 Spore Infector + Bio-Rot)
//     * T2 (Locus, Cleroi, Avert):       moderate takeover (~5.3s)
//     * T3 (Precept, Anthicus, Obviate): resilient (~7.7s at full HP, ~5.4s when damaged)
//     * T4 (Vanquish, Tecta, Quell):     tough (~11.3s solo Infector, ~5.5s with 2 Infectors + damaged)
//     * T5 (Conquer, Collaris, Disrupt): hard (~19s solo Infector, ~11.5s with 2 Infectors, ~8.3s damaged),
//       shields slow infection by 35% (no unfair hard-lock), 50% Neural Breach warning, max 2 hijacked T5s!
// - Works anywhere Neoplasm units, organs, creep, or Bio-Rot exist (Campaign, Custom, Sandbox, Multiplayer).
// - Full Quarantine counterplay: Pylons, Sterilizer Drones, and Aegis Sovereigns actively cleanse infection.
// Strictly ES5 / Rhino / Android 14+ safe (zero per-tick Java proxy allocations).

var config = require("na-config");
var colonyMod = require("na-colony");
var creepMod = require("na-creep");
var evoMod = require("na-evolution");
var campaignMod = require("na-campaign");
var audioMod = require("na-audio");

var EREKIR_UNIT_SPECS = {
    // Tier 1
    "stell":    { tier: 1, infName: "restored-mind-infested-stell",    resist: 1.00, decay: 0.025, degen: 0.006, mites: 1, warn: false, drawSz: 19 },
    "merui":    { tier: 1, infName: "restored-mind-infested-merui",    resist: 1.00, decay: 0.025, degen: 0.006, mites: 1, warn: false, drawSz: 19 },
    "elude":    { tier: 1, infName: "restored-mind-infested-elude",    resist: 0.96, decay: 0.026, degen: 0.006, mites: 1, warn: false, drawSz: 20 },
    // Tier 2
    "locus":    { tier: 2, infName: "restored-mind-infested-locus",    resist: 0.72, decay: 0.032, degen: 0.008, mites: 1, warn: false, drawSz: 24 },
    "cleroi":   { tier: 2, infName: "restored-mind-infested-cleroi",   resist: 0.72, decay: 0.032, degen: 0.008, mites: 1, warn: false, drawSz: 24 },
    "avert":    { tier: 2, infName: "restored-mind-infested-avert",    resist: 0.68, decay: 0.034, degen: 0.008, mites: 1, warn: false, drawSz: 25 },
    // Tier 3
    "precept":  { tier: 3, infName: "restored-mind-infested-precept",  resist: 0.50, decay: 0.040, degen: 0.010, mites: 2, warn: false, drawSz: 32 },
    "anthicus": { tier: 3, infName: "restored-mind-infested-anthicus", resist: 0.50, decay: 0.040, degen: 0.010, mites: 2, warn: false, drawSz: 32 },
    "obviate":  { tier: 3, infName: "restored-mind-infested-obviate",  resist: 0.48, decay: 0.042, degen: 0.010, mites: 2, warn: false, drawSz: 33 },
    // Tier 4
    "vanquish": { tier: 4, infName: "restored-mind-infested-vanquish", resist: 0.34, decay: 0.048, degen: 0.012, mites: 3, warn: true,  drawSz: 42 },
    "tecta":    { tier: 4, infName: "restored-mind-infested-tecta",    resist: 0.34, decay: 0.048, degen: 0.012, mites: 3, warn: true,  drawSz: 42 },
    "quell":    { tier: 4, infName: "restored-mind-infested-quell",    resist: 0.32, decay: 0.050, degen: 0.012, mites: 3, warn: true,  drawSz: 43 },
    // Tier 5 — Hard to infect, but genuinely achievable in real battles!
    "conquer":  { tier: 5, infName: "restored-mind-infested-conquer",  resist: 0.20, decay: 0.060, degen: 0.015, mites: 4, warn: true,  drawSz: 58 },
    "collaris": { tier: 5, infName: "restored-mind-infested-collaris", resist: 0.20, decay: 0.060, degen: 0.015, mites: 4, warn: true,  drawSz: 58 },
    "disrupt":  { tier: 5, infName: "restored-mind-infested-disrupt",  resist: 0.19, decay: 0.062, degen: 0.015, mites: 4, warn: true,  drawSz: 59 }
};

var MAX_HIJACKED_PER_TEAM = 12;
var MAX_HIJACKED_T5_PER_TEAM = 2;

var unitInfestById = {};   // uid -> { unit, uName, team, teamId, prog, tier, warned50, tethers }
var hijackedById = {};     // uid -> { unit, uName, team, teamId, tier, mites, degen, nextOrderAt }
var hijackRings = [];      // { x, y, radius, maxRadius, alpha, isT5 }

var eventsBound = false;
var infectAccum = 0;
var sustainAccum = 0;
var neoLiquidRef = null;
var liqChecked = false;
var tmpVec = null;

var creepStageReg = null;
var creepStageAttempts = 0;
var infUnitTypeCache = {};
var unitSpritesBound = false;

function findAtlasRegionSafe(baseName) {
    if (!baseName || typeof Core === "undefined" || !Core.atlas) return null;
    try {
        var r1 = Core.atlas.find("restored-mind-" + baseName);
        if (r1 && r1.found && r1.found()) return r1;
    } catch (e1) {}
    try {
        var r2 = Core.atlas.find(baseName);
        if (r2 && r2.found && r2.found()) return r2;
    } catch (e2) {}
    return null;
}

function bindInfestedUnitSprites() {
    if (unitSpritesBound) return;
    unitSpritesBound = true;

    var missingReg = null;
    try {
        if (typeof Core !== "undefined" && Core.atlas) {
            missingReg = Core.atlas.find("restored-mind-no-such-region-xyz");
        }
    } catch (eMr) {}

    var boundCount = 0;

    for (var origName in EREKIR_UNIT_SPECS) {
        if (!Object.prototype.hasOwnProperty.call(EREKIR_UNIT_SPECS, origName)) continue;
        var spec = EREKIR_UNIT_SPECS[origName];
        var orig = null;
        var inf = null;
        try {
            orig = Vars.content.unit(origName);
            inf = Vars.content.unit(spec.infName);
        } catch (eFind) {}
        if (!orig || !inf) continue;

        // 1. Bind our complete infested Core Database icon ('infested-<name>-full.png')
        //    and keep our real infested hull/cell/outline sprites intact!
        try {
            var fullReg = findAtlasRegionSafe("infested-" + origName + "-full");
            if (fullReg) {
                inf.fullIcon = fullReg;
                inf.uiIcon = fullReg;
            }
            var hullReg = findAtlasRegionSafe("infested-" + origName);
            if (hullReg) {
                inf.region = hullReg;
                inf.previewRegion = fullReg || hullReg;
            }
            var cellReg = findAtlasRegionSafe("infested-" + origName + "-cell");
            if (cellReg) inf.cellRegion = cellReg;
            else if (orig.cellRegion) inf.cellRegion = orig.cellRegion;

            if (orig.shadowRegion) inf.shadowRegion = orig.shadowRegion;
            if (orig.softShadowRegion) inf.softShadowRegion = orig.softShadowRegion;
            if (orig.baseRegion) inf.baseRegion = orig.baseRegion;
            if (typeof orig.hitSize === "number" && orig.hitSize > 0) inf.hitSize = orig.hitSize;
            if (typeof orig.squareShape === "boolean") inf.squareShape = orig.squareShape;
            if (typeof orig.drawCell === "boolean") inf.drawCell = orig.drawCell;
        } catch (eCore) {}

        // 2. Copy exact vanilla Tank tread animation frames & rects (using our infested treads!)
        try {
            var infTread = findAtlasRegionSafe("infested-" + origName + "-treads");
            if (infTread) inf.treadRegion = infTread;
            else if (orig.treadRegion) inf.treadRegion = orig.treadRegion;
            if (orig.treadRegions && (!inf.treadRegions || inf.treadRegions.length === 0)) {
                inf.treadRegions = orig.treadRegions;
            }
            if (orig.treadRects) inf.treadRects = orig.treadRects;
            if (typeof orig.treadFrames === "number") inf.treadFrames = orig.treadFrames;
            if (typeof orig.treadPullOffset === "number") inf.treadPullOffset = orig.treadPullOffset;
        } catch (eTank) {}

        // 3. Copy exact vanilla Mech spider leg geometry while using our infested leg sprites!
        try {
            var infLeg = findAtlasRegionSafe("infested-" + origName + "-leg");
            var infLegBase = findAtlasRegionSafe("infested-" + origName + "-leg-base");
            var infFoot = findAtlasRegionSafe("infested-" + origName + "-foot");
            var infJointBase = findAtlasRegionSafe("infested-" + origName + "-joint-base");
            if (infLeg) inf.legRegion = infLeg;
            else if (orig.legRegion) inf.legRegion = orig.legRegion;
            if (infLegBase) inf.legBaseRegion = infLegBase;
            else if (orig.legBaseRegion) inf.legBaseRegion = orig.legBaseRegion;
            if (infFoot) inf.footRegion = infFoot;
            else if (orig.footRegion) inf.footRegion = orig.footRegion;
            if (infJointBase) inf.baseJointRegion = infJointBase;
            else if (orig.baseJointRegion) inf.baseJointRegion = orig.baseJointRegion;
            if (orig.jointRegion) inf.jointRegion = orig.jointRegion;

            if (typeof orig.legCount === "number" && orig.legCount > 0) {
                inf.legCount = orig.legCount;
                inf.legLength = orig.legLength;
                inf.legBaseOffset = orig.legBaseOffset;
                inf.legExtension = orig.legExtension;
                inf.legMoveSpace = orig.legMoveSpace;
                inf.legGroupSize = orig.legGroupSize;
                inf.legForwardScl = orig.legForwardScl;
                inf.legContinuousMove = orig.legContinuousMove;
                inf.lockLegBase = orig.lockLegBase;
                inf.legMaxLength = orig.legMaxLength;
                inf.legMinLength = orig.legMinLength;
                inf.legLengthScl = orig.legLengthScl;
                inf.legStraightness = orig.legStraightness;
            }
        } catch (eLeg) {}

        // 4. Copy exact vanilla Ship engines & altitude + Obviate/Anthicus/Cleroi animated parts!
        try {
            if (orig.engines && orig.engines.size > 0) inf.engines = orig.engines;
            if (typeof orig.engineSize === "number") inf.engineSize = orig.engineSize;
            if (typeof orig.engineOffset === "number") inf.engineOffset = orig.engineOffset;
            if (typeof orig.useEngineElevation === "boolean") inf.useEngineElevation = orig.useEngineElevation;
            if (typeof orig.lowAltitude === "boolean") inf.lowAltitude = orig.lowAltitude;
            if (orig.parts && orig.parts.size > 0 && inf.parts) {
                inf.parts.clear();
                for (var op = 0; op < orig.parts.size; op++) {
                    inf.parts.add(orig.parts.get(op));
                }
            }
        } catch (eEng) {}

        // 5. Clone real vanilla rotating weapons & bind our REAL INFESTED weapon sprites!
        try {
            if (orig.weapons && orig.weapons.size > 0 && inf.weapons && inf.weapons.size > 0) {
                var primaryBullet = inf.weapons.get(0).bullet;
                var secondaryBullet = (inf.weapons.size > 1 && inf.weapons.get(1).bullet) ? inf.weapons.get(1).bullet : primaryBullet;
                var firstOrigName = String(orig.weapons.get(0).name || "");
                var cloned = [];

                for (var w = 0; w < orig.weapons.size; w++) {
                    var ow = orig.weapons.get(w);
                    if (!ow || typeof ow.copy !== "function") continue;
                    var cw = ow.copy();
                    if (!cw) continue;

                    var owName = String(ow.name || "");
                    var infWReg = owName ? findAtlasRegionSafe("infested-" + owName) : null;
                    var infWCell = owName ? findAtlasRegionSafe("infested-" + owName + "-cell") : null;

                    cw.region = infWReg || ow.region;
                    cw.outlineRegion = ow.outlineRegion || missingReg;
                    cw.heatRegion = ow.heatRegion || missingReg;
                    cw.cellRegion = infWCell || ow.cellRegion || missingReg;
                    cw.parts = ow.parts;
                    cw.mirror = false;
                    var isPointDef = (owName.indexOf("point-defense") >= 0);
                    if (!isPointDef) {
                        cw.bullet = (w === 0 || owName === firstOrigName) ? primaryBullet : secondaryBullet;
                    }
                    cloned.push(cw);
                }

                if (cloned.length > 0) {
                    inf.weapons.clear();
                    for (var cwI = 0; cwI < cloned.length; cwI++) {
                        inf.weapons.add(cloned[cwI]);
                    }
                }
            }
        } catch (eWeap) {
            Log.err("[NeoplasmUnitInfect] Weapon sprite bind warning for " + origName + ": " + eWeap);
        }

        boundCount++;
    }

    Log.info("[NeoplasmUnitInfect] Bound " + boundCount + " infested vanilla Erekir unit & weapon sprites.");
}

function ensureCreepStageSprite() {
    if (creepStageReg || creepStageAttempts >= 5) return creepStageReg;
    if (typeof Core === "undefined" || !Core.atlas) return null;
    creepStageAttempts++;
    try {
        var r1 = Core.atlas.find("restored-mind-infested-unit-creep-stage");
        if (r1 && r1.found && r1.found()) { creepStageReg = r1; return creepStageReg; }
    } catch (e1) {}
    try {
        var r2 = Core.atlas.find("infested-unit-creep-stage");
        if (r2 && r2.found && r2.found()) { creepStageReg = r2; return creepStageReg; }
    } catch (e2) {}
    return null;
}

function getInfestedUnitType(spec) {
    if (!spec || !spec.infName) return null;
    var nm = spec.infName;
    if (infUnitTypeCache[nm] !== undefined) return infUnitTypeCache[nm];
    var found = null;
    try {
        found = Vars.content.unit(nm);
    } catch (e) {
        found = null;
    }
    infUnitTypeCache[nm] = found;
    return found;
}

function isUnitValid(u) {
    if (!u || u.dead || !u.type || !u.team) return false;
    try {
        if (typeof u.isValid === "function" && !u.isValid()) return false;
    } catch (eV) {}
    return true;
}

function normalizeUnitKey(u) {
    if (!u || !u.type || !u.type.name) return "";
    var raw = String(u.type.name);
    if (raw.indexOf("restored-mind-infested-") === 0) return ""; // Already transformed!
    if (EREKIR_UNIT_SPECS[raw]) return raw;
    return "";
}

function ensureNeoLiquid() {
    if (liqChecked) return neoLiquidRef;
    liqChecked = true;
    try { neoLiquidRef = Vars.content.liquid("neoplasm"); } catch (e) { neoLiquidRef = null; }
    return neoLiquidRef;
}

function showUnitInfectAlert(msg) {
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

function countHijackedForTeam(teamId, onlyT5) {
    var cnt = 0;
    for (var id in hijackedById) {
        if (!Object.prototype.hasOwnProperty.call(hijackedById, id)) continue;
        var h = hijackedById[id];
        if (!h || !isUnitValid(h.unit)) continue;
        if (h.teamId !== teamId) continue;
        if (onlyT5 && h.tier < 5) continue;
        cnt++;
    }
    return cnt;
}

function isNearFriendlyContainment(u, snap) {
    if (!snap) return false;
    var pylons = snap.pylons || [];
    for (var i = 0; i < pylons.length; i++) {
        var py = pylons[i];
        if (!py || !py.build || py.build.dead || py.team !== u.team) continue;
        var dx = u.x - py.x;
        var dy = u.y - py.y;
        if (dx * dx + dy * dy <= 136 * 136) return true;
    }
    var domes = snap.cryoDomes || [];
    for (var d = 0; d < domes.length; d++) {
        var dm = domes[d];
        if (!dm || dm.dead || dm.team !== u.team) continue;
        var dx2 = u.x - dm.x;
        var dy2 = u.y - dm.y;
        if (dx2 * dx2 + dy2 * dy2 <= 120 * 120) return true;
    }
    return false;
}

function findNearestEnemyTeamObjective(wx, wy, neoTeam, snap) {
    var bestX = -1;
    var bestY = -1;
    var bestD2 = 1e18;

    if (snap && snap.erekirUnits) {
        var eu = snap.erekirUnits;
        for (var ui = 0; ui < eu.length; ui++) {
            var tu = eu[ui];
            if (!isUnitValid(tu) || tu.team === neoTeam) continue;
            var udx = tu.x - wx;
            var udy = tu.y - wy;
            var ud2 = udx * udx + udy * udy;
            if (ud2 < bestD2 && ud2 <= 320 * 320) {
                bestD2 = ud2;
                bestX = tu.x;
                bestY = tu.y;
            }
        }
    }
    if (bestX >= 0) return { x: bestX, y: bestY };

    if (snap && snap.enemyTurrets) {
        var turs = snap.enemyTurrets;
        for (var i = 0; i < turs.length; i++) {
            var et = turs[i];
            if (!et || !et.build || et.build.dead || et.team === neoTeam) continue;
            var dx = et.x - wx;
            var dy = et.y - wy;
            var d2 = dx * dx + dy * dy;
            if (d2 < bestD2 && d2 <= 420 * 420) {
                bestD2 = d2;
                bestX = et.x;
                bestY = et.y;
            }
        }
    }
    if (bestX >= 0) return { x: bestX, y: bestY };

    try {
        var teams = Vars.state && Vars.state.teams ? Vars.state.teams.active : null;
        if (teams && teams.size > 0) {
            for (var ti = 0; ti < teams.size; ti++) {
                var td = teams.get(ti);
                if (!td || !td.team || td.team === neoTeam) continue;
                if (typeof Team !== "undefined" && td.team === Team.derelict) continue;
                if (!td.cores || td.cores.size === 0) continue;
                for (var ci = 0; ci < td.cores.size; ci++) {
                    var core = td.cores.get(ci);
                    if (!core || core.dead) continue;
                    var cdx = core.x - wx;
                    var cdy = core.y - wy;
                    var cd2 = cdx * cdx + cdy * cdy;
                    if (cd2 < bestD2) {
                        bestD2 = cd2;
                        bestX = core.x;
                        bestY = core.y;
                    }
                }
            }
        }
    } catch (eC) {}
    return bestX >= 0 ? { x: bestX, y: bestY } : null;
}

function directHijackedUnit(u, neoTeam, snap) {
    if (!isUnitValid(u)) return;
    // If native 60 FPS NeoplasmHugAI / NeoplasmFlyingAI owns this AI-team unit, let it steer & avoid death naturally!
    try {
        if (colonyMod.useColonyAI(u) && typeof u.controller === "function") {
            var ctrl = u.controller();
            if (ctrl && (typeof ctrl.routeAirTo === "function" || !(typeof u.isCommandable === "function" && u.isCommandable()))) {
                return;
            }
        }
    } catch (eNative) {}

    var goal = findNearestEnemyTeamObjective(u.x, u.y, neoTeam, snap);
    if (!goal) return;

    try {
        if (typeof u.isCommandable === "function" && u.isCommandable()) {
            var cmd = u.command();
            if (cmd && typeof cmd.commandPosition === "function") {
                if (!cmd.targetPos || Math.abs(cmd.targetPos.x - goal.x) > 36 || Math.abs(cmd.targetPos.y - goal.y) > 36) {
                    cmd.commandPosition(new Vec2(goal.x, goal.y));
                }
                return;
            }
        }
    } catch (eCmd) {}

    try {
        if (!tmpVec) tmpVec = new Vec2();
        tmpVec.set(goal.x - u.x, goal.y - u.y);
        if (tmpVec.len2() > 36 * 36) {
            tmpVec.setLength((u.type && u.type.speed) ? u.type.speed : 1.2);
            if (typeof u.movePref === "function") u.movePref(tmpVec);
        }
    } catch (eMv) {}
}

function executeUnitTransform(u, uName, spec, neoTeam, snap) {
    if (!isUnitValid(u) || !neoTeam) return false;
    var neoTid = String(neoTeam.id);

    if (countHijackedForTeam(neoTid, false) >= MAX_HIJACKED_PER_TEAM) return false;
    if (spec.tier >= 5 && countHijackedForTeam(neoTid, true) >= MAX_HIJACKED_T5_PER_TEAM) return false;

    var infType = getInfestedUnitType(spec);
    if (!infType) infType = u.type;

    var ux = u.x;
    var uy = u.y;
    var uRot = (typeof u.rotation === "number") ? u.rotation : 90;
    var uElev = (typeof u.elevation === "number") ? u.elevation : 0;
    var hpRatio = (u.maxHealth > 0) ? Math.max(0.38, Math.min(1.0, u.health / u.maxHealth)) : 0.85;
    var oldId = u.id;

    // Safely eject human player back to Core if piloting this unit
    try {
        if (typeof u.isPlayer === "function" && u.isPlayer()) {
            var pl = (typeof u.getPlayer === "function") ? u.getPlayer() : null;
            if (pl && typeof pl.clearUnit === "function") pl.clearUnit();
        }
    } catch (ePl) {}

    // Spawn the REAL Core Database Infested Unit ('restored-mind-infested-<name>')!
    var nu = null;
    try {
        infType.envEnabled = -1;
        infType.envDisabled = 0;
        infType.useUnitCap = false;
        if (typeof infType.spawn === "function") {
            nu = infType.spawn(neoTeam, ux, uy);
        } else if (typeof infType.create === "function") {
            nu = infType.create(neoTeam);
            if (nu) {
                nu.set(ux, uy);
                nu.add();
            }
        }
    } catch (eSp) {
        Log.err("[NeoplasmUnitInfect] Transform spawn error: " + eSp);
        nu = null;
    }

    if (!nu || nu.dead) return false;

    var capFrac = (spec.tier >= 5) ? 0.78 : (spec.tier === 4 ? 0.85 : 0.96);
    var finalHp = Math.min(nu.maxHealth * capFrac, nu.maxHealth * Math.min(1.0, hpRatio + 0.25));
    try { nu.rotation = uRot; } catch (eR) {}
    try { if (typeof nu.elevation === "number") nu.elevation = uElev; } catch (eEl) {}
    try { nu.health = Math.max(nu.maxHealth * 0.40, finalHp); } catch (eHp) {}

    // Remove the old vanilla unit silently
    try {
        u.remove();
    } catch (eRm) {
        try { u.kill(); } catch (eKl) {}
    }

    var refs = colonyMod.refs;
    var hiveSpec = evoMod.getSpecialization(neoTeam);
    try {
        if (refs.frenzyStatus && nu.apply) nu.apply(refs.frenzyStatus, spec.tier >= 4 ? 300 : 240);
        // Siege Carapace (Juggernaut) grants transformed units a modest bounded reactive shield!
        if (hiveSpec === "juggernaut" && typeof nu.shield === "number") {
            var initSh = Math.min(260, nu.maxHealth * 0.08) * evoMod.getShieldCapMult(neoTeam);
            if (nu.shield < initSh) nu.shield = initSh;
        }
    } catch (eSt) {}

    var isT5 = (spec.tier >= 5);
    if (hijackRings.length < 18) {
        hijackRings.push({
            x: ux,
            y: uy,
            radius: Math.max(8, (nu.hitSize || 14) * 0.6),
            maxRadius: isT5 ? 160 : (spec.tier >= 4 ? 115 : 76),
            alpha: 1.0,
            isT5: isT5
        });
    }
    try {
        var hFx = colonyMod.getAdrenalEffect() || colonyMod.getHatchEffect();
        if (hFx) hFx.at(ux, uy, Pal.neoplasm1);
    } catch (eFx) {}

    var liq = ensureNeoLiquid();
    if (liq && typeof Puddles !== "undefined" && Puddles.deposit) {
        try {
            var t = Vars.world.tileWorld(ux, uy);
            if (t) Puddles.deposit(t, liq, isT5 ? 70 : 35);
        } catch (ePud) {}
    }

    if (isT5) audioMod.playBossRoar(ux, uy);

    delete unitInfestById[oldId];
    var effDegen = (hiveSpec === "juggernaut") ? (spec.degen * 0.80) : spec.degen;
    var effMites = (hiveSpec === "predator") ? Math.min(5, spec.mites + 1) : spec.mites;
    hijackedById[nu.id] = {
        unit: nu,
        uName: uName,
        team: neoTeam,
        teamId: neoTid,
        tier: spec.tier,
        mites: effMites,
        degen: effDegen,
        nextOrderAt: 0
    };
    colonyMod.registerSpawnedBioUnit(nu);

    colonyMod.chargeAdrenal(neoTeam, isT5 ? 0.25 : (spec.tier >= 3 ? 0.08 : 0.035));
    var isAirUnit = !!(nu.type && nu.type.flying);
    evoMod.recordPressure(neoTeam, isAirUnit ? "antiAir" : "swarm", isT5 ? 5.5 : 1.8);
    evoMod.recordPressure(neoTeam, "fortress", isT5 ? 4.5 : 1.2);
    evoMod.recordThreatHotspot(neoTeam, ux, uy, isAirUnit ? "antiAir" : "swarm", isT5 ? 6.0 : 2.5);

    var uLabel = (infType && infType.localizedName) ? String(infType.localizedName) : ("Infested " + uName);
    if (isT5) {
        showUnitInfectAlert("[#ff6b88]PARASITIC TRANSFORMATION![] A T5 unit has mutated into " + uLabel + "!");
    } else if (spec.tier >= 4) {
        showUnitInfectAlert("[#fbc0ff]Unit Assimilated![] A T4 unit has mutated into " + uLabel + "!");
    } else if (spec.tier === 3) {
        showUnitInfectAlert("[#c370c9]Unit Assimilated![] " + uLabel + " has joined the Hive!");
    }

    directHijackedUnit(nu, neoTeam, snap);
    return true;
}

function updateUnitInfectionPass(snap, dtSec) {
    if (!snap || !snap.erekirUnits || snap.erekirUnits.length === 0) {
        unitInfestById = {};
        return;
    }

    var bioUnits = snap.bioUnits || [];
    var allNeo = snap.allNeoplasmBuilds || [];

    var hasTrackedInf = false;
    for (var tk in unitInfestById) {
        if (Object.prototype.hasOwnProperty.call(unitInfestById, tk)) { hasTrackedInf = true; break; }
    }
    if (bioUnits.length === 0 && allNeo.length === 0 && !hasTrackedInf) return;

    var refs = colonyMod.refs;
    var infType = refs.infectorUnit;
    var eUnits = snap.erekirUnits;
    var seen = {};

    var infectors = [];
    for (var bi = 0; bi < bioUnits.length; bi++) {
        var bu = bioUnits[bi];
        if (isUnitValid(bu) && infType && bu.type === infType) {
            infectors.push(bu);
        }
    }

    var campPace = campaignMod.getCampaignPaceDivisor();
    var speedScale = 1.0 / Math.max(0.85, campPace);

    for (var i = 0; i < eUnits.length; i++) {
        var u = eUnits[i];
        if (!isUnitValid(u)) continue;

        var uid = u.id;
        var uName = normalizeUnitKey(u);
        if (!uName) continue;
        var spec = EREKIR_UNIT_SPECS[uName];
        if (!spec) continue;
        if (snap.teams && snap.teams[String(u.team.id)]) continue;
        if (typeof Team !== "undefined" && u.team === Team.derelict) continue;

        var st = unitInfestById[uid];
        var hpFrac = (u.maxHealth > 0) ? (u.health / u.maxHealth) : 1.0;
        var shieldAmt = (typeof u.shield === "number" && u.shield > 0) ? u.shield : 0;

        var rawGain = 0.0;
        var bestNeoTeam = null;
        var tethers = [];

        // Source 1: Spore Infectors (strongest parasitic vector, 175px range, up to 3 stacked)
        var infHits = 0;
        for (var ii = 0; ii < infectors.length && infHits < 3; ii++) {
            var inf = infectors[ii];
            if (inf.team === u.team) continue;
            var idx = inf.x - u.x;
            var idy = inf.y - u.y;
            if (idx * idx + idy * idy <= 175 * 175) {
                infHits++;
                rawGain += 0.175;
                if (!bestNeoTeam) bestNeoTeam = inf.team;
                tethers.push({ x: inf.x, y: inf.y });
            }
        }

        // Source 2: Active Bio-Rot status effect
        var hasRot = false;
        try {
            if (refs.rotStatus && u.hasEffect && u.hasEffect(refs.rotStatus)) hasRot = true;
        } catch (eRot) {}
        if (hasRot) {
            rawGain += 0.085;
        }

        // Source 3: Standing on enemy Living Vascular Creep
        if (!u.type.flying) {
            var tx = Math.floor(u.x / Vars.tilesize);
            var ty = Math.floor(u.y / Vars.tilesize);
            var cr = creepMod.getCreepAt(tx, ty);
            if (cr && cr.team && cr.team !== u.team && cr.strength >= 0.30) {
                rawGain += 0.065;
                if (!bestNeoTeam) bestNeoTeam = cr.team;
            }
        }

        // Source 4: Nearby Neoplasm bio-units (within 130px)
        var swarmHits = 0;
        for (var sb = 0; sb < bioUnits.length && swarmHits < 4; sb++) {
            var sbu = bioUnits[sb];
            if (!isUnitValid(sbu) || sbu.team === u.team || (infType && sbu.type === infType)) continue;
            var sdx = sbu.x - u.x;
            var sdy = sbu.y - u.y;
            if (sdx * sdx + sdy * sdy <= 130 * 130) {
                swarmHits++;
                rawGain += 0.050;
                if (!bestNeoTeam) bestNeoTeam = sbu.team;
                if (tethers.length < 3) tethers.push({ x: sbu.x, y: sbu.y });
            }
        }

        // Source 5: Adjacent to enemy Neoplasm organs (within 96px)
        if (!bestNeoTeam || rawGain < 0.12) {
            var orgHits = 0;
            for (var oi = 0; oi < allNeo.length && orgHits < 2; oi++) {
                var ob = allNeo[oi];
                if (!ob || ob.dead || ob.team === u.team) continue;
                var odx = ob.x - u.x;
                var ody = ob.y - u.y;
                if (odx * odx + ody * ody <= 96 * 96) {
                    orgHits++;
                    rawGain += 0.055;
                    if (!bestNeoTeam) bestNeoTeam = ob.team;
                    if (tethers.length < 3) tethers.push({ x: ob.x, y: ob.y });
                }
            }
        }

        if (!bestNeoTeam && rawGain > 0 && snap.primaryColony && snap.primaryColony.team !== u.team) {
            bestNeoTeam = snap.primaryColony.team;
        }

        if (bestNeoTeam && rawGain > 0) {
            var colObj = snap.teams ? snap.teams[String(bestNeoTeam.id)] : null;
            var infStage = colObj ? (colObj.stage || 1) : 1;
            // 4-Stage Unit Infestation Pacing:
            // S1: disabled; S2: T1-T2 at 0.75x; S3: T1-T4 at 1.0x; S4: all tiers (incl. T5) at 1.20x
            var maxInfTier = (infStage >= 4) ? 5 : (infStage === 3 ? 4 : (infStage === 2 ? 2 : 0));
            if (spec.tier > maxInfTier) {
                rawGain = 0;
            } else {
                var stageInfMult = (infStage >= 4) ? 1.20 : (infStage === 3 ? 1.0 : 0.75);
                var adrenalMult = (colObj && colObj.adrenal) ? 1.25 : 1.0;

                // Damaged hulls infect up to 1.85x faster (no hard HP lock — full HP is simply tougher!)
                var hpVuln = 1.0 + Math.max(0, 1.0 - hpFrac) * 0.85;

                // Friendly Quarantine Pylon / Cryo-Dome slows infection by 60%
                var containMult = isNearFriendlyContainment(u, snap) ? 0.40 : 1.0;

                // Active shields slow infection by 35% (never hard-blocks!)
                var shieldMult = (shieldAmt > 25) ? 0.65 : 1.0;

                // Slight grace for human-piloted unit
                var playerMult = 1.0;
                try { if (typeof u.isPlayer === "function" && u.isPlayer()) playerMult = 0.75; } catch (ePm) {}

                var evoInfMult = evoMod.getAssimilateMult(bestNeoTeam);
                var netGain = (rawGain * spec.resist * hpVuln * adrenalMult * evoInfMult * stageInfMult * containMult * shieldMult * playerMult * speedScale) * dtSec;

                if (!st && netGain > 0) {
                st = {
                    unit: u,
                    uName: uName,
                    team: bestNeoTeam,
                    teamId: String(bestNeoTeam.id),
                    prog: 0,
                    tier: spec.tier,
                    warned50: false,
                    tethers: tethers
                };
                unitInfestById[uid] = st;
            }
                if (st) {
                    st.unit = u;
                    st.uName = uName;
                    st.team = bestNeoTeam;
                    st.teamId = String(bestNeoTeam.id);
                    st.tethers = tethers;
                    st.prog = Math.max(0, st.prog + netGain);
                }
            }
        } else if (st) {
            // Self-purge when pressure is removed (faster inside Quarantine Pylons/Cryo-Domes!)
            var purgeMult = isNearFriendlyContainment(u, snap) ? 2.0 : 1.0;
            st.tethers = [];
            st.prog -= (spec.decay * purgeMult) * dtSec;
        }

        if (st) {
            if (st.prog <= 0.001) {
                delete unitInfestById[uid];
            } else {
                seen[uid] = true;
                if (spec.warn && !st.warned50 && st.prog >= 0.50) {
                    st.warned50 = true;
                    var uNm = (u.type && u.type.localizedName) ? String(u.type.localizedName) : uName;
                    showUnitInfectAlert("[#ff6b88]NEURAL BREACH WARNING![] T" + spec.tier + " " + uNm + " infection at 50% — cleanse with Quarantine Pylon / Sterilizer Drone!");
                }
                if (st.prog >= 1.0) {
                    executeUnitTransform(u, uName, spec, st.team, snap);
                }
            }
        }
    }

    for (var k in unitInfestById) {
        if (!Object.prototype.hasOwnProperty.call(unitInfestById, k)) continue;
        if (!seen[k]) delete unitInfestById[k];
    }
}

function adoptReloadedInfestedUnits(snap) {
    if (!snap || !snap.bioUnits || snap.bioUnits.length === 0) return;
    var playerTeam = null;
    try { if (Vars.player && typeof Vars.player.team === "function") playerTeam = Vars.player.team(); } catch (ePt) {}
    var bUnits = snap.bioUnits;
    for (var i = 0; i < bUnits.length; i++) {
        var bu = bUnits[i];
        if (!isUnitValid(bu) || hijackedById[bu.id]) continue;
        var nm = String(bu.type.name || "");
        if (nm.indexOf("restored-mind-infested-") !== 0) continue;
        var origKey = nm.substring("restored-mind-infested-".length);
        var sp = EREKIR_UNIT_SPECS[origKey];
        if (!sp) continue;
        var isHumanOwned = !!(playerTeam && bu.team === playerTeam);
        hijackedById[bu.id] = {
            unit: bu,
            uName: origKey,
            team: bu.team,
            teamId: String(bu.team.id),
            tier: sp.tier,
            mites: sp.mites,
            degen: isHumanOwned ? 0 : sp.degen,
            nextOrderAt: 0
        };
    }
}

function updateHijackedUnits(snap, dtSec) {
    adoptReloadedInfestedUnits(snap);
    var now = Time.time;
    for (var id in hijackedById) {
        if (!Object.prototype.hasOwnProperty.call(hijackedById, id)) continue;
        var h = hijackedById[id];
        if (!h || !isUnitValid(h.unit)) {
            delete hijackedById[id];
            continue;
        }
        var u = h.unit;

        var onCreep = false;
        if (!u.type.flying) {
            var cr = creepMod.getCreepAt(Math.floor(u.x / Vars.tilesize), Math.floor(u.y / Vars.tilesize));
            if (cr && cr.team === h.team) onCreep = true;
        }
        var degenDmg = u.maxHealth * h.degen * (onCreep ? 0.45 : 1.0) * dtSec;
        if (degenDmg > 0.5) {
            try { u.damagePierce ? u.damagePierce(degenDmg) : u.damage(degenDmg); } catch (eDg) {}
        }

        if (h.degen > 0 && now >= h.nextOrderAt) {
            h.nextOrderAt = now + 180;
            directHijackedUnit(u, h.team, snap);
        }
    }
}

function cleanseUnit(u, amount) {
    if (!u) return false;
    var st = unitInfestById[u.id];
    if (!st) return false;
    try {
        var dSt = colonyMod.refs.dormantSporesStatus;
        if (dSt && u.unapply) u.unapply(dSt);
    } catch (eDs) {}
    st.prog -= (typeof amount === "number" ? amount : 0.30);
    if (st.prog <= 0.001) {
        delete unitInfestById[u.id];
    }
    return true;
}

function applyDropUnitShock(wx, wy, neoTeam, baseShock) {
    if (Vars.net && Vars.net.client()) return;
    if (!config.assimilateEnabled() || !neoTeam) return;
    var secProfU = campaignMod.isCampaignPacingActive() ? campaignMod.getSectorProfile() : null;
    if (secProfU && secProfU.allowAssimilate === false) return;
    var snap = colonyMod.getSnapshot();
    if (!snap || !snap.erekirUnits) return;

    var eUnits = snap.erekirUnits;
    var r2 = 128 * 128;
    for (var i = 0; i < eUnits.length; i++) {
        var u = eUnits[i];
        if (!isUnitValid(u) || u.team === neoTeam) continue;
        if (snap.teams && snap.teams[String(u.team.id)]) continue;
        var dx = u.x - wx;
        var dy = u.y - wy;
        if (dx * dx + dy * dy > r2) continue;

        var uName = normalizeUnitKey(u);
        var spec = uName ? EREKIR_UNIT_SPECS[uName] : null;
        if (!spec) continue;

        var shock = (baseShock || 0.28) * spec.resist;
        if (shock < 0.02) continue;

        var st = unitInfestById[u.id];
        if (!st) {
            st = { unit: u, uName: uName, team: neoTeam, teamId: String(neoTeam.id), prog: 0, tier: spec.tier, warned50: false, tethers: [] };
            unitInfestById[u.id] = st;
        }
        st.prog = Math.min(0.99, st.prog + shock);
    }
}

function getInfestedUnitProgress(u) {
    if (!u) return 0;
    var st = unitInfestById[u.id];
    return st ? st.prog : 0;
}

function getInfestTeamForUnit(u) {
    if (!u) return null;
    var st = unitInfestById[u.id];
    return (st && st.team) ? st.team : null;
}

function forceTrojanTransform(u, neoTeam, snap) {
    if (Vars.net && Vars.net.client()) return false;
    if (!isUnitValid(u) || !neoTeam) return false;
    var uName = normalizeUnitKey(u);
    if (!uName) return false;
    var spec = EREKIR_UNIT_SPECS[uName];
    if (!spec) return false;
    return executeUnitTransform(u, uName, spec, neoTeam, snap);
}

function getHijackedHighTierUnits() {
    var out = [];
    for (var id in hijackedById) {
        if (!Object.prototype.hasOwnProperty.call(hijackedById, id)) continue;
        var h = hijackedById[id];
        if (h && h.tier >= 4 && isUnitValid(h.unit)) out.push(h.unit);
    }
    return out;
}

function isErekirInfectableName(name) {
    return !!(name && EREKIR_UNIT_SPECS[String(name)]);
}

function getUnitSpecByName(name) {
    return name ? (EREKIR_UNIT_SPECS[String(name)] || null) : null;
}

var PKT_UINF_SYNC = "rm-uinf-sync";
var uinfNetHooked = false;
var clientUnitOverlays = [];
var uinfSyncAccum = 0;
var hadUinfSync = false;

function sendUnitInfectSync(emptyClear) {
    if (!(Vars.net && Vars.net.server())) return;
    var parts = [];
    if (!emptyClear) {
        for (var id in unitInfestById) {
            if (!Object.prototype.hasOwnProperty.call(unitInfestById, id)) continue;
            var st = unitInfestById[id];
            if (!st || !isUnitValid(st.unit) || st.prog < 0.03) continue;
            parts.push(
                (st.unit.id | 0) + "," +
                Math.max(30, Math.min(1000, Math.round(st.prog * 1000)))
            );
            if (parts.length >= 28) break;
        }
    }
    try {
        if (typeof Call !== "undefined" && typeof Call.clientPacketReliable === "function") {
            Call.clientPacketReliable(PKT_UINF_SYNC, parts.join(";"));
        }
    } catch (eNet) {}
}

function applyUnitInfectNetPacket(payload) {
    if (!(Vars.net && Vars.net.client())) return;
    clientUnitOverlays = [];
    if (!payload || payload.length === 0) return;
    var items = String(payload).split(";");
    for (var i = 0; i < items.length && i < 28; i++) {
        var f = items[i].split(",");
        if (f.length < 2) continue;
        var uid = parseInt(f[0], 10);
        var pm = parseInt(f[1], 10);
        if (isNaN(uid) || isNaN(pm)) continue;
        clientUnitOverlays.push({
            uid: uid,
            prog: Math.max(0.03, Math.min(1.0, pm / 1000.0))
        });
    }
}

function initUnitInfect() {
    bindInfestedUnitSprites();
    ensureCreepStageSprite();
    if (!uinfNetHooked) {
        uinfNetHooked = true;
        try {
            if (typeof Vars !== "undefined" && Vars.netClient && typeof Vars.netClient.addPacketHandler === "function") {
                Vars.netClient.addPacketHandler(PKT_UINF_SYNC, cons(function(payload) {
                    applyUnitInfectNetPacket(payload);
                }));
            }
        } catch (eNet) {}
    }
    if (eventsBound) return;
    eventsBound = true;

    try {
        if (typeof UnitDestroyEvent !== "undefined") {
            Events.on(UnitDestroyEvent, function(e) {
                if (Vars.net && Vars.net.client()) return;
                if (!e || !e.unit) return;
                var u = e.unit;
                var uid = u.id;
                delete unitInfestById[uid];

                var h = hijackedById[uid];
                if (!h) return;
                delete hijackedById[uid];

                var refs = colonyMod.refs;
                var miteType = refs.miteUnit;
                if (miteType && h.team) {
                    var cnt = Math.min(5, Math.max(1, h.mites | 0));
                    for (var m = 0; m < cnt; m++) {
                        try {
                            var ang = (m / cnt) * Math.PI * 2 + Math.random() * 0.5;
                            var sx = u.x + Math.cos(ang) * 14;
                            var sy = u.y + Math.sin(ang) * 14;
                            var spawned = miteType.spawn(h.team, sx, sy);
                            if (spawned) colonyMod.registerSpawnedBioUnit(spawned);
                        } catch (eM) {}
                    }
                }
            });
        }
    } catch (eEvt) {}
}

function updateUnitInfect() {
    if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;

    var dtSec = Time.delta / 60.0;
    if (dtSec <= 0) return;

    for (var ri = hijackRings.length - 1; ri >= 0; ri--) {
        var r = hijackRings[ri];
        r.radius += dtSec * (r.isT5 ? 210 : 145);
        r.alpha = Math.max(0, 1.0 - (r.radius / r.maxRadius));
        if (r.radius >= r.maxRadius) hijackRings.splice(ri, 1);
    }

    if (Vars.net && Vars.net.client()) return;

    var snap = colonyMod.getSnapshot();
    if (!snap) return;

    var secProfLive = campaignMod.isCampaignPacingActive() ? campaignMod.getSectorProfile() : null;
    if (config.assimilateEnabled() && (!secProfLive || secProfLive.allowAssimilate !== false)) {
        infectAccum += dtSec;
        if (infectAccum >= 0.40) {
            var stepDt = infectAccum;
            infectAccum = 0;
            updateUnitInfectionPass(snap, stepDt);
        }
    }

    sustainAccum += dtSec;
    if (sustainAccum >= 0.70) {
        var susDt = sustainAccum;
        sustainAccum = 0;
        updateHijackedUnits(snap, susDt);
    }

    if (Vars.net && Vars.net.server()) {
        uinfSyncAccum += dtSec;
        if (uinfSyncAccum >= 0.75) {
            uinfSyncAccum = 0;
            var hasAnyU = false;
            for (var uk in unitInfestById) {
                if (Object.prototype.hasOwnProperty.call(unitInfestById, uk) && unitInfestById[uk] && unitInfestById[uk].prog >= 0.03) {
                    hasAnyU = true;
                    break;
                }
            }
            if (hasAnyU) {
                sendUnitInfectSync(false);
                hadUinfSync = true;
            } else if (hadUinfSync) {
                sendUnitInfectSync(true);
                hadUinfSync = false;
            }
        }
    }
}

function getUnitOverlayLayer(u) {
    if (!u || !u.type) return Layer.flyingUnit + 0.5;
    if (u.type.flying) {
        if (u.type.lowAltitude && typeof Layer.flyingUnitLow === "number") return Layer.flyingUnitLow + 0.55;
        return (typeof Layer.flyingUnit === "number" ? Layer.flyingUnit : 115) + 0.55;
    }
    if (typeof u.type.legCount === "number" && u.type.legCount > 0) {
        return (typeof Layer.legUnit === "number" ? Layer.legUnit : 75) + 0.55;
    }
    return (typeof Layer.groundUnit === "number" ? Layer.groundUnit : 60) + 0.55;
}

function drawUnitInfectEffects() {
    if (!Vars.state || !Vars.state.isPlaying()) return;
    ensureCreepStageSprite();

    try {
        var isClient = !!(Vars.net && Vars.net.client());
        var hasInf = false;
        if (isClient) {
            hasInf = (clientUnitOverlays.length > 0);
        } else {
            for (var k1 in unitInfestById) {
                if (Object.prototype.hasOwnProperty.call(unitInfestById, k1)) { hasInf = true; break; }
            }
        }
        if (!hasInf && hijackRings.length === 0) return;

        var cam = Core.camera;
        if (!cam) return;
        var camX = cam.position.x;
        var camY = cam.position.y;
        var halfW = cam.width * 0.5 + 110;
        var halfH = cam.height * 0.5 + 110;
        var nowT = Time.time;

        // 1. Actively Infecting Erekir Units: Creeping Tendrils Sprite + Violet Tethers + Progress Bar
        if (hasInf && isClient && Groups && Groups.unit) {
            for (var ci = 0; ci < clientUnitOverlays.length; ci++) {
                var ce = clientUnitOverlays[ci];
                if (!ce || ce.prog < 0.03) continue;
                var cu = Groups.unit.getByID(ce.uid);
                if (!cu || !isUnitValid(cu)) continue;
                if (Math.abs(cu.x - camX) > halfW || Math.abs(cu.y - camY) > halfH) continue;

                var cKey = normalizeUnitKey(cu);
                var cSpec = cKey ? EREKIR_UNIT_SPECS[cKey] : null;
                var cLayer = getUnitOverlayLayer(cu);

                if (creepStageReg) {
                    var cSzC = (cSpec ? cSpec.drawSz : Math.max(18, (cu.hitSize || 14) * 1.45)) * (0.82 + ce.prog * 0.30);
                    Draw.z(cLayer);
                    Draw.color();
                    Draw.alpha(Math.min(0.95, 0.35 + ce.prog * 0.62));
                    Draw.rect(creepStageReg, cu.x, cu.y, cSzC, cSzC, nowT * 0.65);
                }

                Draw.z(Layer.flyingUnit + 1.2);
                var chs = Math.max(10, cu.hitSize || 14);
                var cBarW = Math.max(20, chs * 1.35);
                var cBarY = cu.y + chs * 0.85 + 6;
                Draw.color(Color.black);
                Draw.alpha(0.72);
                Fill.rect(cu.x, cBarY, cBarW + 2, 4.4);
                Draw.color(ce.prog > 0.65 ? Pal.neoplasm1 : Pal.neoplasm2);
                Draw.alpha(0.96);
                Fill.rect(cu.x - cBarW * 0.5 + (cBarW * ce.prog) * 0.5, cBarY, cBarW * ce.prog, 2.6);
            }
        } else if (hasInf) {
            for (var id in unitInfestById) {
                if (!Object.prototype.hasOwnProperty.call(unitInfestById, id)) continue;
                var st = unitInfestById[id];
                if (!st || !isUnitValid(st.unit) || st.prog < 0.03) continue;
                var u = st.unit;
                if (Math.abs(u.x - camX) > halfW || Math.abs(u.y - camY) > halfH) continue;

                var uSpec = EREKIR_UNIT_SPECS[st.uName];
                var uLayer = getUnitOverlayLayer(u);

                if (creepStageReg) {
                    var cSz = (uSpec ? uSpec.drawSz : Math.max(18, (u.hitSize || 14) * 1.45)) * (0.82 + st.prog * 0.30);
                    Draw.z(uLayer);
                    Draw.color();
                    Draw.alpha(Math.min(0.95, 0.35 + st.prog * 0.62));
                    Draw.rect(creepStageReg, u.x, u.y, cSz, cSz, nowT * 0.65);
                }

                Draw.z(Layer.flyingUnit + 1.2);
                if (st.tethers && st.tethers.length > 0) {
                    Draw.color(Pal.neoplasm1);
                    Draw.alpha(0.48 + st.prog * 0.42);
                    Lines.stroke(1.4 + st.prog * 1.1);
                    for (var ti = 0; ti < st.tethers.length; ti++) {
                        Lines.line(st.tethers[ti].x, st.tethers[ti].y, u.x, u.y);
                    }
                }

                var hs = Math.max(10, u.hitSize || 14);
                var barW = Math.max(20, hs * 1.35);
                var barY = u.y + hs * 0.85 + 6;
                Draw.color(Color.black);
                Draw.alpha(0.72);
                Fill.rect(u.x, barY, barW + 2, 4.4);
                Draw.color(st.prog > 0.65 ? Pal.neoplasm1 : Pal.neoplasm2);
                Draw.alpha(0.96);
                Fill.rect(u.x - barW * 0.5 + (barW * st.prog) * 0.5, barY, barW * st.prog, 2.6);
            }
        }

        // 2. Transformation Shockwave Rings
        if (hijackRings.length > 0) {
            Draw.z(Layer.effect + 1.1);
            for (var j = 0; j < hijackRings.length; j++) {
                var cr = hijackRings[j];
                if (Math.abs(cr.x - camX) > halfW + cr.radius || Math.abs(cr.y - camY) > halfH + cr.radius) continue;
                Draw.color(cr.isT5 ? Pal.remove : Pal.neoplasm1);
                Draw.alpha(cr.alpha * 0.90);
                Lines.stroke((cr.isT5 ? 4.2 : 2.8) * cr.alpha + 0.7);
                Lines.circle(cr.x, cr.y, cr.radius);
            }
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (eDraw) {}
}

function resetWorld() {
    unitInfestById = {};
    clientUnitOverlays = [];
    hijackedById = {};
    hijackRings = [];
    infectAccum = 0;
    sustainAccum = 0;
    uinfSyncAccum = 0;
    hadUinfSync = false;
}

module.exports = {
    initUnitInfect: initUnitInfect,
    updateUnitInfect: updateUnitInfect,
    drawUnitInfectEffects: drawUnitInfectEffects,
    cleanseUnit: cleanseUnit,
    applyDropUnitShock: applyDropUnitShock,
    getInfestedUnitProgress: getInfestedUnitProgress,
    getInfestTeamForUnit: getInfestTeamForUnit,
    forceTrojanTransform: forceTrojanTransform,
    getHijackedHighTierUnits: getHijackedHighTierUnits,
    isErekirInfectableName: isErekirInfectableName,
    getUnitSpecByName: getUnitSpecByName,
    resetWorld: resetWorld
};
