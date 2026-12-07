package classicMod.library.blocks.neoplasiaBlocks;

import arc.Events;
import arc.struct.Seq;
import arc.util.Time;
import mindustry.Vars;
import mindustry.content.Items;
import mindustry.game.EventType;
import mindustry.gen.Building;
import mindustry.type.Item;
import mindustry.world.Tile;

import java.util.ArrayDeque;
import java.util.IdentityHashMap;

/**
 * Bounded breadth-first logistics for connected Neoplasm cord veins.
 * Traverses through busy cord segments so mild traffic does not sever
 * supply lines, and routes items directly toward Hearts (Graphite),
 * Spawners (recipe ingredients), and Oxide Vats (Beryllium).
 */
public final class NeoplasmResourceRouter {
    private static final int maxNodes = 256;
    private static final int maxHops = 32;
    private static final float retryTicks = 6f;

    private static final ArrayDeque<CausticCord.CordBuild> queue = new ArrayDeque<>();
    private static final IdentityHashMap<CausticCord.CordBuild, CausticCord.CordBuild> firstHop = new IdentityHashMap<>();
    private static final IdentityHashMap<CausticCord.CordBuild, Integer> depth = new IdentityHashMap<>();
    private static final IdentityHashMap<CausticCord.CordBuild, Float> retry = new IdentityHashMap<>();
    private static boolean busy;
    private static boolean initialized;

    private NeoplasmResourceRouter() {}

    public static void init() {
        if (initialized) return;
        initialized = true;
        Events.on(EventType.WorldLoadEvent.class, event -> clear());
        Events.on(EventType.ResetEvent.class, event -> clear());
    }

    /**
     * Attempts to route the item carried by {@code source} toward the highest-priority
     * connected Neoplasm consumer.
     *
     * @return true if the item was routed or intentionally held briefly for a busy
     *         consumer artery ahead; false if no consumer needs this item (caller
     *         should fall back to outward frontier flow).
     */
    public static boolean update(CausticCord.CordBuild source) {
        if (source == null || busy || source.tile == null || source.team == null || source.items == null) return false;
        if (Vars.net != null && Vars.net.client()) return false;

        Item item = source.items.first();
        if (item == null) {
            source.current = null;
            retry.remove(source);
            return true;
        }
        source.current = item;

        Float until = retry.get(source);
        if (until != null && until > Time.time) return true;

        busy = true;
        try {
            queue.clear();
            firstHop.clear();
            depth.clear();
            queue.add(source);
            depth.put(source, 0);

            Building bestOpenRecipient = null;
            int bestPriority = -1;
            int bestDistance = Integer.MAX_VALUE;
            CausticCord.CordBuild bestBusyHop = null;
            int bestBusyPriority = -1;
            int bestBusyDistance = Integer.MAX_VALUE;
            boolean foundBusyConsumerRoute = false;
            int visited = 0;

            while (!queue.isEmpty() && visited++ < maxNodes) {
                CausticCord.CordBuild node = queue.removeFirst();
                Integer dObj = depth.get(node);
                if (dObj == null) continue;
                int d = dObj;
                if (d >= maxHops || node.proximity == null) continue;

                Seq<Building> neighbors = node.proximity;
                for (int i = 0; i < neighbors.size; i++) {
                    Building building = neighbors.get(i);
                    if (building == null || building.team != source.team || building == node) continue;
                    NeoplasmBlock.NeoplasmBuilding neo = node.getNeoplasm(building);
                    if (neo == null || neo == node || neo == source) continue;

                    int nextDepth = d + 1;

                    if (neo instanceof CausticCord.CordBuild cord) {
                        // Traverse through all connected friendly cords even if temporarily
                        // holding an item, so one occupied segment never hides consumers behind it.
                        if (!depth.containsKey(cord)) {
                            CausticCord.CordBuild hop = (d == 0) ? cord : firstHop.get(node);
                            depth.put(cord, nextDepth);
                            if (hop != null) firstHop.put(cord, hop);
                            queue.addLast(cord);
                        }
                    } else {
                        if (!source.validBuilding(neo, item)) continue;

                        int priority = consumerPriority(neo, item);
                        if (priority < 0) continue;

                        Building immediateStep = (d == 0) ? neo : firstHop.get(node);
                        if (immediateStep == null) continue;

                        if (source.validBuilding(immediateStep, item)) {
                            if (priority > bestPriority || (priority == bestPriority && nextDepth < bestDistance)) {
                                bestPriority = priority;
                                bestDistance = nextDepth;
                                bestOpenRecipient = immediateStep;
                            }
                        } else {
                            foundBusyConsumerRoute = true;
                            if (immediateStep instanceof CausticCord.CordBuild busyCord) {
                                Item otherItem = busyCord.items != null ? busyCord.items.first() : null;
                                if (otherItem != null && otherItem != item
                                        && (priority > bestBusyPriority
                                        || (priority == bestBusyPriority && nextDepth < bestBusyDistance))) {
                                    bestBusyPriority = priority;
                                    bestBusyDistance = nextDepth;
                                    bestBusyHop = busyCord;
                                }
                            }
                        }
                    }
                }
            }

            if (bestOpenRecipient != null && source.validBuilding(bestOpenRecipient, item)) {
                source.current = null;
                source.items.remove(item, 1);
                bestOpenRecipient.handleItem(source, item);
                source.current = source.items.any() ? source.items.first() : null;
                retry.remove(source);
                return true;
            }

            // Bidirectional vascular swap: on a 1-tile-wide cord artery, allow two
            // different items heading in opposite directions to pass each other smoothly.
            if (bestBusyHop != null && bestBusyHop.items != null) {
                Item otherItem = bestBusyHop.items.first();
                if (otherItem != null && otherItem != item) {
                    source.items.remove(item, 1);
                    bestBusyHop.items.remove(otherItem, 1);
                    bestBusyHop.handleItem(source, item);
                    source.handleItem(bestBusyHop, otherItem);
                    retry.remove(source);
                    retry.remove(bestBusyHop);
                    return true;
                }
            }

            if (foundBusyConsumerRoute) {
                retry.put(source, Time.time + retryTicks);
                return true;
            }

            retry.remove(source);
            return false;
        } finally {
            busy = false;
        }
    }

    private static int consumerPriority(NeoplasmBlock.NeoplasmBuilding neo, Item item) {
        if (neo instanceof CausticHeart.HeartBuilding) {
            return item == Items.graphite ? 4 : -1;
        }
        if (neo.block instanceof CausticSpawner) {
            return 3;
        }
        if (neo.block instanceof CausticCrafter) {
            return 2;
        }
        return 1;
    }

    /** Use the registered ore flowfield rather than a straight-line nearest scan. */
    public static Tile nextReachableOre(CausticCord.CordBuild cord) {
        return cord == null ? null : cord.pathfind(classicMod.library.ai.PathfinderExtended.fieldOres);
    }

    public static void clear() {
        queue.clear();
        firstHop.clear();
        depth.clear();
        retry.clear();
        busy = false;
    }
}
