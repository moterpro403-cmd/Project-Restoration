// Neoplasm: Living Infection + Apex - Spawner Binder, Hatch Controller & Base FX Patcher (v1.6.8)
// Consumes na-colony.js shared snapshot + True Evolution dynamic caps + native Neoplasm AI binding
// + Removes giant reactor-explosion Fx.neoplasmSplat from base Java units (Mule, Worm, Pallium, Behemoth)
// + Safe clear-pad Leviathan hatching & 3-second post-hatch diagnostic guard.

var config = require("na-config");
var colonyMod = require("na-colony");
var evoMod = require("na-evolution");
var audioMod = require("na-audio");
var campaignMod = require("na-campaign");

var bound = false;
var baseFxPatched = false;
var podMap = null;
var tickAccum = 0;
var pendingCordHeals = [];
var watchedHatches = [];

var cachedFlyAICls = null;
var cachedHugAICls = null;

function createAIInstance(isFlying) {
    try {
        if (isFlying) {
            if (!cachedFlyAICls) cachedFlyAICls = colonyMod.loadClassicClass("classicMod.library.ai.NeoplasmFlyingAI");
            if (cachedFlyAICls) return cachedFlyAICls.getDeclaredConstructor().newInstance();
        } else {
            if (!cachedHugAICls) cachedHugAICls = colonyMod.loadClassicClass("classicMod.library.ai.NeoplasmHugAI");
            if (cachedHugAICls) return cachedHugAICls.getDeclaredConstructor().newInstance();
        }
    } catch (e1) {
        // Fallback below
    }
    return isFlying ? new FlyingAI() : new GroundAI();
}

function shouldUseColonyAI(u) {
    return colonyMod.useColonyAI(u);
}

function bindColonyAI(unitType, isFlying) {
    if (!unitType) return;
    try {
        unitType.aiController = prov(function() {
            return createAIInstance(isFlying);
        });
        unitType.controller = func(function(u) {
            if (shouldUseColonyAI(u)) {
                return createAIInstance(isFlying);
            }
            return new CommandAI();
        });
    } catch (e) {
        Log.err("[NeoplasmApex] Could not bind colony AI on " + unitType.name + ": " + e);
    }
}

function fixUnitSpawnAbilities(unitType, spawnUnit) {
    if (!unitType || !spawnUnit || !unitType.abilities) return;
    try {
        for (var i = 0; i < unitType.abilities.size; i++) {
            var ab = unitType.abilities.get(i);
            if (!ab) continue;
            if (typeof UnitSpawnAbility !== "undefined" && ab instanceof UnitSpawnAbility) {
                if (!ab.unit) ab.unit = spawnUnit;
            }
        }
    } catch (e) {
        // Ignore
    }
}

function replaceGiantSplatOnBullet(bt, badFx, heavyFx, lightFx, depth) {
    if (!bt || depth > 3) return;
    try {
        var useFx = (bt.splashDamageRadius && bt.splashDamageRadius >= 16) ? heavyFx : lightFx;
        if (!useFx) useFx = lightFx || heavyFx;
        if (useFx) {
            if (bt.hitEffect === badFx) bt.hitEffect = useFx;
            if (bt.despawnEffect === badFx) bt.despawnEffect = useFx;
            if (bt.shootEffect === badFx) bt.shootEffect = lightFx || useFx;
            if (bt.smokeEffect === badFx) bt.smokeEffect = lightFx || useFx;
        }
        if (bt.fragBullet && bt.fragBullet !== bt) {
            replaceGiantSplatOnBullet(bt.fragBullet, badFx, heavyFx, lightFx, depth + 1);
        }
    } catch (e) {
        // Ignore
    }
}

function patchBaseUnitEffects() {
    if (baseFxPatched) return;
    try {
        var badFx = (typeof Fx !== "undefined") ? Fx["neoplasm" + "Splat"] : null;
        if (!badFx) return;
        var heavyFx = colonyMod.getSplatEffect();
        var lightFx = (typeof Fx !== "undefined" && Fx.hitBulletColor) ? Fx.hitBulletColor : heavyFx;

        var units = Vars.content.units();
        for (var i = 0; i < units.size; i++) {
            var ut = units.get(i);
            if (!ut || !ut.name) continue;
            var nm = String(ut.name);
            if (nm.indexOf("restored-mind-") !== 0) continue;
            if (ut.weapons) {
                for (var w = 0; w < ut.weapons.size; w++) {
                    var wp = ut.weapons.get(w);
                    if (wp && wp.bullet) {
                        replaceGiantSplatOnBullet(wp.bullet, badFx, heavyFx, lightFx, 0);
                    }
                }
            }
        }
        baseFxPatched = true;
    } catch (e) {
        Log.err("[NeoplasmApex] Base unit FX patch error: " + e);
    }
}

function bindApexContent() {
    colonyMod.ensureRefs();
    patchBaseUnitEffects();
    var refs = colonyMod.refs;

    var bindings = [
        { pod: refs.mitePod, unit: refs.miteUnit, key: "mite", req: [2, 0, 0, 0], count: 1 },
        { pod: refs.viperPod, unit: refs.viperUnit, key: "viper", req: [0, 3, 1, 0], count: 1 },
        { pod: refs.matriarchPod, unit: refs.matriarchUnit, key: "matriarch", req: [4, 0, 2, 0], count: 1 },
        { pod: refs.leviathanPod, unit: refs.leviathanUnit, key: "leviathan", req: [0, 0, 6, 5], count: 1 },
        { pod: refs.infectorPod, unit: refs.infectorUnit, key: "infector", req: [3, 0, 1, 0], count: 1 },
        { pod: refs.ramPod, unit: refs.ramUnit, key: "ram", req: [0, 4, 1, 0], count: 1 },
        { pod: refs.waspPod, unit: refs.waspUnit, key: "wasp", req: [4, 0, 1, 0], count: 1 },
        { pod: refs.colossusPod, unit: refs.colossusUnit, key: "colossus", req: [0, 5, 4, 2], count: 1 },
        { pod: refs.weaverPod, unit: refs.weaverUnit, key: "weaver", req: [0, 3, 2, 0], count: 1 },
        { pod: refs.lurkerPod, unit: refs.lurkerUnit, key: "lurker", req: [0, 4, 2, 0], count: 1 },
        { pod: refs.riftPod, unit: refs.riftSovereignUnit, key: "rift", req: [0, 0, 6, 5], count: 1 }
    ];

    var hatchFx = colonyMod.getHatchEffect();
    var bossFx = colonyMod.getAdrenalEffect();
    var map = {};
    for (var i = 0; i < bindings.length; i++) {
        var b = bindings[i];
        if (b.unit) {
            try {
                b.unit.envEnabled = -1;
                b.unit.envDisabled = 0;
                b.unit.envRequired = 0;
                b.unit.useUnitCap = false;
                if (!b.unit.flying && typeof Pathfinder !== "undefined" && typeof Pathfinder.costLegs === "number") {
                    b.unit.flowfieldPathType = Pathfinder.costLegs;
                    b.unit.allowLegStep = true;
                }
            } catch (eEnv) {}
        }
        if (b.pod && b.unit) {
            try {
                b.pod.spawn = b.unit;
                var targetFx = (b.key === "leviathan" || b.key === "rift") ? bossFx : hatchFx;
                if (targetFx) b.pod.spawnEffect = targetFx;
            } catch (eBind) {
                Log.err("[NeoplasmApex] Failed binding spawn on " + b.pod.name + ": " + eBind);
            }
            map[String(b.pod.name)] = b;
        }
    }
    podMap = map;

    bindColonyAI(refs.miteUnit, false);
    bindColonyAI(refs.viperUnit, false);
    bindColonyAI(refs.matriarchUnit, true);
    bindColonyAI(refs.leviathanUnit, false);
    bindColonyAI(refs.riftSovereignUnit, false);
    bindColonyAI(refs.infectorUnit, true);
    bindColonyAI(refs.ramUnit, false);
    bindColonyAI(refs.waspUnit, true);
    bindColonyAI(refs.colossusUnit, false);
    bindColonyAI(refs.weaverUnit, false);
    bindColonyAI(refs.lurkerUnit, false);
    if (refs.scavengerUnit) {
        try {
            refs.scavengerUnit.envEnabled = -1;
            refs.scavengerUnit.envDisabled = 0;
            refs.scavengerUnit.envRequired = 0;
            refs.scavengerUnit.useUnitCap = false;
            refs.scavengerUnit.aiController = prov(function() { return new FlyingAI(); });
            refs.scavengerUnit.controller = func(function(u) {
                return shouldUseColonyAI(u) ? new FlyingAI() : new CommandAI();
            });
        } catch (eScav) {}
    }

    fixUnitSpawnAbilities(refs.matriarchUnit, refs.miteUnit);
    fixUnitSpawnAbilities(refs.leviathanUnit, refs.miteUnit);
    fixUnitSpawnAbilities(refs.riftSovereignUnit, refs.larvaUnit);
    fixUnitSpawnAbilities(refs.aegisSovereignUnit, refs.sterilizerDroneUnit);
    fixUnitSpawnAbilities(refs.bulwarkWardenUnit, refs.cordonDroneUnit);
    fixUnitSpawnAbilities(refs.naniteSwarmUnit, refs.quarantineNaniteUnit);

    // Bind native 60 FPS NeoplasmHugAI / NeoplasmFlyingAI across all 15 Parasitic Infested Erekir units
    // (preserving player RTS CommandAI ownership via shouldUseColonyAI and keeping tank faceTarget: false intact).
    var infTanks = [
        "restored-mind-infested-stell", "restored-mind-infested-locus", "restored-mind-infested-precept",
        "restored-mind-infested-vanquish", "restored-mind-infested-conquer"
    ];
    var infMechs = [
        "restored-mind-infested-merui", "restored-mind-infested-cleroi", "restored-mind-infested-anthicus",
        "restored-mind-infested-tecta", "restored-mind-infested-collaris"
    ];
    var infShips = [
        "restored-mind-infested-elude", "restored-mind-infested-avert", "restored-mind-infested-obviate",
        "restored-mind-infested-quell", "restored-mind-infested-disrupt"
    ];
    function getInfSafe(nm) {
        try { return Vars.content.unit(nm); } catch (eInf) { return null; }
    }
    for (var it = 0; it < infTanks.length; it++) {
        var uTk = getInfSafe(infTanks[it]);
        if (uTk) {
            try { uTk.envEnabled = -1; uTk.envDisabled = 0; uTk.envRequired = 0; uTk.useUnitCap = false; } catch (eTk) {}
            bindColonyAI(uTk, false);
        }
    }
    for (var im = 0; im < infMechs.length; im++) {
        var uMc = getInfSafe(infMechs[im]);
        if (uMc) {
            try {
                uMc.envEnabled = -1; uMc.envDisabled = 0; uMc.envRequired = 0; uMc.useUnitCap = false;
                if (typeof Pathfinder !== "undefined" && typeof Pathfinder.costLegs === "number") {
                    uMc.flowfieldPathType = Pathfinder.costLegs;
                    uMc.allowLegStep = true;
                }
            } catch (eMc) {}
            bindColonyAI(uMc, false);
        }
    }
    for (var ish = 0; ish < infShips.length; ish++) {
        var uSh = getInfSafe(infShips[ish]);
        if (uSh) {
            try { uSh.envEnabled = -1; uSh.envDisabled = 0; uSh.envRequired = 0; uSh.useUnitCap = false; } catch (eSh) {}
            bindColonyAI(uSh, true);
        }
    }

    bound = true;
}

function hasRequiredInputsJS(b, req) {
    for (var t = 0; t < 4; t++) {
        if (req[t] > 0 && colonyMod.countBuildingTier(b, t) < req[t]) return false;
    }
    return true;
}

function consumeTierInputsJS(b, req) {
    var refs = colonyMod.refs;
    if (!b || !b.items || !refs.tierItems) return;
    for (var t = 0; t < 4; t++) {
        var rem = req[t];
        if (rem <= 0) continue;
        var list = refs.tierItems[t];
        for (var i = 0; i < list.length && rem > 0; i++) {
            var it = list[i];
            var avail = b.items.get(it);
            if (avail > 0) {
                var take = Math.min(avail, rem);
                b.items.remove(it, take);
                rem -= take;
            }
        }
    }
}

function canApexPodHatch(team, unitType, key, col) {
    if (!team || !unitType) return false;
    try {
        if (unitType.isBanned && unitType.isBanned()) return false;
    } catch (eBan) {
        // Ignore
    }

    var currentCount = 0;
    try {
        currentCount = team.data().countType(unitType);
    } catch (eCnt) {
        if (col && col.apexUnits) currentCount = col.apexUnits[key] || 0;
    }

    var h = Math.max(1, col ? col.hearts : 1);
    var fortT = evoMod.getTraitTier(team, "fortress");
    var thermT = evoMod.getTraitTier(team, "thermal");
    var cryoT = evoMod.getTraitTier(team, "cryo");
    var aaT = evoMod.getTraitTier(team, "antiAir");
    var swT = evoMod.getTraitTier(team, "swarm");
    var contT = evoMod.getTraitTier(team, "containment");

    var isCamp = campaignMod.isCampaignPacingActive();

    // Global army cap applies strictly in Campaign defender sectors!
    if (isCamp && key !== "leviathan" && key !== "rift" && !colonyMod.isTeamUnderGlobalBioCap(team, col)) {
        return false;
    }

    // Outside Campaign (Custom Game / Sandbox / Multiplayer / Hive), scale per-unit caps with the Brood Cap slider!
    var budScale = 1.0;
    if (!isCamp) {
        try {
            budScale = Math.max(50, Math.min(200, Core.settings.getInt("neoplasm-brood-cap", 100))) / 100.0;
        } catch (eB) {}
    }

    if (key === "leviathan" || key === "rift") {
        var maxApex = isCamp ? ((h >= 5) ? 2 : 1) : Math.max(1, Math.min(3, Math.round(((h >= 4) ? 2 : 1) * budScale)));
        return currentCount < maxApex;
    }
    var compBias = evoMod.getUnitCompositionBias(team, key);

    if (key === "matriarch") {
        var baseMat = isCamp ? ((h >= 4 || thermT >= 2) ? 2 : 1) : Math.max(1, Math.min(4, Math.floor(h / 2) + (thermT >= 1 ? 1 : 0)));
        return currentCount < Math.max(1, Math.min(5, Math.round(baseMat * budScale * compBias)));
    }
    if (key === "viper") {
        var vipBonus = (fortT >= 2 || cryoT >= 2 || aaT >= 2) ? 1 : 0;
        var baseVip = isCamp ? Math.max(1, Math.min(5, Math.ceil(h * 0.75) + vipBonus)) : Math.max(2, Math.min(10, h + 1 + vipBonus));
        return currentCount < Math.max(1, Math.min(12, Math.round(baseVip * budScale * compBias)));
    }
    if (key === "mite") {
        var baseMite = isCamp ? Math.max(3, Math.min(10, 2 + h * (swT >= 2 ? 2 : 1))) : Math.max(6, Math.min(22, h * (swT >= 2 ? 3 : 2) + 2));
        return currentCount < Math.max(2, Math.min(26, Math.round(baseMite * budScale * compBias)));
    }
    if (key === "infector") {
        var infBonus = (fortT >= 2 || contT >= 2) ? 1 : 0;
        var baseInf = isCamp ? Math.max(2, Math.min(5, Math.ceil(h * 0.75) + infBonus)) : Math.max(3, Math.min(10, h + 1 + infBonus));
        return currentCount < Math.max(1, Math.min(12, Math.round(baseInf * budScale * compBias)));
    }
    if (key === "ram") {
        var baseRam = isCamp ? Math.max(1, Math.min(3, Math.ceil(h * 0.5) + (fortT >= 2 || aaT >= 2 ? 1 : 0))) : Math.max(2, Math.min(6, Math.ceil(h * 0.8) + (fortT >= 2 || aaT >= 2 ? 1 : 0)));
        return currentCount < Math.max(1, Math.min(8, Math.round(baseRam * budScale * compBias)));
    }
    if (key === "wasp") {
        var baseWasp = isCamp ? Math.max(2, Math.min(4, Math.ceil(h * 0.65) + (thermT >= 2 || swT >= 2 ? 1 : 0))) : Math.max(3, Math.min(8, h + (thermT >= 2 || swT >= 2 ? 2 : 1)));
        return currentCount < Math.max(1, Math.min(10, Math.round(baseWasp * budScale * compBias)));
    }
    if (key === "colossus") {
        var baseCol = isCamp ? ((h >= 3 || fortT >= 3 || aaT >= 3) ? 2 : 1) : Math.max(1, Math.min(4, Math.ceil(h * 0.5)));
        return currentCount < Math.max(1, Math.min(5, Math.round(baseCol * budScale * compBias)));
    }
    if (key === "weaver") {
        var baseWeav = isCamp ? Math.max(1, Math.min(3, Math.ceil(h * 0.45))) : Math.max(2, Math.min(6, Math.ceil(h * 0.7)));
        return currentCount < Math.max(1, Math.min(6, Math.round(baseWeav * budScale * compBias)));
    }
    if (key === "lurker") {
        var baseLurk = isCamp ? Math.max(1, Math.min(4, Math.ceil(h * 0.55) + (contT >= 2 ? 1 : 0))) : Math.max(2, Math.min(8, Math.ceil(h * 0.85)));
        return currentCount < Math.max(1, Math.min(8, Math.round(baseLurk * budScale * compBias)));
    }
    return false;
}

function isTileSafeForUnit(tx, ty) {
    var worldW = Vars.world.width();
    var worldH = Vars.world.height();
    if (tx < 2 || ty < 2 || tx >= worldW - 2 || ty >= worldH - 2) return false;
    var tile = Vars.world.tile(tx, ty);
    if (!tile) return false;
    try {
        if (tile.solid()) return false;
        var fl = tile.floor();
        if (fl) {
            if (fl.isDeep && fl.isDeep()) return false;
            if (typeof fl.damageTaken === "number" && fl.damageTaken > 0) return false;
        }
        return true;
    } catch (e) {
        return false;
    }
}

function isClear3x3(cx, cy) {
    for (var dx = -1; dx <= 1; dx++) {
        for (var dy = -1; dy <= 1; dy++) {
            if (!isTileSafeForUnit(cx + dx, cy + dy)) return false;
        }
    }
    return true;
}

function findSafeHatchPos(wx, wy, isFlying, needLargePad) {
    var bx = Math.floor(wx / Vars.tilesize);
    var by = Math.floor(wy / Vars.tilesize);

    if (isFlying) {
        return {
            x: Math.max(24, Math.min(Vars.world.unitWidth() - 24, wx + (Math.random() - 0.5) * 12)),
            y: Math.max(24, Math.min(Vars.world.unitHeight() - 24, wy + (Math.random() - 0.5) * 12))
        };
    }

    // If center itself is clear (e.g., right after removing a 4x4 self-destruct Leviathan pod), use it directly!
    if (needLargePad && isClear3x3(bx, by)) {
        return { x: bx * Vars.tilesize, y: by * Vars.tilesize };
    }
    if (!needLargePad && isTileSafeForUnit(bx, by)) {
        return { x: bx * Vars.tilesize, y: by * Vars.tilesize };
    }

    var rings = needLargePad ? [1, 2, 3, 4, 5, 6] : [2, 3, 1, 4, 5];
    for (var ri = 0; ri < rings.length; ri++) {
        var r = rings[ri];
        var steps = r * 8;
        var offset = Math.floor(Math.random() * steps);
        for (var s = 0; s < steps; s++) {
            var ang = ((offset + s) % steps) * (Math.PI * 2.0 / steps);
            var tx = Math.round(bx + Math.cos(ang) * r);
            var ty = Math.round(by + Math.sin(ang) * r);
            if (needLargePad ? isClear3x3(tx, ty) : isTileSafeForUnit(tx, ty)) {
                return { x: tx * Vars.tilesize, y: ty * Vars.tilesize };
            }
        }
    }

    // Fallback to any single safe tile nearby
    for (var r2 = 1; r2 <= 6; r2++) {
        for (var dx = -r2; dx <= r2; dx++) {
            for (var dy = -r2; dy <= r2; dy++) {
                if (isTileSafeForUnit(bx + dx, by + dy)) {
                    return { x: (bx + dx) * Vars.tilesize, y: (by + dy) * Vars.tilesize };
                }
            }
        }
    }

    return {
        x: Math.max(24, Math.min(Vars.world.unitWidth() - 24, wx)),
        y: Math.max(24, Math.min(Vars.world.unitHeight() - 24, wy))
    };
}

function captureSelfDestructAnchors(b) {
    if (!b || !b.tile || !b.block) return null;
    var team = b.team;
    var size = b.block.size;
    var cx = b.tile.x;
    var cy = b.tile.y;
    var off = -Math.floor((size - 1) / 2);
    var minX = cx + off;
    var maxX = minX + size - 1;
    var minY = cy + off;
    var maxY = minY + size - 1;

    var anchors = [];
    function findSideAnchor(coords) {
        for (var k = 0; k < coords.length; k++) {
            var tx = coords[k].x;
            var ty = coords[k].y;
            var t = Vars.world.tile(tx, ty);
            if (t && t.build && !t.build.dead && t.build.team === team && colonyMod.isNeoplasmOrgan(t.build.block)) {
                anchors.push({ x: tx, y: ty });
                return;
            }
        }
    }

    var nSide = [], sSide = [], eSide = [], wSide = [];
    for (var px = minX; px <= maxX; px++) {
        nSide.push({ x: px, y: maxY + 1 });
        sSide.push({ x: px, y: minY - 1 });
    }
    for (var py = minY; py <= maxY; py++) {
        eSide.push({ x: maxX + 1, y: py });
        wSide.push({ x: minX - 1, y: py });
    }
    findSideAnchor(nSide);
    findSideAnchor(sSide);
    findSideAnchor(eSide);
    findSideAnchor(wSide);

    return {
        team: team,
        cx: cx,
        cy: cy,
        minX: minX,
        maxX: maxX,
        minY: minY,
        maxY: maxY,
        anchors: anchors,
        delay: 1.4
    };
}

function executeCordHealJob(job) {
    var cordBlk = colonyMod.refs.cordBlock;
    if (!job || !cordBlk) return;
    var team = job.team;
    var cx = job.cx;
    var cy = job.cy;

    var centerT = Vars.world.tile(cx, cy);
    if (centerT && !centerT.solid() && centerT.build == null) {
        try {
            colonyMod.setTileNet(centerT, cordBlk, team, 0);
        } catch (eHub) {}
    }

    var maxBranches = Math.min(4, job.anchors.length);
    for (var i = 0; i < maxBranches; i++) {
        var an = job.anchors[i];
        var tx = cx;
        var ty = cy;
        var guard = 0;
        while ((tx !== an.x || ty !== an.y) && guard < 12) {
            guard++;
            if (tx !== an.x) tx += (an.x > tx) ? 1 : -1;
            else if (ty !== an.y) ty += (an.y > ty) ? 1 : -1;
            if (tx === an.x && ty === an.y) break;
            if (tx < job.minX || tx > job.maxX || ty < job.minY || ty > job.maxY) break;
            var stepT = Vars.world.tile(tx, ty);
            if (stepT && !stepT.solid() && stepT.build == null) {
                try {
                    colonyMod.setTileNet(stepT, cordBlk, team, 0);
                } catch (eStep) {}
            }
        }
    }
}

function showUiNotice(msg) {
    try {
        if (Vars.ui && Vars.ui.announce) {
            Vars.ui.announce(msg);
            return;
        }
    } catch (e) {}
    try {
        if (Vars.ui && Vars.ui.showInfoFade) Vars.ui.showInfoFade(msg);
    } catch (e2) {}
}

function showBossHatchedAlert(x, y) {
    if (!config.alertsEnabled()) return;
    audioMod.playBossRoar(x, y);
    var msg = "[#fbc0ff]Abyssal Leviathan hatched at (" + Math.round(x / Vars.tilesize) + ", " + Math.round(y / Vars.tilesize) + ")![]";
    showUiNotice(msg);
}

function hatchApexPod(b, spec, col) {
    if (!b || b.dead || !b.block || !spec || !spec.unit) return;
    try {
        if (typeof b.isValid === "function" && !b.isValid()) return;
        if (spec.unit.isBanned && spec.unit.isBanned()) return;
    } catch (ePre) {}
    var refs = colonyMod.refs;
    var unitType = spec.unit;
    var team = b.team;
    var bx = b.x;
    var by = b.y;
    var selfDestruct = !!(b.block.selfDestruct);
    var spawnCount = Math.max(1, spec.count || b.block.spawnCount || 1);
    var isBoss = (spec.key === "leviathan" || spec.key === "rift");

    // Re-enforce environment compatibility right before hatching
    try {
        unitType.envEnabled = -1;
        unitType.envDisabled = 0;
        unitType.envRequired = 0;
        unitType.useUnitCap = false;
    } catch (eEnv) {}

    consumeTierInputsJS(b, spec.req);
    b.progress = 0;
    b.speedScl = 0;

    try {
        var eff = b.block.spawnEffect || colonyMod.getHatchEffect();
        if (eff) eff.at(bx, by, b.block.spawnColor || Color.white);
    } catch (eFx) {}

    // STEP 1: For self-destruct pods, capture cord anchors & remove the pod FIRST so the 4x4 pad is 100% open!
    var healJob = null;
    if (selfDestruct) {
        healJob = captureSelfDestructAnchors(b);
        try {
            if (b.tile) colonyMod.removeTileNet(b.tile);
        } catch (eRem) {}
    }

    // STEP 2: Spawn unit(s) cleanly on the open pad via native unitType.spawn(team, x, y)
    var spawnedAny = false;
    var isFlying = !!(unitType.flying);
    for (var i = 0; i < spawnCount; i++) {
        if (i > 0 && !canApexPodHatch(team, unitType, spec.key, col)) break;
        try {
            var pos = findSafeHatchPos(bx, by, isFlying, isBoss);
            var u = null;
            if (typeof unitType.spawn === "function") {
                u = unitType.spawn(team, pos.x, pos.y);
            } else {
                u = unitType.create(team);
                if (u) {
                    u.set(pos.x, pos.y);
                    u.add();
                }
            }
            if (!u) continue;

            try {
                if (typeof u.rotation === "function") u.rotation(90);
                else u.rotation = 90;
                u.health = u.maxHealth;
                if (isBoss && typeof u.shield === "number") {
                    u.shield = 2600;
                }
            } catch (eInit) {}

            if (col && col.adrenal && refs.frenzyStatus) {
                try {
                    u.apply(refs.frenzyStatus, 600);
                } catch (eSt) {}
            }

            if (isBoss && watchedHatches.length < 6) {
                watchedHatches.push({
                    unit: u,
                    type: unitType,
                    elapsed: 0,
                    sx: pos.x,
                    sy: pos.y
                });
            }
            colonyMod.registerSpawnedBioUnit(u);
            spawnedAny = true;
        } catch (eSp) {
            Log.err("[NeoplasmApex] Hatch spawn error (" + spec.key + "): " + eSp);
        }
    }

    // STEP 3: Defer cord healing by 1.4s so solid cords are never placed inside the newly hatched boss
    if (healJob) {
        if (isBoss) {
            pendingCordHeals.push(healJob);
        } else {
            executeCordHealJob(healJob);
        }
    }

    if (spawnedAny) {
        colonyMod.chargeAdrenal(team, isBoss ? 0.15 : 0.035);
        if (isBoss) {
            showBossHatchedAlert(bx, by);
        }
    } else if (!selfDestruct && !b.dead) {
        // Failed spawn recovery: retain 50% incubation so pod retries cleanly instead of wasting full cycle
        var retryT = b.block.spawnTime || 360;
        b.progress = retryT * 0.50;
    }
}

function tickPendingAndWatches(dtSec) {
    // 1. Deferred cord healing after Leviathan clears its nest
    for (var i = pendingCordHeals.length - 1; i >= 0; i--) {
        pendingCordHeals[i].delay -= dtSec;
        if (pendingCordHeals[i].delay <= 0) {
            executeCordHealJob(pendingCordHeals[i]);
            pendingCordHeals.splice(i, 1);
        }
    }

    // 2. Post-hatch 3-second Leviathan health/survival diagnostic
    for (var w = watchedHatches.length - 1; w >= 0; w--) {
        var wh = watchedHatches[w];
        wh.elapsed += dtSec;
        var u = wh.unit;
        if (!u || u.dead || (u.isValid && !u.isValid())) {
            try {
                var env = Vars.state && Vars.state.rules ? Vars.state.rules.env : -1;
                var supEnv = wh.type && wh.type.supportsEnv ? wh.type.supportsEnv(env) : "na";
                var ban = wh.type && wh.type.isBanned ? wh.type.isBanned() : "na";
                var t = Vars.world.tileWorld(wh.sx, wh.sy);
                var fl = (t && t.floor()) ? String(t.floor().name) : "null";
                var bl = (t && t.block()) ? String(t.block().name) : "null";
                var diag = "[#ff8888]Leviathan died " + wh.elapsed.toFixed(1) + "s after hatch! env=" + env +
                    " sup=" + supEnv + " ban=" + ban + " hp=" + (u ? Math.round(u.health) : -1) +
                    " fl=" + fl + " bl=" + bl + "[]";
                Log.warn("[NeoplasmApex] " + diag);
                showUiNotice(diag);
            } catch (eDiag) {}
            watchedHatches.splice(w, 1);
            continue;
        }
        if (wh.elapsed >= 3.0) {
            watchedHatches.splice(w, 1);
        }
    }
}

function updateApexSpawners() {
    if (!Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;
    if (!bound) bindApexContent();
    if (!baseFxPatched) patchBaseUnitEffects();
    if ((Vars.net && Vars.net.client())) return;

    var dtSec = Time.delta / 60.0;
    tickPendingAndWatches(dtSec);

    tickAccum += dtSec;
    if (tickAccum < 0.25) return;
    tickAccum = 0;

    if (!podMap) return;
    var snap = colonyMod.getSnapshot();
    if (!snap || snap.teamList.length === 0) return;

    var readyPods = [];
    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var col = snap.teamList[ti];
        for (var ci = 0; ci < col.components.length; ci++) {
            var spList = col.components[ci].spawnerBuilds;
            for (var si = 0; si < spList.length; si++) {
                var b = spList[si].build;
                if (!b || b.dead || !b.block || (typeof b.isValid === "function" && !b.isValid())) continue;

                // Bio-assimilate extended ores (sand, scrap, silicon, carbide, fissile-matter, etc.)
                // into canonical tier fuel so both Java & Apex spawners immediately incubate them!
                if (b.items && b.items.any() && colonyMod.refs.tierItems) {
                    for (var et = 0; et < 4; et++) {
                        var tArr = colonyMod.refs.tierItems[et];
                        var canonIt = colonyMod.getCanonicalTierItem(et);
                        if (!tArr || !canonIt) continue;
                        for (var ei = 0; ei < tArr.length; ei++) {
                            var extIt = tArr[ei];
                            if (extIt === canonIt || extIt === colonyMod.refs.copperItem || extIt === colonyMod.refs.leadItem ||
                                extIt === colonyMod.refs.coalItem || extIt === colonyMod.refs.titaniumItem || extIt === colonyMod.refs.thoriumItem) {
                                continue;
                            }
                            var cntExt = b.items.get(extIt);
                            if (cntExt > 0) {
                                b.items.remove(extIt, cntExt);
                                b.items.add(canonIt, cntExt);
                            }
                        }
                    }
                }

                var spec = podMap[String(b.block.name)];
                if (!spec) continue;
                var sTime = b.block.spawnTime || 360;
                if (b.progress < sTime * 0.82) continue;

                // Prevent Java's CausticSpawnerBuild.updateBeat() from bypassing Apex per-unit caps!
                if (!canApexPodHatch(b.team, spec.unit, spec.key, col)) {
                    if (b.progress > sTime * 0.85) {
                        b.progress = sTime * 0.85;
                    }
                    continue;
                }

                if (b.progress >= sTime * 0.90 && hasRequiredInputsJS(b, spec.req)) {
                    readyPods.push({ build: b, spec: spec, col: col });
                }
            }
        }
    }

    for (var i = 0; i < readyPods.length; i++) {
        var entry = readyPods[i];
        if (entry.build.dead) continue;
        if (canApexPodHatch(entry.build.team, entry.spec.unit, entry.spec.key, entry.col)) {
            hatchApexPod(entry.build, entry.spec, entry.col);
        } else {
            var st2 = entry.build.block.spawnTime || 360;
            if (entry.build.progress > st2 * 0.85) entry.build.progress = st2 * 0.85;
        }
    }
}

function resetWorld() {
    tickAccum = 0;
    pendingCordHeals = [];
    watchedHatches = [];
    if (!bound) bindApexContent();
    patchBaseUnitEffects();
}

module.exports = {
    bindApexContent: bindApexContent,
    updateApexSpawners: updateApexSpawners,
    resetWorld: resetWorld
};
