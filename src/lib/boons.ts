
export type BoonEffect = {
  type: 'REAL_WORLD_PERK' | 'CONSUMABLE'; // New type for consumables
  // For Consumables
  hpPercent?: number; // e.g., 50 for 50%
  mpPercent?: number;
  xp?: number;
  removesShadowMark?: boolean;
  resetsDuelCount?: boolean;
  resetsDailyTraining?: boolean;
  resetsWheelSpins?: boolean;
  goldBonusMinPercent?: number;
  goldBonusMaxPercent?: number;
  patrolDamageBonus?: number;
  patrolDefenseBonus?: number;
  // For Real World Perks
  value?: string; 
};

export type Boon = {
  id: string;
  name: string;
  description: string;
  cost: number;
  imageUrl: string;
  isConsumable: boolean; // Main flag
  effect: BoonEffect;
  createdAt: any; // Firestore ServerTimestamp
  isVisibleToStudents: boolean;
  requiresApproval?: boolean;
  studentMessage?: string;
  levelRequirement?: number;
  allowStudentInstructions?: boolean;
  order?: number; // New field for manual sorting
  isVisibleToAll?: boolean; // New: Defaults to true
  hiddenFromGuilds?: string[]; // New: List of guild IDs to hide from
};

export interface PendingBoonRequest {
    id: string;
    studentUid: string;
    studentName: string;
    characterName: string;
    boonId: string;
    boonName: string;
    cost: number;
    requestedAt: any; // Firestore ServerTimestamp
}

export interface BoonTransaction {
    id: string;
    studentUid: string;
    characterName: string;
    boonName: string;
    transactionType: 'purchase' | 'use';
    cost?: number; // Only for purchases
    timestamp: any; // Firestore ServerTimestamp
    studentInstructions?: string; // New: Instructions from the student on use.
}
