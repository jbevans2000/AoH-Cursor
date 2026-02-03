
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
import { logPatrolEvent } from '@/lib/patrol-log';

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
    defeatText?: string; // New for defeat screen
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

    let turnResult: any; // To hold result from transaction

    try {
        await runTransaction(db, async (transaction) => {
            const studentRef = doc(db, 'teachers', teacherUid, 'students', studentUid);
            const patrolRef = doc(studentRef, 'patrols', 'active_patrol');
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
            const vulnerabilityModifier = patrol.monster.vulnerability / 100;

            const baseAnswerDamage = student.level * 5;
            const answerDamageBuff = patrol.damageBuff || 0;
            const totalAnswerDamage = score > 0 ? Math.ceil((baseAnswerDamage + answerDamageBuff) * vulnerabilityModifier * score) : 0;
            
            const powerBaseDamage = patrol.queuedDamage || 0;
            const totalPowerDamage = Math.ceil(powerBaseDamage * vulnerabilityModifier);
            
            let damageDealt = totalAnswerDamage + totalPowerDamage;
            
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
                                    const oldVulnerability = patrol.monster.vulnerability;
                                    if (oldVulnerability > 10) {
                                        const newVulnerability = Math.max(10, oldVulnerability - powerValue);
                                        const reductionAmount = oldVulnerability - newVulnerability;
                                        if (reductionAmount > 0) {
                                            patrol.monster.vulnerability = newVulnerability;
                                            const newVulnerabilityModifier = newVulnerability / 100;
                                            damageDealt = Math.ceil(totalAnswerDamage * (newVulnerabilityModifier / vulnerabilityModifier) + totalPowerDamage * (newVulnerabilityModifier / vulnerabilityModifier));
                                            monsterPowerResult = { name: 'Hardened Defenses', description: `The ${patrol.monster.name}'s hide hardened, permanently reducing its vulnerability by ${reductionAmount}!` };
                                        }
                                    }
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

            const studentCurrentHp = student.hp - finalDamageTaken;
            const historyEntry = { question: patrol.question, answer: answer, score: gradingResult.score, feedback: gradingResult.feedback, damageDealt, damageTaken: finalDamageTaken, monsterPowerUsed: monsterPowerResult };
            const newHistory = [...(patrol.history || []), historyEntry];
            
            if (monsterCurrentHp <= 0) { // VICTORY
                const baseRewards = settings.rewards[patrol.monster.difficulty.toLowerCase() as keyof typeof settings.rewards];
                let baseXp = baseRewards?.xp || 0;
                let baseGold = baseRewards?.gold || 0;

                let scoreBonusXp = 0;
                let scoreBonusGold = 0;
                let averageScore = 0;
                let scoreBonusPercent = 0;
                if (newHistory.length > 0 && settings.scoreBonuses?.isEnabled) {
                    averageScore = (newHistory.reduce((sum, entry) => sum + (entry.score || 0), 0) / newHistory.length) * 100;
                    const bonuses = settings.scoreBonuses;
                    if (averageScore >= 100) scoreBonusPercent = bonuses.bonus100 || 0;
                    else if (averageScore >= 90) scoreBonusPercent = bonuses.bonus90to99 || 0;
                    else if (averageScore >= 80) scoreBonusPercent = bonuses.bonus80to90 || 0;
                    else if (averageScore >= 70) scoreBonusPercent = bonuses.bonus70to80 || 0;
                    else if (averageScore >= 60) scoreBonusPercent = bonuses.bonus60to70 || 0;
                    
                    if (scoreBonusPercent > 0) {
                        scoreBonusXp = Math.ceil(baseXp * (scoreBonusPercent / 100));
                        scoreBonusGold = Math.ceil(baseGold * (scoreBonusPercent / 100));
                    }
                }
                
                let lootBonusXp = 0;
                let lootBonusGold = 0;
                const lootRoll = Math.random() * 100;
                if (lootRoll <= (settings.loot.dropChance || 10)) {
                    const goldBonusPercent = Math.random() * (settings.loot.goldBonusMax - settings.loot.goldBonusMin) + settings.loot.goldBonusMin;
                    const xpBonusPercent = Math.random() * (settings.loot.xpBonusMax - settings.loot.xpBonusMin) + settings.loot.xpBonusMin;
                    lootBonusGold = Math.ceil(baseGold * (goldBonusPercent / 100));
                    lootBonusXp = Math.ceil(baseXp * (xpBonusPercent / 100));
                }

                const totalXpGained = baseXp + scoreBonusXp + lootBonusXp;
                const totalGoldGained = baseGold + scoreBonusGold + lootBonusGold;

                const summaryRef = doc(collection(db, 'teachers', teacherUid, 'students', studentUid, 'patrolSummaries'));
                transaction.set(summaryRef, { 
                    ...patrol, 
                    history: newHistory, 
                    monsterCurrentHp: 0, 
                    result: 'victory', 
                    xpGained: totalXpGained, 
                    goldGained: totalGoldGained,
                    baseXp, baseGold, scoreBonusXp, scoreBonusGold, lootBonusXp, lootBonusGold,
                    averageScore, scoreBonusPercent,
                    endedAt: serverTimestamp() 
                });
                transaction.update(studentRef, { hp: Math.max(0, studentCurrentHp), xp: increment(totalXpGained), gold: increment(totalGoldGained), dailyPatrols: increment(1) });
                transaction.delete(patrolRef);
                
                turnResult = { outcome: 'victory', summaryId: summaryRef.id, xpGained: totalXpGained, goldGained: totalGoldGained, monsterName: patrol.monster.name, monsterDifficulty: patrol.monster.difficulty, damageDealt, damageTaken: finalDamageTaken, monsterPowerUsed: monsterPowerResult };
            
            } else if (studentCurrentHp <= 0) { // DEFEAT
                transaction.update(studentRef, { hp: 0 });
                const summaryRef = doc(collection(db, 'teachers', teacherUid, 'students', studentUid, 'patrolSummaries'));
                transaction.set(summaryRef, { ...patrol, history: newHistory, result: 'defeat', endedAt: serverTimestamp() });
                transaction.delete(patrolRef);

                turnResult = { outcome: 'defeat', summaryId: summaryRef.id, damageDealt, damageTaken: finalDamageTaken, monsterPowerUsed: monsterPowerResult };

            } else { // CONTINUE
                const adminDb = getAdminDb();
                const questionsQuery = adminDb.collection(`teachers/${teacherUid}/patrolQuestions`).where('difficulty', '==', patrol.monster.difficulty);
                const questionsSnapshot = await questionsQuery.get();
                if (questionsSnapshot.empty) { throw new Error(`No patrol questions available for ${patrol.monster.difficulty}. The patrol must end.`); }
                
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

                turnResult = { outcome: 'continue', score: gradingResult.score, maxDamage: 0, damageDealt, damageTaken: finalDamageTaken, feedback: gradingResult.feedback, monsterPowerUsed: monsterPowerResult };
            }
        });

        // --- Post-Transaction Logic ---
        const studentName = (await getDoc(doc(db, 'teachers', teacherUid, 'students', studentUid))).data()?.characterName || 'You';
        
        if (turnResult.damageDealt > 0) {
            await logPatrolEvent(teacherUid, studentUid, { message: `${studentName} dealt ${turnResult.damageDealt} damage to the ${turnResult.monsterName}.`, isPlayerAction: true });
        }
        if (turnResult.damageTaken > 0) {
            await logPatrolEvent(teacherUid, studentUid, { message: `${studentName} took ${turnResult.damageTaken} damage.`, isPlayerAction: false });
        }
        if (turnResult.monsterPowerUsed) {
            await logPatrolEvent(teacherUid, studentUid, { message: turnResult.monsterPowerUsed.description, isPlayerAction: false });
        }
        
        if (turnResult.outcome === 'victory') {
            await logAvatarEvent(teacherUid, studentUid, { source: 'Patrol Victory', xp: turnResult.xpGained, gold: turnResult.goldGained, reason: `Defeated a ${turnResult.monsterName} in the ${turnResult.monsterDifficulty}.` });
            await logPatrolEvent(teacherUid, studentUid, { message: `Victory! You defeated the ${turnResult.monsterName}.`, isPlayerAction: true });
            return { success: true, monsterDefeated: true, summaryId: turnResult.summaryId, xpGained: turnResult.xpGained, goldGained: turnResult.goldGained, monsterName: turnResult.monsterName, monsterDifficulty: turnResult.monsterDifficulty };
        }
        
        if (turnResult.outcome === 'defeat') {
            const defeatText = await generateDefeatText();
            const summaryRef = doc(db, 'teachers', teacherUid, 'students', studentUid, 'patrolSummaries', turnResult.summaryId);
            await updateDoc(summaryRef, { defeatText });
            await logPatrolEvent(teacherUid, studentUid, { message: 'Defeated! You were overcome by the enemy.', isPlayerAction: false });
            return { success: true, isDefeated: true, summaryId: turnResult.summaryId, defeatText: defeatText };
        }
        
        if (turnResult.outcome === 'continue') {
            return { success: true, isDefeated: false, monsterDefeated: false, ...turnResult };
        }
        
        return { success: false, error: 'An unknown patrol outcome occurred.' };

    } catch (error: any) {
        console.error("Error in patrol turn:", error);
        return { success: false, error: error.message || "An unknown server error occurred." };
    }
}


export async function fleePatrol(teacherUid: string, studentUid: string): Promise<{ success: boolean; goldLost: number; error?: string }> {
    if (!teacherUid || !studentUid) {
        return { success: false, goldLost: 0, error: 'Invalid input.' };
    }
    
    let goldLost = 0;
    let monsterName = 'a patrol';

    try {
        await runTransaction(db, async (transaction) => {
            const studentRef = doc(db, 'teachers', teacherUid, 'students', studentUid);
            const patrolRef = doc(studentRef, 'patrols', 'active_patrol');
            const [studentSnap, patrolSnap] = await Promise.all([
                transaction.get(studentRef),
                transaction.get(patrolRef)
            ]);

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
            await logPatrolEvent(teacherUid, studentUid, { message: `Dropped ${goldLost} Gold while fleeing from ${monsterName}.`, isPlayerAction: false });
        } else {
             await logPatrolEvent(teacherUid, studentUid, { message: `Successfully fled from ${monsterName}.`, isPlayerAction: true });
        }

        return { success: true, goldLost };
    } catch (error: any) {
        return { success: false, goldLost: 0, error: error.message || 'Failed to flee from patrol.' };
    }
}
