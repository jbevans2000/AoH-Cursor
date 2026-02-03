
export interface PatrolQuestion {
    id: string;
    text: string;
    idealAnswer: string;
    keywords?: string;
    difficulty: 'Meadows' | 'Badlands' | 'Mountains';
    sectionId: string;
}

export interface PatrolSection {
    id: string;
    name: string;
    difficulty: 'Meadows' | 'Badlands' | 'Mountains';
    questionCount: number;
    isActive: boolean;
    createdAt: any; // Firestore ServerTimestamp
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
    scoreBonuses?: {
        isEnabled: boolean;
        bonus60to70: number;
        bonus70to80: number;
        bonus80to90: number;
        bonus90to99: number;
        bonus100: number;
    };
}
