// Neoplasm: Living Infection + Apex - Active AI Faction Counter-Offensive (v1.13.2)
// Makes Malis, Crux, and other non-player AI factions actively hunt and counter-attack
// Neoplasm hives instead of passively defending or ignoring non-CoreBlock Hearts.
// Strictly ES5/Rhino/Android 14+ safe (no extend, no RegExp, cons()-wrapped iteration).

var config = require("na-config");
var colonyMod = require("na-colony");
var evoMod = require("na-evolution");

var orderAccum = 0;
var counterBuildAccum = 0;
var flagsApplied = false;
var assignedByUnitId = {};     // uid -> { teamId, targetId, targetX, targetY, expire, role }
var activeStrikeArrows = [];   // [{ x1, y1, x2, y2, isAir }] for Tactical Heatmap overlay

var NON_COMBAT_UNIT_NAMES = {
    "evoke": true,
    "incite": true,
    "emanate": true,
    "alpha": true,
    "beta": true,
    "gamma": true,
    "mono": true,
    "poly": true,
    "mega": true,
    "oct": true,
};

// ==============================================================================
// 1. REGISTER NATIVE BLOCKFLAGS ON NEOPLASM ORGANS SO VANILLA AI RECOGNIZES THEM
// ==============================================================================
function addBlockFlagSafe(blk, flagName) {
    if (!blk || !flagName || typeof BlockFlag === "undefined") return;
    try {
        var fl = BlockFlag[flagName];
        if (!fl) return;
        if (blk.flags && typeof blk.flags.contains === "function") {
            if (blk.flags.contains(fl)) return;
            // EnumSet in Arc is immutable-backed or copyable; rebuild cleanly via EnumSet.of
            var existing = [];
            var allVals = BlockFlag.all;
            if (allVals) {
                for (var i = 0; i < allVals.length; i++) {
                    if (blk.flags.contains(allVals[i])) existing.push(allVals[i]);
                }
            }
            existing.push(fl);
            if (typeof EnumSet !== "undefined" && typeof EnumSet.of === "function") {
                var arr = java.lang.reflect.Array.newInstance(fl.getClass(), existing.length);
                for (var j = 0; j < existing.length; j++) arr[j] = existing[j];
                blk.flags = EnumSet.of(arr);
            }
        }
    } catch (e) {}
}

function applyNeoplasmTargetFlags() {
    if (flagsApplied) return;
    flagsApplied = true;
    colonyMod.ensureRefs();
    var refs = colonyMod.refs;

    // Never add BlockFlag.core (keeps vanilla attackMode win conditions intact!),
    // but tag Hearts, Husks, Drop Sacs, Catapults, Burrow Maws & Spawners as high-value targets!
    addBlockFlagSafe(refs.heartBlock, "reactor");
    addBlockFlagSafe(refs.heartBlock, "factory");
    addBlockFlagSafe(refs.dropHuskBlock, "factory");
    addBlockFlagSafe(refs.dropLauncherBlock, "factory");
    addBlockFlagSafe(refs.payloadCatapultBlock, "factory");
    addBlockFlagSafe(refs.payloadDriverBlock, "factory");
    addBlockFlagSafe(refs.burrowMawBlock, "reactor");
    addBlockFlagSafe(refs.siphonMawBlock, "turret");
    addBlockFlagSafe(refs.mitePod, "factory");
    addBlockFlagSafe(refs.viperPod, "factory");
    addBlockFlagSafe(refs.matriarchPod, "factory");
    addBlockFlagSafe(refs.leviathanPod, "reactor");
    addBlockFlagSafe(refs.riftPod, "reactor");
    addBlockFlagSafe(refs.infectorPod, "factory");
    addBlockFlagSafe(refs.weaverPod, "factory");
    addBlockFlagSafe(refs.lurkerPod, "factory");
    addBlockFlagSafe(refs.oxideBlock, "factory");
    addBlockFlagSafe(refs.hyperOxideBlock, "factory");
}

// ==============================================================================
// 2. TEAM & COMBAT UNIT CLASSIFICATION
// ==============================================================================
function isHumanPlayerTeam(team) {
    if (!team) return true;
    try {
        if (Vars.player && Vars.player.team && Vars.player.team() === team) return true;
    } catch (e1) {}
    try {
        if (Vars.state && Vars.state.rules && Vars.state.rules.defaultTeam === team) return true;
    } catch (e2) {}
    return false;
}

function isCombatUnitEligible(u) {
    if (!u || u.dead || !u.type || !u.team) return false;
    try {
        if (u.isPlayer && u.isPlayer()) return false;
    } catch (eP) {}
    var nm = String(u.type.name || "");
    if (colonyMod.isNeoplasmBioUnitName(nm)) return false;
    if (NON_COMBAT_UNIT_NAMES[nm]) return false;
    // Skip zero-weapon support/cargo/missile entities
    try {
        if (u.type.weapons && u.type.weapons.size === 0) return false;
        if (typeof u.type.missile === "boolean" && u.type.missile) return false;
        if (typeof u.type.internal === "boolean" && u.type.internal) return false;
        var clsNm = String(u.type.getClass().getSimpleName());
        if (clsNm === "MissileUnitType") return false;
    } catch (eW) {}
    return true;
}

function getTeamCoresList(team) {
    var out = [];
    if (!team) return out;
    try {
        var cores = team.cores();
        if (cores) {
            for (var i = 0; i < cores.size; i++) {
                var c = cores.get(i);
                if (c && !c.dead) out.push(c);
            }
        }
    } catch (e) {}
    return out;
}

function minDistToList(x, y, list) {
    var best = 999999;
    for (var i = 0; i < list.length; i++) {
        var b = list[i];
        if (!b || b.dead) continue;
        var dx = b.x - x;
        var dy = b.y - y;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < best) best = d;
    }
    return best;
}

// ==============================================================================
// 3. BUILD PRIORITIZED NEOPLASM TARGET LIST FOR AN AI FACTION
// ==============================================================================
function collectNeoplasmTargetsForTeam(aiTeam, aiCores, snap) {
    var targets = [];
    var seen = {};

    function pushTarget(b, kind, basePriority) {
        if (!b || b.dead || b.team === aiTeam) return;
        var id = String(b.id);
        if (seen[id]) return;
        seen[id] = true;
        var dCore = aiCores.length > 0 ? minDistToList(b.x, b.y, aiCores) : 99999;
        var emergency = (dCore <= 68 * Vars.tilesize);
        targets.push({
            build: b,
            id: id,
            x: b.x,
            y: b.y,
            kind: kind,
            basePriority: basePriority + (emergency ? 160 : 0),
            dCore: dCore,
            emergency: emergency
        });
    }

    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var col = snap.teamList[ti];
        if (!col || col.team === aiTeam) continue;
        for (var ci = 0; ci < col.components.length; ci++) {
            var comp = col.components[ci];
            if (!comp) continue;

            var hearts = comp.hearts || [];
            for (var h = 0; h < hearts.length; h++) pushTarget(hearts[h], "heart", 140);

            var husks = comp.dropHusks || [];
            for (var hk = 0; hk < husks.length; hk++) pushTarget(husks[hk], "husk", 135);

            var launchers = comp.dropLaunchers || [];
            for (var dl = 0; dl < launchers.length; dl++) pushTarget(launchers[dl].build, "launcher", 120);

            var cats = comp.payloadCatapults || [];
            for (var pc = 0; pc < cats.length; pc++) pushTarget(cats[pc].build, "catapult", 110);

            var spawners = comp.spawnerBuilds || [];
            for (var sp = 0; sp < spawners.length; sp++) pushTarget(spawners[sp].build, "spawner", 105);
        }
    }

    var infTurs = snap.infestedTurrets || [];
    for (var it = 0; it < infTurs.length; it++) {
        var bTur = infTurs[it].build || infTurs[it];
        pushTarget(bTur, "infested", 115);
    }

    // Also track live T4/T5 Neoplasm bosses menacing AI bases as high-priority emergency intercept targets!
    var bosses = snap.liveT5Bosses || [];
    for (var bi = 0; bi < bosses.length; bi++) {
        var bossU = bosses[bi];
        if (!bossU || bossU.dead || bossU.team === aiTeam) continue;
        var bCore = aiCores.length > 0 ? minDistToList(bossU.x, bossU.y, aiCores) : 99999;
        if (bCore <= 95 * Vars.tilesize) {
            targets.push({
                build: bossU,
                id: "u" + String(bossU.id),
                x: bossU.x,
                y: bossU.y,
                kind: "boss",
                basePriority: 320,
                dCore: bCore,
                emergency: true
            });
        }
    }

    return targets;
}

function pickBestTargetForSquad(sx, sy, isAir, targets) {
    var best = null;
    var bestScore = -999999;

    for (var i = 0; i < targets.length; i++) {
        var t = targets[i];
        if (!t.build || t.build.dead) continue;
        var dx = t.x - sx;
        var dy = t.y - sy;
        var dist = Math.sqrt(dx * dx + dy * dy);
        var distTiles = dist / Vars.tilesize;

        var score = t.basePriority - distTiles * (isAir ? 0.55 : 0.95);
        if (t.kind === "boss") {
            score += 90;
        } else if (isAir) {
            // Air wings prefer decapitation strikes on Hearts, Drop Sacs & Catapults!
            if (t.kind === "heart") score += 45;
            else if (t.kind === "launcher" || t.kind === "catapult") score += 30;
        } else {
            // Ground battle-groups clear nearby beachheads, spawners & infested turrets first, then push the Heart!
            if (t.kind === "husk" || t.kind === "spawner" || t.kind === "infested") score += 32;
            if (distTiles <= 55) score += 40;
        }

        if (score > bestScore) {
            bestScore = score;
            best = t;
        }
    }
    return best;
}

// ==============================================================================
// 4. ISSUE NATIVE COMMANDAI ATTACK ORDER TO AN AI COMBAT UNIT
// ==============================================================================
function issueAttackOrderSafe(u, targetBuild, allowConvertWaveAI) {
    if (!u || u.dead || !targetBuild || targetBuild.dead) return false;
    try {
        var isCmd = !!(typeof u.isCommandable === "function" && u.isCommandable());
        if (!isCmd && allowConvertWaveAI && typeof CommandAI !== "undefined") {
            // Convert eligible non-command wave AI units (GroundAI / FlyingAI) into CommandAI
            // so Malis wave armies near a Neoplasm hive actively pivot and attack it!
            try {
                u.controller(new CommandAI());
                isCmd = !!(typeof u.isCommandable === "function" && u.isCommandable());
            } catch (eConv) {}
        }
        if (!isCmd || typeof u.command !== "function") return false;

        var cmd = u.command();
        if (!cmd) return false;

        // Do not overwrite an AI unit that is already actively shooting a closer valid hostile target!
        if (typeof u.isShooting === "function" && u.isShooting() && cmd.attackTarget && !cmd.attackTarget.dead) {
            var rng = (u.type && u.type.range) ? u.type.range : 160;
            var curD2 = ((cmd.attackTarget.x - u.x) * (cmd.attackTarget.x - u.x)) + ((cmd.attackTarget.y - u.y) * (cmd.attackTarget.y - u.y));
            if (curD2 <= (rng * 1.1) * (rng * 1.1)) return true;
        }

        // Use native CommandAI.commandTarget(Teamc) so Mindustry pathfinding, weapon range & kiting work naturally!
        if (typeof cmd.commandTarget === "function") {
            cmd.commandTarget(targetBuild);
        } else {
            cmd.attackTarget = targetBuild;
            cmd.targetPos = new Vec2(targetBuild.x, targetBuild.y);
        }
        // Ensure targetPos is populated in case commandTarget overload varies across builds
        if (!cmd.targetPos) {
            cmd.targetPos = new Vec2(targetBuild.x, targetBuild.y);
        }
        return true;
    } catch (eOrd) {
        return false;
    }
}

// ==============================================================================
// 5. COORDINATED AI FACTION COUNTER-OFFENSIVE PLANNER
// ==============================================================================
var aiScanSnapCtx = null;
var aiScanTeamsCtx = null;
var aiScanSeenCtx = null;
var cachedAiUnitScanCons = null;

function getAiUnitScanCons() {
    if (!cachedAiUnitScanCons) {
        cachedAiUnitScanCons = cons(function(u) {
            if (!isCombatUnitEligible(u)) return;
            var team = u.team;
            if (isHumanPlayerTeam(team)) return;
            if (typeof Team !== "undefined" && team === Team.derelict) return;
            var tid = String(team.id);
            if (aiScanSnapCtx && aiScanSnapCtx.teams[tid]) return; // Skip Neoplasm teams

            aiScanSeenCtx[String(u.id)] = true;
            if (!aiScanTeamsCtx[tid]) {
                aiScanTeamsCtx[tid] = { team: team, units: [] };
            }
            aiScanTeamsCtx[tid].units.push(u);
        });
    }
    return cachedAiUnitScanCons;
}

function runFactionCounterOffensives(snap) {
    if (!Groups || !Groups.unit) return;
    if (!snap || !snap.teamList || snap.teamList.length === 0) return;

    var now = Time.time;
    var unitsByAiTeam = {};
    var seenUnits = {};

    // Collect combat units for all non-player, non-Neoplasm AI teams (reused proxy!)
    aiScanSnapCtx = snap;
    aiScanTeamsCtx = unitsByAiTeam;
    aiScanSeenCtx = seenUnits;
    try {
        Groups.unit.each(getAiUnitScanCons());
    } catch (eScan) {
        aiScanSnapCtx = null;
        aiScanTeamsCtx = null;
        aiScanSeenCtx = null;
        return;
    }
    aiScanSnapCtx = null;
    aiScanTeamsCtx = null;
    aiScanSeenCtx = null;

    // Prune dead units from assignment cache
    for (var k in assignedByUnitId) {
        if (!Object.prototype.hasOwnProperty.call(assignedByUnitId, k)) continue;
        if (!seenUnits[k] || assignedByUnitId[k].expire <= now) {
            delete assignedByUnitId[k];
        }
    }

    var newArrows = [];

    // Locate human player core(s) so we know whether a unit is closer to Neoplasm or the Player
    var playerCores = [];
    try {
        if (Vars.player && Vars.player.team && Vars.player.team()) {
            playerCores = getTeamCoresList(Vars.player.team());
        } else if (Vars.state && Vars.state.rules && Vars.state.rules.defaultTeam) {
            playerCores = getTeamCoresList(Vars.state.rules.defaultTeam);
        }
    } catch (ePC) {}

    for (var tid in unitsByAiTeam) {
        if (!Object.prototype.hasOwnProperty.call(unitsByAiTeam, tid)) continue;
        var entry = unitsByAiTeam[tid];
        var aiTeam = entry.team;
        var allUnits = entry.units;
        if (allUnits.length === 0) continue;

        var aiCores = getTeamCoresList(aiTeam);
        var targets = collectNeoplasmTargetsForTeam(aiTeam, aiCores, snap);
        if (targets.length === 0) continue;

        // Partition units into frontline (near Neoplasm <= 155 tiles) vs reserve
        var groundPool = [];
        var airPool = [];
        var hasEmergency = false;
        for (var ti = 0; ti < targets.length; ti++) {
            if (targets[ti].emergency) { hasEmergency = true; break; }
        }

        for (var ui = 0; ui < allUnits.length; ui++) {
            var u = allUnits[ui];
            var dNeo = minDistToList(u.x, u.y, targets);
            var dPlayer = playerCores.length > 0 ? minDistToList(u.x, u.y, playerCores) : 999999;
            var nearNeo = (dNeo <= 160 * Vars.tilesize) || (dNeo < dPlayer * 0.92);
            var alreadyAssigned = !!assignedByUnitId[String(u.id)];
            var hpWeight = (u.maxHealth || 300);

            var item = {
                unit: u,
                id: String(u.id),
                dNeo: dNeo,
                nearNeo: nearNeo,
                alreadyAssigned: alreadyAssigned,
                heavy: hpWeight >= 2200
            };
            if (u.type.flying) airPool.push(item);
            else groundPool.push(item);
        }

        // Sort closest-to-Neoplasm & already-assigned first so frontline Malis bases commit first!
        function sortPool(a, b) {
            if (a.alreadyAssigned !== b.alreadyAssigned) return a.alreadyAssigned ? -1 : 1;
            if (a.nearNeo !== b.nearNeo) return a.nearNeo ? -1 : 1;
            return a.dNeo - b.dNeo;
        }
        groundPool.sort(sortPool);
        airPool.sort(sortPool);

        // Allocate counter-offensive task force while leaving a share of Malis free to fight the Player!
        function dispatchDomainSquads(pool, isAir) {
            if (pool.length === 0) return;

            var nearCount = 0;
            for (var p = 0; p < pool.length; p++) {
                if (pool[p].nearNeo) nearCount++;
            }

            // Up to 70% of frontline units near Neoplasm, or 40% globally (leaving rest for 3-way player war)
            var cap = Math.max(
                Math.round(nearCount * 0.72),
                Math.round(pool.length * (hasEmergency ? 0.55 : 0.40))
            );
            if (nearCount >= 2 && cap < 2) cap = Math.min(pool.length, 2);
            cap = Math.min(pool.length, Math.min(cap, isAir ? 14 : 22));
            if (cap <= 0) return;

            var selected = pool.slice(0, cap);

            // Cluster selected units into regional battle-groups (48-tile grouping radius)
            var used = new Array(selected.length);
            for (var z = 0; z < selected.length; z++) used[z] = false;

            for (var i = 0; i < selected.length; i++) {
                if (used[i]) continue;
                var leader = selected[i];
                var squad = [leader];
                used[i] = true;
                var sumX = leader.unit.x;
                var sumY = leader.unit.y;
                var hasHeavy = leader.heavy;

                var grpR2 = (56 * Vars.tilesize) * (56 * Vars.tilesize);
                for (var j = i + 1; j < selected.length && squad.length < 10; j++) {
                    if (used[j]) continue;
                    var dx = selected[j].unit.x - leader.unit.x;
                    var dy = selected[j].unit.y - leader.unit.y;
                    if (dx * dx + dy * dy <= grpR2) {
                        used[j] = true;
                        squad.push(selected[j]);
                        sumX += selected[j].unit.x;
                        sumY += selected[j].unit.y;
                        if (selected[j].heavy) hasHeavy = true;
                    }
                }

                var cx = sumX / squad.length;
                var cy = sumY / squad.length;
                var target = pickBestTargetForSquad(cx, cy, isAir, targets);
                if (!target || !target.build || target.build.dead) continue;

                // Minimum squad size to avoid 1-by-1 feeding (relaxed for emergencies, heavy T4-T5, or already-engaged squads)
                var minSize = (target.emergency || hasHeavy) ? 1 : (isAir ? 2 : 3);
                if (squad.length < minSize && !leader.alreadyAssigned) continue;

                var ordered = 0;
                for (var s = 0; s < squad.length; s++) {
                    var ent = squad[s];
                    // Allow converting nearby wave AI units so northern waves actually engage Neoplasm!
                    var allowConv = ent.nearNeo || target.emergency;
                    if (issueAttackOrderSafe(ent.unit, target.build, allowConv)) {
                        assignedByUnitId[ent.id] = {
                            teamId: tid,
                            targetId: target.id,
                            targetX: target.x,
                            targetY: target.y,
                            expire: now + 900,
                            isAir: isAir
                        };
                        ordered++;
                    }
                }

                if (ordered > 0 && newArrows.length < 14) {
                    newArrows.push({
                        x1: cx,
                        y1: cy,
                        x2: target.x,
                        y2: target.y,
                        isAir: isAir
                    });
                }
            }
        }

        dispatchDomainSquads(groundPool, false);
        dispatchDomainSquads(airPool, true);
    }

    activeStrikeArrows = newArrows;
}

// ==============================================================================
// 5b. SMART QUARANTINE AI COUNTER-BUILDING (Skyguard Flak / Antigen Lab / Nanite Hive)
// ==============================================================================
function canPlace3x3ForTeam(cx, cy, team) {
    if (!Vars.world) return false;
    var w = Vars.world.width();
    var h = Vars.world.height();
    if (cx < 4 || cy < 4 || cx >= w - 4 || cy >= h - 4) return false;
    for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
            var t = Vars.world.tile(cx + dx, cy + dy);
            if (!t || t.solid() || t.build != null) return false;
            var fl = t.floor();
            if (!fl || (fl.isDeep && fl.isDeep()) || (fl.damageTaken && fl.damageTaken > 0)) return false;
        }
    }
    return true;
}

function findCounterBuildSpot(core, threatX, threatY, team) {
    var ang = Math.atan2(threatY - core.y, threatX - core.x);
    var dists = [10, 14, 18, 8];
    var offsets = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4];
    var ts = Vars.tilesize;
    for (var di = 0; di < dists.length; di++) {
        var r = dists[di];
        for (var oi = 0; oi < offsets.length; oi++) {
            var a = ang + offsets[oi];
            var tx = Math.round(core.tileX() + Math.cos(a) * r);
            var ty = Math.round(core.tileY() + Math.sin(a) * r);
            if (canPlace3x3ForTeam(tx, ty, team)) {
                return Vars.world.tile(tx, ty);
            }
        }
    }
    return null;
}

function trySpendCoreCost(core, blk) {
    if (!core || !core.items || !blk || !blk.requirements || !blk.requirements.length) return false;
    // Check affordability first
    for (var i = 0; i < blk.requirements.length; i++) {
        var st = blk.requirements[i];
        if (!st || !st.item) continue;
        if (core.items.get(st.item) < st.amount) return false;
    }
    // Deduct real resource cost so AI counter-building is fair and balanced!
    for (var j = 0; j < blk.requirements.length; j++) {
        var st2 = blk.requirements[j];
        if (!st2 || !st2.item) continue;
        core.items.remove(st2.item, st2.amount);
    }
    return true;
}

function updateSmartQuarantineCounterBuild(snap) {
    if (!config.containmentEnabled() || !snap || !snap.teamList || snap.teamList.length === 0) return;
    var refs = colonyMod.refs;
    if (!refs.skyguardBlock && !refs.antigenLabBlock && !refs.naniteHiveBlock) return;

    // Collect non-player, non-Neoplasm AI defender teams that own a live Core
    var aiTeams = [];
    try {
        var active = Vars.state.teams.active;
        if (active && active.size > 0) {
            for (var i = 0; i < active.size; i++) {
                var td = active.get(i);
                if (!td || !td.team || isHumanPlayerTeam(td.team)) continue;
                if (snap.teams && snap.teams[String(td.team.id)]) continue;
                var cores = getTeamCoresList(td.team);
                if (cores.length > 0) aiTeams.push({ team: td.team, core: cores[0] });
            }
        }
    } catch (eT) { return; }
    if (aiTeams.length === 0) return;

    for (var ai = 0; ai < aiTeams.length; ai++) {
        var entry = aiTeams[ai];
        var team = entry.team;
        var core = entry.core;
        if (!core || core.dead) continue;

        // Evaluate dominant enemy Neoplasm threats against this AI team
        var maxStage = 0;
        var maxEvoTier = 0;
        var airPressure = 0;
        var swarmPressure = 0;
        var threatX = core.x + 80;
        var threatY = core.y;
        var nearestDist2 = 999999999;

        for (var ci = 0; ci < snap.teamList.length; ci++) {
            var col = snap.teamList[ci];
            if (!col || !col.team || col.team === team || col.hearts <= 0) continue;
            if (col.stage > maxStage) maxStage = col.stage;
            var evoSt = evoMod.getEvolutionState(col.team);
            if (evoSt && evoSt.tiers) {
                for (var ax in evoSt.tiers) {
                    if (!Object.prototype.hasOwnProperty.call(evoSt.tiers, ax)) continue;
                    var tv = evoSt.tiers[ax] | 0;
                    if (tv > maxEvoTier) maxEvoTier = tv;
                }
            }
            var main = col.components && col.components[0];
            if (main) {
                var dl = (main.dropLaunchers ? main.dropLaunchers.length : 0);
                airPressure += dl * 2 + (col.matriarchPods || 0) + (col.waspPods || 0) + (col.infectorPods || 0);
                swarmPressure += (col.mitePods || 0) + (col.lurkerPods || 0) + (col.hearts || 0);
                var hx = main.centerX * Vars.tilesize;
                var hy = main.centerY * Vars.tilesize;
                var dx = hx - core.x;
                var dy = hy - core.y;
                var d2 = dx * dx + dy * dy;
                if (d2 < nearestDist2) {
                    nearestDist2 = d2;
                    threatX = hx;
                    threatY = hy;
                }
            }
        }
        if (maxStage <= 0) continue;

        var skyCnt = 0, antCnt = 0, nanCnt = 0;
        var sgList = snap.skyguards || [];
        for (var s = 0; s < sgList.length; s++) if (sgList[s] && !sgList[s].dead && sgList[s].team === team) skyCnt++;
        var anList = snap.antigenLabs || [];
        for (var a = 0; a < anList.length; a++) if (anList[a] && !anList[a].dead && anList[a].team === team) antCnt++;
        var naList = snap.naniteHives || [];
        for (var n = 0; n < naList.length; n++) if (naList[n] && !naList[n].dead && naList[n].team === team) nanCnt++;

        var wantBlock = null;
        if (refs.antigenLabBlock && maxEvoTier >= 2 && antCnt < 1) {
            wantBlock = refs.antigenLabBlock;
        } else if (refs.skyguardBlock && airPressure >= 2 && skyCnt < 2) {
            wantBlock = refs.skyguardBlock;
        } else if (refs.naniteHiveBlock && config.nanitesEnabled() && (maxStage >= 2 || swarmPressure >= 3) && nanCnt < 1) {
            wantBlock = refs.naniteHiveBlock;
        }
        if (!wantBlock) continue;

        var spot = findCounterBuildSpot(core, threatX, threatY, team);
        if (!spot) continue;
        if (!trySpendCoreCost(core, wantBlock)) continue;

        if (colonyMod.setTileNet(spot, wantBlock, team, 0)) {
            if (wantBlock === refs.skyguardBlock && spot.build && spot.build.items && refs.graphiteItem && core.items && core.items.get(refs.graphiteItem) >= 15) {
                try {
                    core.items.remove(refs.graphiteItem, 15);
                    if (typeof spot.build.handleStack === "function") spot.build.handleStack(refs.graphiteItem, 15, null);
                    else spot.build.items.add(refs.graphiteItem, 15);
                } catch (eAm) {}
            }
        }
    }
}

// ==============================================================================
// 6. LIFECYCLE & OPTIONAL HEATMAP OVERLAY
// ==============================================================================
function initAiCounter() {
    applyNeoplasmTargetFlags();
}

function updateAiCounter() {
    if (!Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;
    if (Vars.net && Vars.net.client()) return;
    if (!config.aiCounterEnabled()) return;

    if (!flagsApplied) applyNeoplasmTargetFlags();

    var dtSec = Time.delta / 60.0;
    orderAccum += dtSec;
    counterBuildAccum += dtSec;

    if (orderAccum < 4.5 && counterBuildAccum < 26.0) return;

    var snap = colonyMod.getSnapshot();
    if (!snap || snap.teamList.length === 0) {
        activeStrikeArrows = [];
        orderAccum = 0;
        return;
    }

    if (orderAccum >= 4.5) {
        orderAccum = 0;
        runFactionCounterOffensives(snap);
    }
    if (counterBuildAccum >= 26.0) {
        counterBuildAccum = 0;
        updateSmartQuarantineCounterBuild(snap);
    }
}

function drawAiCounterOverlay() {
    if (!Vars.state.isPlaying() || !config.aiCounterEnabled() || !config.heatmapEnabled()) return;
    if (activeStrikeArrows.length === 0) return;

    try {
        var cam = Core.camera;
        if (!cam) return;
        var minX = cam.position.x - cam.width * 0.5 - 32;
        var maxX = cam.position.x + cam.width * 0.5 + 32;
        var minY = cam.position.y - cam.height * 0.5 - 32;
        var maxY = cam.position.y + cam.height * 0.5 + 32;
        Draw.z(Layer.effect + 0.35);
        for (var i = 0; i < activeStrikeArrows.length; i++) {
            var a = activeStrikeArrows[i];
            if (Math.max(a.x1, a.x2) < minX || Math.min(a.x1, a.x2) > maxX ||
                Math.max(a.y1, a.y2) < minY || Math.min(a.y1, a.y2) > maxY) continue;
            Draw.color(a.isAir ? (Pal.accent || Pal.lightFlame) : Pal.remove);
            Draw.alpha(0.55);
            Lines.stroke(1.8);
            if (typeof Lines.dashLine === "function") Lines.dashLine(a.x1, a.y1, a.x2, a.y2, 10);
            else Lines.line(a.x1, a.y1, a.x2, a.y2);
            Lines.circle(a.x2, a.y2, 10);
        }
        Lines.stroke(1);
        Draw.reset();
    } catch (e) {}
}

function resetWorld() {
    orderAccum = 0;
    counterBuildAccum = 0;
    assignedByUnitId = {};
    activeStrikeArrows = [];
}

module.exports = {
    initAiCounter: initAiCounter,
    updateAiCounter: updateAiCounter,
    updateSmartQuarantineCounterBuild: updateSmartQuarantineCounterBuild,
    drawAiCounterOverlay: drawAiCounterOverlay,
    resetWorld: resetWorld
};
