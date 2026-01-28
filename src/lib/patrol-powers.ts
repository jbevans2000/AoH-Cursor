
export type PatrolPowerType = 'heal' | 'attack_buff' | 'defense_buff' | 'damage' | 'shield';

export interface PatrolPower {
    name: string;
    description: string;
    tier: 1 | 2 | 3 | 4;
    mpCost: number;
    type: PatrolPowerType;
    // Effect values
    healAmount?: number;
    damageAmount?: number;
    buffAmount?: number; // For attack or defense
    shieldAmount?: number; // For temporary shield HP
}

export type ClassPatrolPowers = {
    [key in 'Guardian' | 'Healer' | 'Mage']: {
        [key in PatrolPowerType]: PatrolPower[]
    }
};

export const defaultPatrolPowers: ClassPatrolPowers = {
    Guardian: {
        heal: [
            { name: "Second Wind I", description: "Heals 10 HP.", tier: 1, mpCost: 4, type: 'heal', healAmount: 10 },
            { name: "Second Wind II", description: "Heals 20 HP.", tier: 2, mpCost: 7, type: 'heal', healAmount: 20 },
            { name: "Second Wind III", description: "Heals 35 HP.", tier: 3, mpCost: 12, type: 'heal', healAmount: 35 },
            { name: "Second Wind IV", description: "Heals 50 HP.", tier: 4, mpCost: 18, type: 'heal', healAmount: 50 },
        ],
        attack_buff: [
            { name: "Rallying Cry I", description: "+3 Damage on next attack.", tier: 1, mpCost: 3, type: 'attack_buff', buffAmount: 3 },
            { name: "Rallying Cry II", description: "+6 Damage on next attack.", tier: 2, mpCost: 6, type: 'attack_buff', buffAmount: 6 },
            { name: "Rallying Cry III", description: "+10 Damage on next attack.", tier: 3, mpCost: 10, type: 'attack_buff', buffAmount: 10 },
            { name: "Rallying Cry IV", description: "+15 Damage on next attack.", tier: 4, mpCost: 15, type: 'attack_buff', buffAmount: 15 },
        ],
        defense_buff: [
            { name: "Bulwark I", description: "+1 Defense for this patrol.", tier: 1, mpCost: 5, type: 'defense_buff', buffAmount: 1 },
            { name: "Bulwark II", description: "+2 Defense for this patrol.", tier: 2, mpCost: 8, type: 'defense_buff', buffAmount: 2 },
            { name: "Bulwark III", description: "+3 Defense for this patrol.", tier: 3, mpCost: 12, type: 'defense_buff', buffAmount: 3 },
            { name: "Bulwark IV", description: "+5 Defense for this patrol.", tier: 4, mpCost: 18, type: 'defense_buff', buffAmount: 5 },
        ],
        damage: [
            { name: "Shield Bash I", description: "Deals 10 damage.", tier: 1, mpCost: 5, type: 'damage', damageAmount: 10 },
            { name: "Shield Bash II", description: "Deals 20 damage.", tier: 2, mpCost: 9, type: 'damage', damageAmount: 20 },
            { name: "Shield Bash III", description: "Deals 35 damage.", tier: 3, mpCost: 14, type: 'damage', damageAmount: 35 },
            { name: "Shield Bash IV", description: "Deals 50 damage.", tier: 4, mpCost: 20, type: 'damage', damageAmount: 50 },
        ],
        shield: [
            { name: "Unyielding I", description: "Absorbs 10 damage from next hit.", tier: 1, mpCost: 4, type: 'shield', shieldAmount: 10 },
            { name: "Unyielding II", description: "Absorbs 20 damage from next hit.", tier: 2, mpCost: 7, type: 'shield', shieldAmount: 20 },
            { name: "Unyielding III", description: "Absorbs 35 damage from next hit.", tier: 3, mpCost: 11, type: 'shield', shieldAmount: 35 },
            { name: "Unyielding IV", description: "Absorbs 50 damage from next hit.", tier: 4, mpCost: 16, type: 'shield', shieldAmount: 50 },
        ],
    },
    Healer: {
        heal: [
            { name: "Mend I", description: "Heals 10 HP.", tier: 1, mpCost: 4, type: 'heal', healAmount: 10 },
            { name: "Mend II", description: "Heals 20 HP.", tier: 2, mpCost: 7, type: 'heal', healAmount: 20 },
            { name: "Mend III", description: "Heals 35 HP.", tier: 3, mpCost: 12, type: 'heal', healAmount: 35 },
            { name: "Mend IV", description: "Heals 50 HP.", tier: 4, mpCost: 18, type: 'heal', healAmount: 50 },
        ],
        attack_buff: [
            { name: "Righteous Fury I", description: "+3 Damage on next attack.", tier: 1, mpCost: 3, type: 'attack_buff', buffAmount: 3 },
            { name: "Righteous Fury II", description: "+6 Damage on next attack.", tier: 2, mpCost: 6, type: 'attack_buff', buffAmount: 6 },
            { name: "Righteous Fury III", description: "+10 Damage on next attack.", tier: 3, mpCost: 10, type: 'attack_buff', buffAmount: 10 },
            { name: "Righteous Fury IV", description: "+15 Damage on next attack.", tier: 4, mpCost: 15, type: 'attack_buff', buffAmount: 15 },
        ],
        defense_buff: [
            { name: "Nature's Vigor I", description: "+1 Defense for this patrol.", tier: 1, mpCost: 5, type: 'defense_buff', buffAmount: 1 },
            { name: "Nature's Vigor II", description: "+2 Defense for this patrol.", tier: 2, mpCost: 8, type: 'defense_buff', buffAmount: 2 },
            { name: "Nature's Vigor III", description: "+3 Defense for this patrol.", tier: 3, mpCost: 12, type: 'defense_buff', buffAmount: 3 },
            { name: "Nature's Vigor IV", description: "+5 Defense for this patrol.", tier: 4, mpCost: 18, type: 'defense_buff', buffAmount: 5 },
        ],
        damage: [
            { name: "Smite I", description: "Deals 10 damage.", tier: 1, mpCost: 5, type: 'damage', damageAmount: 10 },
            { name: "Smite II", description: "Deals 20 damage.", tier: 2, mpCost: 9, type: 'damage', damageAmount: 20 },
            { name: "Smite III", description: "Deals 35 damage.", tier: 3, mpCost: 14, type: 'damage', damageAmount: 35 },
            { name: "Smite IV", description: "Deals 50 damage.", tier: 4, mpCost: 20, type: 'damage', damageAmount: 50 },
        ],
        shield: [
            { name: "Celestial Ward I", description: "Absorbs 10 damage from next hit.", tier: 1, mpCost: 4, type: 'shield', shieldAmount: 10 },
            { name: "Celestial Ward II", description: "Absorbs 20 damage from next hit.", tier: 2, mpCost: 7, type: 'shield', shieldAmount: 20 },
            { name: "Celestial Ward III", description: "Absorbs 35 damage from next hit.", tier: 3, mpCost: 11, type: 'shield', shieldAmount: 35 },
            { name: "Celestial Ward IV", description: "Absorbs 50 damage from next hit.", tier: 4, mpCost: 16, type: 'shield', shieldAmount: 50 },
        ],
    },
    Mage: {
        heal: [
            { name: "Arcane Siphon I", description: "Heals 10 HP.", tier: 1, mpCost: 4, type: 'heal', healAmount: 10 },
            { name: "Arcane Siphon II", description: "Heals 20 HP.", tier: 2, mpCost: 7, type: 'heal', healAmount: 20 },
            { name: "Arcane Siphon III", description: "Heals 35 HP.", tier: 3, mpCost: 12, type: 'heal', healAmount: 35 },
            { name: "Arcane Siphon IV", description: "Heals 50 HP.", tier: 4, mpCost: 18, type: 'heal', healAmount: 50 },
        ],
        attack_buff: [
            { name: "Imbue Weapon I", description: "+3 Damage on next attack.", tier: 1, mpCost: 3, type: 'attack_buff', buffAmount: 3 },
            { name: "Imbue Weapon II", description: "+6 Damage on next attack.", tier: 2, mpCost: 6, type: 'attack_buff', buffAmount: 6 },
            { name: "Imbue Weapon III", description: "+10 Damage on next attack.", tier: 3, mpCost: 10, type: 'attack_buff', buffAmount: 10 },
            { name: "Imbue Weapon IV", description: "+15 Damage on next attack.", tier: 4, mpCost: 15, type: 'attack_buff', buffAmount: 15 },
        ],
        defense_buff: [
            { name: "Ice Armor I", description: "+1 Defense for this patrol.", tier: 1, mpCost: 5, type: 'defense_buff', buffAmount: 1 },
            { name: "Ice Armor II", description: "+2 Defense for this patrol.", tier: 2, mpCost: 8, type: 'defense_buff', buffAmount: 2 },
            { name: "Ice Armor III", description: "+3 Defense for this patrol.", tier: 3, mpCost: 12, type: 'defense_buff', buffAmount: 3 },
            { name: "Ice Armor IV", description: "+5 Defense for this patrol.", tier: 4, mpCost: 18, type: 'defense_buff', buffAmount: 5 },
        ],
        damage: [
            { name: "Fire Bolt I", description: "Deals 10 damage.", tier: 1, mpCost: 5, type: 'damage', damageAmount: 10 },
            { name: "Fire Bolt II", description: "Deals 20 damage.", tier: 2, mpCost: 9, type: 'damage', damageAmount: 20 },
            { name: "Fire Bolt III", description: "Deals 35 damage.", tier: 3, mpCost: 14, type: 'damage', damageAmount: 35 },
            { name: "Fire Bolt IV", description: "Deals 50 damage.", tier: 4, mpCost: 20, type: 'damage', damageAmount: 50 },
        ],
        shield: [
            { name: "Mana Shield I", description: "Absorbs 10 damage from next hit.", tier: 1, mpCost: 4, type: 'shield', shieldAmount: 10 },
            { name: "Mana Shield II", description: "Absorbs 20 damage from next hit.", tier: 2, mpCost: 7, type: 'shield', shieldAmount: 20 },
            { name: "Mana Shield III", description: "Absorbs 35 damage from next hit.", tier: 3, mpCost: 11, type: 'shield', shieldAmount: 35 },
            { name: "Mana Shield IV", description: "Absorbs 50 damage from next hit.", tier: 4, mpCost: 16, type: 'shield', shieldAmount: 50 },
        ],
    },
};
