'use server';

import { doc, getDoc, runTransaction, increment, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { getAdminDb } from '@/lib/firebaseAdmin';
import type { Student } from '@/lib/data';
import type { ActivePatrol, PatrolQuestion } from '@/app/dashboard/patrols/combat/page';
import { getPatrolSettings } from './manage-patrols';
import { gradePatrolAnswerFlow } from './grade-patrol-answer';
import { logAvatarEvent } from '@/lib/avatar-log';

interface HandlePatrolTurnInput {
    studentUid: string;
    teacherUid: string;
    answer: string;
}

export interface PatrolTurnResult {
    success: boolean;
    isCorrect?: boolean;
    damageDealt?: number;
    damageTaken?: number;
    monsterDefeated?: boolean;
    feedback?: string;
    xpGained?: number;
    goldGained?: number;
    monsterPowerUsed?: {
        name: string;
        description: string;
    } | null;
    error?: string;
}

const shuffleArray = <T,>(array: T[]): T[] => {
    const newArray = [...array];
    for (let i = newArray.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [newArray[i], newArray[j]] = [newArray[j], newArray[i]];
    }
    return newArray;
};

export async function handlePatrolTurn(input: HandlePatrolTurnInput): Promise<PatrolTurnResult> {
    const { studentUid, teacherUid, answer } = input;
    if (!studentUid || !teacherUid) {
        return { success: false, error: 'User or teacher information is missing.' };
    }

    const studentRef = doc(db, 'teachers', teacherUid, 'students', studentUid);
    const patrolRef = doc(studentRef, 'patrols', 'active_patrol');

    try {
        let finalResult: PatrolTurnResult = { success: false };

        await runTransaction(db, async (transaction) => {
            const [studentSnap, patrolSnap] = await Promise.all([
                transaction.get(studentRef),
                transaction.get(patrolRef)
            ]);

            if (!studentSnap.exists() || !patrolSnap.exists()) {
                throw new Error("Student or active patrol not found.");
            }

            const student = studentSnap.data() as Student;
            const patrol = patrolSnap.data() as ActivePatrol;
            const settings = await getPatrolSettings(teacherUid);
            
            const gradingResult = await gradePatrolAnswerFlow({
                studentAnswer: answer,
                idealAnswer: patrol.question.idealAnswer,
                keywords: patrol.question.keywords || '',
                sensitivity: settings.aiGradingSensitivity || 'Standard',
            });
            
            let damageDealt = 0;
            let damageTaken = 0;
            let monsterCurrentHp = patrol.monsterCurrentHp;
            let studentCurrentHp = student.hp;
            let monsterPowerResult: { name: string; description: string } | null = null;
            const patrolUpdates: { [key: string]: any } = {};

            if (gradingResult.isCorrect) {
                damageDealt = Math.ceil(patrol.monster.vulnerability / 100 * (student.level * 5));
                monsterCurrentHp = Math.max(0, monsterCurrentHp - damageDealt);
            } else {
                damageTaken = patrol.monster.baseDamage;
                studentCurrentHp = Math.max(0, studentCurrentHp - damageTaken);
            }
            
            const monsterDefeated = monsterCurrentHp <= 0;
            let xpGained = 0;
            let goldGained = 0;

            if (!monsterDefeated && patrol.monster.powers) {
                const powers = patrol.monster.powers;
                const rollXd3 = (x: number) => {
                    let total = 0;
                    for (let i = 0; i < x; i++) {
                        total += Math.floor(Math.random() * 3) + 1;
                    }
                    return total;
                };

                const powerKeys: (keyof typeof powers)[] = ['healSelf', 'damageHero', 'increaseDamage', 'decreaseVulnerability'];

                for (const key of powerKeys) {
                    const power = powers[key];
                    if (power && power.isEnabled && Math.random() * 100 <= power.chance) {
                        const effectValue = rollXd3(power.value);
                        switch(key) {
                            case 'healSelf':
                                monsterCurrentHp = Math.min(patrol.monster.maxHp, monsterCurrentHp + effectValue);
                                monsterPowerResult = { name: `${patrol.monster.name} used Heal Self!`, description: `It recovered ${effectValue} HP.` };
                                break;
                            case 'damageHero':
                                studentCurrentHp = Math.max(0, studentCurrentHp - effectValue);
                                monsterPowerResult = { name: `${patrol.monster.name} used a Special Attack!`, description: `You took an extra ${effectValue} damage.` };
                                break;
                            case 'increaseDamage':
                                patrolUpdates['monster.baseDamage'] = increment(effectValue);
                                monsterPowerResult = { name: `${patrol.monster.name} is enraged!`, description: `Its damage increased by ${effectValue}!` };
                                break;
                            case 'decreaseVulnerability':
                                patrolUpdates['monster.vulnerability'] = Math.max(0, (patrol.monster.vulnerability || 0) - effectValue);
                                monsterPowerResult = { name: `${patrol.monster.name} hardened its defenses!`, description: `Its vulnerability decreased by ${effectValue}!` };
                                break;
                        }
                        break; 
                    }
                }
            }
            
            if (monsterDefeated) {
                const rewardsForDifficulty = settings.rewards[patrol.monster.difficulty.toLowerCase() as keyof typeof settings.rewards];
                xpGained = rewardsForDifficulty?.xp || 0;
                goldGained = rewardsForDifficulty?.gold || 0;

                const lootRoll = Math.random() * 100;
                if (lootRoll <= (settings.loot.dropChance || 10)) {
                    const goldBonusPercent = Math.random() * (settings.loot.goldBonusMax - settings.loot.goldBonusMin) + settings.loot.goldBonusMin;
                    const xpBonusPercent = Math.random() * (settings.loot.xpBonusMax - settings.loot.xpBonusMin) + settings.loot.xpBonusMin;
                    
                    goldGained += Math.ceil(goldGained * (goldBonusPercent / 100));
                    xpGained += Math.ceil(xpGained * (xpBonusPercent / 100));
                }

                transaction.update(studentRef, { 
                    xp: increment(xpGained), 
                    gold: increment(goldGained),
                    dailyPatrols: increment(1)
                });
                
                await logAvatarEvent(teacherUid, studentUid, {
                    source: 'Patrol Victory' as any,
                    xp: xpGained,
                    gold: goldGained,
                    reason: `Defeated a ${patrol.monster.name} in the ${patrol.monster.difficulty}.`
                });

                transaction.delete(patrolRef);
            } else {
                // Fetch a new question if the monster is not defeated
                const adminDb = getAdminDb();
                const questionsQuery = adminDb.collection(`teachers/${teacherUid}/patrolQuestions`).where('difficulty', '==', patrol.monster.difficulty);
                const questionsSnapshot = await questionsQuery.get();
                if (questionsSnapshot.empty) {
                    throw new Error(`No more patrol questions available for ${patrol.monster.difficulty}. The patrol must end.`);
                }
                const questions = questionsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PatrolQuestion));
                
                const newQuestion = shuffleArray(questions)[0];

                patrolUpdates['monsterCurrentHp'] = monsterCurrentHp;
                patrolUpdates['question'] = newQuestion; // Set the new question
                transaction.update(patrolRef, patrolUpdates);
                transaction.update(studentRef, { hp: studentCurrentHp });
            }

            finalResult = {
                success: true,
                isCorrect: gradingResult.isCorrect,
                damageDealt,
                damageTaken,
                monsterDefeated,
                feedback: gradingResult.feedback,
                xpGained,
                goldGained,
                monsterPowerUsed: monsterPowerResult,
            };
        });

        return finalResult;
    } catch (error: any) {
        console.error("Error in patrol turn:", error);
        return { success: false, error: error.message || "An unknown server error occurred." };
    }
}

export async function fleePatrol(teacherUid: string, studentUid: string): Promise<{ success: boolean; goldLost: number; error?: string }> {
    if (!teacherUid || !studentUid) {
        return { success: false, goldLost: 0, error: 'Invalid input.' };
    }
    
    const studentRef = doc(db, 'teachers', teacherUid, 'students', studentUid);
    const patrolRef = doc(studentRef, 'patrols', 'active_patrol');
    let goldLost = 0;

    try {
        await runTransaction(db, async (transaction) => {
            const studentSnap = await transaction.get(studentRef);
            if (!studentSnap.exists()) throw new Error('Student not found.');

            if (Math.random() <= 0.10) { // 10% chance to drop gold
                const studentData = studentSnap.data() as Student;
                goldLost = Math.floor(studentData.gold * 0.10);
                if (goldLost > 0) {
                    transaction.update(studentRef, { gold: increment(-goldLost) });
                }
            }
            
            transaction.delete(patrolRef);
        });

        if (goldLost > 0) {
             await logAvatarEvent(teacherUid, studentUid, {
                source: 'Patrol' as any,
                gold: -goldLost,
                reason: `Dropped ${goldLost} Gold while fleeing from a patrol.`
            });
        }

        return { success: true, goldLost };
    } catch (error: any) {
        return { success: false, goldLost: 0, error: error.message || 'Failed to flee from patrol.' };
    }
}

export async function handlePatrolDefeat(teacherUid: string, studentUid: string): Promise<{ success: boolean; error?: string }> {
    if (!teacherUid || !studentUid) {
        return { success: false, error: 'Invalid input.' };
    }

    const studentRef = doc(db, 'teachers', teacherUid, 'students', studentUid);
    const patrolRef = doc(studentRef, 'patrols', 'active_patrol');

    try {
        await runTransaction(db, async (transaction) => {
            const studentSnap = await transaction.get(studentRef);
            if (!studentSnap.exists()) {
                throw new Error('Student not found.');
            }
            const studentData = studentSnap.data();

            // Restore HP to full
            transaction.update(studentRef, { hp: studentData.maxHp });

            // Delete the active patrol document
            transaction.delete(patrolRef);
        });

        return { success: true };
    } catch (error: any) {
        console.error("Error handling patrol defeat:", error);
        return { success: false, error: error.message || 'Failed to clean up after defeat.' };
    }
}

    