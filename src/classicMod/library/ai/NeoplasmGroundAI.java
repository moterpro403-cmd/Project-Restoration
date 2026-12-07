package classicMod.library.ai;

import mindustry.ai.types.GroundAI;

/**
 * GroundAI remains the real superclass, preserving its native stuck handling,
 * targeting, and movement. Its pathfind step routes through the strategic
 * chokepoint/death-heatmap field before falling back to local danger dodging.
 */
public class NeoplasmGroundAI extends GroundAI {
    protected final NeoplasmAIController deathMemory = new NeoplasmAIController();

    public boolean isIgnoringDeathAvoidance() {
        return deathMemory.ignore;
    }

    public void setIgnoreDeathAvoidance(boolean ignore) {
        deathMemory.ignore = ignore;
    }

    @Override
    public void updateUnit() {
        deathMemory.unit(unit);
        deathMemory.updateNeoplasmTracking();
        super.updateUnit();
    }

    @Override
    public void pathfind(int pathTarget, boolean stopAtTargetTile, boolean avoidance) {
        deathMemory.unit(unit);
        if (!deathMemory.applyStrategicPathfind(pathTarget, avoidance)) {
            super.pathfind(pathTarget, stopAtTargetTile, avoidance);
        }
    }
}
