/**
 * Shared shader uniforms for the season and the weather's mark on the ground,
 * written once by components/Weather.tsx and read by every material that
 * cares (ground, near grass, tall grass, tree leaves, fallen leaves).
 */
export const seasonUniforms = {
  /** 0 green summer .. 1 bare winter (lib/weatherState.ts dormancyFor). */
  uDormant: { value: 0 },
  /** 0 dry .. 1 dirt roads and bare ground are mud after rain. */
  uRoadMud: { value: 0 },
};
