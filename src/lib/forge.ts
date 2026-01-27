

export interface BaseBody {
    id: string;
    name: string;
    imageUrl: string;
    thumbnailUrl: string;
    order?: number; // Add order for sorting
    gender?: 'male' | 'female';
}

export type HairstyleColor = { 
    name?: string;
    imageUrl: string;
    thumbnailUrl?: string;
};

export interface Hairstyle {
    id: string;
    styleName: string;
    baseImageUrl: string;
    thumbnailUrl?: string; // Thumbnail for the main style selector
    maleColorImages?: HairstyleColor[];
    femaleColorImages?: HairstyleColor[];
    transforms: {
        [bodyId: string]: {
            x: number;
            y: number;
            scale: number;
            rotation?: number;
        }
    };
    isPublished: boolean;
    createdAt?: any;
}

export type ArmorSlot = 'Helmet' | 'shoulders' | 'chest' | 'hands' | 'legs' | 'feet' | 'Pet' | 'Hairstyle';
export type ArmorClassRequirement = 'Any' | 'Guardian' | 'Healer' | 'Mage';

export interface ArmorPiece {
    id: string;
    name: string;
    description: string;
    imageUrl: string; // This will be the display/icon image
    thumbnailUrl?: string; // Thumbnail for selection lists
    modularImageUrl: string; // This is the image for the character overlay (e.g., left glove) or fallback for chest
    modularImageUrlMale?: string; 
    modularImageUrlFemale?: string;
    modularImageUrl2?: string; // Optional second image for pairs (e.g., right glove)
    slot: ArmorSlot;
    classRequirement: ArmorClassRequirement;
    levelRequirement: number;
    goldCost: number;
    setName?: string; 
    transforms: { // For 2D primary image
        [bodyId: string]: {
            x: number;
            y: number;
            scale: number;
            rotation?: number;
        }
    };
     transforms2?: { // For 2D secondary image
        [bodyId: string]: {
            x: number;
            y: number;
            scale: number;
            rotation?: number;
        }
    };
    isPublished: boolean;
    createdAt?: any;
    // New fields for hairstyles
    maleColorImages?: HairstyleColor[];
    femaleColorImages?: HairstyleColor[];
}

export type MonsterDifficulty = 'Meadows' | 'Badlands' | 'Mountains';

interface MonsterPower {
    isEnabled: boolean;
    value: number; // Represents 'X' in Xd3
    chance: number; // Percentage
}

export interface Monster {
    id: string;
    name: string;
    description: string;
    imageUrl: string;
    difficulty: MonsterDifficulty;
    baseDamage: number; // Damage dealt by monster on incorrect answer
    maxHp: number; // Total health of the monster
    vulnerability: number; // Percentage of damage taken on correct answer
    createdAt?: any;
    powers?: {
        healSelf?: MonsterPower;
        damageHero?: MonsterPower;
        increaseDamage?: MonsterPower;
        decreaseVulnerability?: MonsterPower;
    };
}
