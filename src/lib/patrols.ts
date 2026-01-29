
      
export interface PatrolQuestion {
    id: string;
    text: string;
    idealAnswer: string;
    keywords?: string;
    difficulty: 'Meadows' | 'Badlands' | 'Mountains';
}

export interface PatrolSettings {
    isPatrolsEnabled?: boolean;
    dailyPatrolLimit?: number;
    rewards: {
        meadows: { xp: number; gold: number; };
        badlands: { xp: number; gold: number; };
        mountains: { xp: number; gold: number; };
    };
    music: {
        meadows?: string;
        badlands?: string;
        mountains?: string;
    };
    aiGradingSensitivity?: 'Lenient' | 'Standard' | 'Strict' | 'Expert';
    loot: {
        dropChance: number; // 0-100
        goldBonusMin: number; // percentage
        goldBonusMax: number; // percentage
        xpBonusMin: number; // percentage
        xpBonusMax: number; // percentage
    };
}

    