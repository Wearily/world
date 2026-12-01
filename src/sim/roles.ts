// Jobs a tribe member can hold. Pure data: the sim decides who does what,
// the renderer only uses this to pick an outfit and a held tool.

export const ROLES = ['villager', 'gatherer', 'hunter', 'farmer', 'crafter', 'elder', 'leader'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_INFO: Record<Role, { label: string; does: string; unlockEra: Era }> = {
  villager: { label: 'Villager', does: 'Hauls, builds, fills in wherever needed', unlockEra: 0 },
  gatherer: { label: 'Gatherer', does: 'Collects berries, roots, wood; stocks food stores', unlockEra: 0 },
  hunter: { label: 'Hunter', does: 'Hunts animals for meat and hide; defends the camp', unlockEra: 0 },
  farmer: { label: 'Farmer', does: 'Tills, plants and harvests fields', unlockEra: 2 },
  crafter: { label: 'Crafter', does: 'Turns raw materials into tools, goods and buildings', unlockEra: 0 },
  elder: { label: 'Elder', does: 'Keeps knowledge and traditions; boosts discoveries', unlockEra: 0 },
  leader: { label: 'Leader', does: 'Sets the tribe’s goals; settles disputes', unlockEra: 1 },
};

/**
 * Eras label what a group knows and has built (see docs/SETTLEMENTS.md), not a tech gate:
 * 0 Band (mobile, stone age) · 1 Camp (seasonal base camps) · 2 Hamlet (first year-round
 * homes) · 3 Village (farming and herding) · 4 Town (specialists, stone and tile).
 */
export type Era = 0 | 1 | 2 | 3 | 4;
export const ERA_NAMES: Record<Era, string> = { 0: 'Band', 1: 'Camp', 2: 'Hamlet', 3: 'Village', 4: 'Town' };
