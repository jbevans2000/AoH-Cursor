
      'use server';

import { doc, getDoc, runTransaction, increment, deleteDoc, collection, serverTimestamp, updateDoc, arrayUnion } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { getAdminDb } from '@/lib/firebaseAdmin';
import type { Student } from '@/lib/data';
import type { ActivePatrol, PatrolQuestion } from '@/app/dashboard/patrols/combat/page';
import { getPatrolSettings } from './manage-patrols';
import { gradePatrolAnswerFlow } from './grade-patrol-answer';
import { generateDefeatText } from './generate-defeat-text';
import { logAvatarEvent } from '@/lib/avatar-log';

interface HandlePatrolTurnInput {
    studentUid: string;
    teacherUid: string;
    answer: string;
}

export interface PatrolTurnResult {
    success: boolean;
    score?: number;
    maxDamage?: number;
    damageDealt?: number;
    damageTaken?: number;
    monsterDefeated?: boolean;
    isDefeated?: boolean; // Added for explicit defeat signaling
    feedback?: string;
    xpGained?: number;
    goldGained?: number;
    monsterPowerUsed?: {
        name: string;
        description: string;
    } | null;
    error?: string;
    summaryId?: string; // New: To redirect to summary page
    monsterName?: string;
    monsterDifficulty?: string;
}

// Helper function with retry logic
async function gradeWithRetry(input: any, retries = 2, delay = 1000): Promise<{ score: number; feedback: string; }> {
    try {
        const result = await gradePatrolAnswerFlow(input);
        if (!result) { // Handle cases where the flow returns undefined/null
            throw new Error("AI grading returned no result.");
        }
        return result;
    } catch (error: any) {
        if (retries > 0 && (error.message.includes('overloaded') || error.message.includes('429') || error.message.includes('503'))) {
            await new Promise(res => setTimeout(res, delay));
            return gradeWithRetry(input, retries - 1, delay * 2); // Double the delay for next retry
        }
        // If retries are exhausted or it's a different error, rethrow.
        throw error;
    }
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
        const finalResult: PatrolTurnResult = await runTransaction(db, async (transaction) => {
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
            
            const gradingResult = await gradeWithRetry({
                studentAnswer: answer,
                idealAnswer: patrol.question.idealAnswer,
                keywords: patrol.question.keywords || '',
                sensitivity: settings.aiGradingSensitivity || 'Standard',
            });

            const score = gradingResult.score;
            let damageDealt = 0;
            const damageBuff = patrol.damageBuff || 0;
            let maxDamage = Math.ceil(patrol.monster.vulnerability / 100 * (student.level * 5)) + damageBuff;

            if (score > 0) {
                damageDealt = Math.ceil(maxDamage * score);
            }
            
            damageDealt += patrol.queuedDamage || 0;
            
            const isPotentiallyDefeated = (patrol.monsterCurrentHp - damageDealt) <= 0;
            let totalDamageTakenFromPowers = 0;
            let monsterPowerResult: { name: string; description: string } | null = null;
            
            if (!isPotentiallyDefeated) {
                const monsterPowers = patrol.monster.powers;
                if (monsterPowers) {
                    const powerRoll = Math.floor(Math.random() * 4) + 1;
                    let powerToCheck: keyof typeof monsterPowers | null = null;

                    if (powerRoll === 1 && monsterPowers.healSelf?.isEnabled) powerToCheck = 'healSelf';
                    else if (powerRoll === 2 && monsterPowers.damageHero?.isEnabled) powerToCheck = 'damageHero';
                    else if (powerRoll === 3 && monsterPowers.increaseDamage?.isEnabled) powerToCheck = 'increaseDamage';
                    else if (powerRoll === 4 && monsterPowers.decreaseVulnerability?.isEnabled) powerToCheck = 'decreaseVulnerability';
                    
                    if (powerToCheck) {
                        const powerData = monsterPowers[powerToCheck];
                        const procRoll = Math.random() * 100;
                        if (powerData && procRoll <= (powerData.chance || 0)) {
                            const d3 = () => Math.floor(Math.random() * 3) + 1;
                            const powerValue = Array.from({ length: powerData.value || 1 }, d3).reduce((a, b) => a + b, 0);

                            switch (powerToCheck) {
                                case 'healSelf':
                                    if (patrol.monsterCurrentHp < patrol.monster.maxHp) {
                                        const oldHp = patrol.monsterCurrentHp;
                                        const newHp = Math.min(patrol.monster.maxHp, patrol.monsterCurrentHp + powerValue);
                                        const healedAmount = newHp - oldHp;
                                        if (healedAmount > 0) {
                                            patrol.monsterCurrentHp = newHp;
                                            monsterPowerResult = { name: 'Heal Self', description: `The ${patrol.monster.name} focused its energy and healed for ${healedAmount} HP!` };
                                        }
                                    }
                                    break;
                                case 'damageHero':
                                    totalDamageTakenFromPowers += powerValue;
                                    monsterPowerResult = { name: 'Damage Hero', description: `The ${patrol.monster.name} unleashed a special attack, dealing an extra ${powerValue} damage!` };
                                    break;
                                case 'increaseDamage':
                                    patrol.monster.baseDamage += powerValue;
                                    monsterPowerResult = { name: 'Increased Attack', description: `The ${patrol.monster.name}'s rage grows, permanently increasing its attack power by ${powerValue}!` };
                                    break;
                                case 'decreaseVulnerability':
                                    const newVulnerability = Math.max(0, patrol.monster.vulnerability - powerValue);
                                    patrol.monster.vulnerability = newVulnerability;
                                    
                                    maxDamage = Math.ceil(newVulnerability / 100 * (student.level * 5)) + damageBuff;
                                    if (score > 0) damageDealt = Math.ceil(maxDamage * score);

                                    monsterPowerResult = { name: 'Hardened Defenses', description: `The ${patrol.monster.name}'s hide hardened, permanently reducing its vulnerability by ${powerValue}!` };
                                    break;
                            }
                        }
                    }
                }
            }


            let monsterCurrentHp = patrol.monsterCurrentHp - damageDealt;
            
            const damageFromAnswer = Math.ceil((1 - score) * patrol.monster.baseDamage);
            const totalRawDamage = damageFromAnswer + totalDamageTakenFromPowers;
            
            let finalDamageTaken = Math.max(0, totalRawDamage - (patrol.defenseBuff || 0));
            
            if (patrol.shieldAmount && patrol.shieldAmount > 0) {
                if (finalDamageTaken <= patrol.shieldAmount) {
                    patrol.shieldAmount -= finalDamageTaken;
                    finalDamageTaken = 0;
                } else {
                    finalDamageTaken -= patrol.shieldAmount;
                    patrol.shieldAmount = 0;
                }
            }

            let studentCurrentHp = student.hp - finalDamageTaken;

            const historyEntry = {
                question: patrol.question,
                answer: answer,
                score: gradingResult.score,
                feedback: gradingResult.feedback,
                damageDealt,
                damageTaken: finalDamageTaken,
                monsterPowerUsed: monsterPowerResult,
            };

            const newHistory = [...(patrol.history || []), historyEntry];
            const monsterDefeated = monsterCurrentHp <= 0;
            
            if (monsterDefeated) {
                const rewardsForDifficulty = settings.rewards[patrol.monster.difficulty.toLowerCase() as keyof typeof settings.rewards];
                let xpGained = rewardsForDifficulty?.xp || 0;
                let goldGained = rewardsForDifficulty?.gold || 0;

                const lootRoll = Math.random() * 100;
                if (lootRoll <= (settings.loot.dropChance || 10)) {
                    const goldBonusPercent = Math.random() * (settings.loot.goldBonusMax - settings.loot.goldBonusMin) + settings.loot.goldBonusMin;
                    const xpBonusPercent = Math.random() * (settings.loot.xpBonusMax - settings.loot.xpBonusMin) + settings.loot.xpBonusMin;
                    
                    goldGained += Math.ceil(goldGained * (goldBonusPercent / 100));
                    xpGained += Math.ceil(xpGained * (xpBonusPercent / 100));
                }

                const summaryRef = doc(collection(db, 'teachers', teacherUid, 'students', studentUid, 'patrolSummaries'));
                transaction.set(summaryRef, {
                    ...patrol,
                    history: newHistory,
                    monsterCurrentHp: 0,
                    result: 'victory',
                    xpGained,
                    goldGained,
                    endedAt: serverTimestamp()
                });
                
                transaction.update(studentRef, { 
                    hp: Math.max(0, studentCurrentHp),
                    xp: increment(xpGained), 
                    gold: increment(goldGained),
                    dailyPatrols: increment(1)
                });
                
                return {
                    success: true,
                    summaryId: summaryRef.id,
                    xpGained,
                    goldGained,
                    monsterName: patrol.monster.name,
                    monsterDifficulty: patrol.monster.difficulty,
                    monsterDefeated: true,
                    feedback: gradingResult.feedback,
                    damageDealt
                };
            } else if (studentCurrentHp <= 0) {
                // Student is defeated
                transaction.update(studentRef, { hp: 0 }); // Set HP to 0, not negative
                // Signal defeat to the client, which will then call handlePatrolDefeat
                return {
                    success: true,
                    isDefeated: true,
                    score,
                    maxDamage,
                    damageDealt,
                    damageTaken: finalDamageTaken,
                    feedback: gradingResult.feedback,
                    monsterPowerUsed: monsterPowerResult,
                };
            } else {
                // Continue patrol
                const adminDb = getAdminDb();
                const questionsQuery = adminDb.collection(`teachers/${teacherUid}/patrolQuestions`).where('difficulty', '==', patrol.monster.difficulty);
                const questionsSnapshot = await questionsQuery.get();
                if (questionsSnapshot.empty) {
                    throw new Error(`No patrol questions available for ${patrol.monster.difficulty}. The patrol must end.`);
                }
                const allQuestions = questionsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PatrolQuestion));
                
                const usedIds = patrol.usedQuestionIds || [];
                let availableQuestions = allQuestions.filter(q => !usedIds.includes(q.id));
                
                const patrolUpdates: { [key: string]: any } = {};

                if (availableQuestions.length === 0) {
                    availableQuestions = allQuestions; 
                    patrolUpdates['usedQuestionIds'] = [];
                }

                const newQuestion = shuffleArray(availableQuestions)[0];
                
                patrolUpdates['monster'] = patrol.monster; 
                patrolUpdates['monsterCurrentHp'] = monsterCurrentHp;
                patrolUpdates['question'] = newQuestion; 
                patrolUpdates['usedQuestionIds'] = arrayUnion(newQuestion.id);
                patrolUpdates['history'] = newHistory;
                patrolUpdates['shieldAmount'] = patrol.shieldAmount || 0;
                patrolUpdates['powerUsersThisRound'] = [];
                patrolUpdates['queuedDamage'] = 0;
                transaction.update(patrolRef, patrolUpdates);
                transaction.update(studentRef, { hp: studentCurrentHp });

                 return {
                    success: true,
                    score,
                    maxDamage,
                    damageDealt,
                    damageTaken: finalDamageTaken,
                    monsterDefeated: false,
                    feedback: gradingResult.feedback,
                    monsterPowerUsed: monsterPowerResult,
                };
            }
        });

        if (finalResult.success && finalResult.summaryId && finalResult.xpGained !== undefined) {
             await logAvatarEvent(teacherUid, studentUid, {
                source: 'Patrol Victory' as any,
                xp: finalResult.xpGained,
                gold: finalResult.goldGained,
                reason: `Defeated a ${finalResult.monsterName} in the ${finalResult.monsterDifficulty}.`
            });
        }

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
    let monsterName = 'a patrol';

    try {
        await runTransaction(db, async (transaction) => {
            const studentSnap = await transaction.get(studentRef);
            const patrolSnap = await transaction.get(patrolRef);

            if (!studentSnap.exists()) throw new Error('Student not found.');

            if (patrolSnap.exists()) {
                const patrolData = patrolSnap.data() as ActivePatrol;
                monsterName = `a ${patrolData.monster.name}`;
            }

            if (Math.random() <= 0.10) { 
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
                reason: `Dropped ${goldLost} Gold while fleeing from ${monsterName}.`
            });
        }

        return { success: true, goldLost };
    } catch (error: any) {
        return { success: false, goldLost: 0, error: error.message || 'Failed to flee from patrol.' };
    }
}

export async function handlePatrolDefeat(teacherUid: string, studentUid: string): Promise<{ success: boolean; error?: string; summaryId?: string; defeatText?: string }> {
    if (!teacherUid || !studentUid) {
        return { success: false, error: 'Invalid input.' };
    }

    const patrolRef = doc(db, 'teachers', teacherUid, 'students', studentUid, 'patrols', 'active_patrol');

    try {
        const patrolSnap = await getDoc(patrolRef);
        if (!patrolSnap.exists()) {
            return { success: true };
        }
        const patrolData = patrolSnap.data() as ActivePatrol;

        const [summaryId, defeatText] = await Promise.all([
            runTransaction(db, async (transaction) => {
                const summaryRef = doc(collection(db, 'teachers', teacherUid, 'students', studentUid, 'patrolSummaries'));
                transaction.set(summaryRef, {
                    ...patrolData,
                    result: 'defeat',
                    endedAt: serverTimestamp()
                });
                transaction.delete(patrolRef);
                return summaryRef.id;
            }),
            generateDefeatText()
        ]);
        
        if (summaryId) {
            const summaryRef = doc(db, 'teachers', teacherUid, 'students', studentUid, 'patrolSummaries', summaryId);
            await updateDoc(summaryRef, { defeatText });
        }

        return { success: true, summaryId, defeatText };
    } catch (error: any) {
        console.error("Error handling patrol defeat:", error);
        return { success: false, error: error.message || 'Failed to clean up after defeat.' };
    }
}

    