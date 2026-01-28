
'use server';

import { doc, getDoc, runTransaction, increment, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Student } from '@/lib/data';
import type { ActivePatrol } from '@/app/dashboard/patrols/combat/page';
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
    error?: string;
}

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
            
            // 1. Grade the answer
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

            if (gradingResult.isCorrect) {
                damageDealt = Math.ceil(patrol.monster.vulnerability / 100 * (student.level * 5)); // Damage scales with level
                monsterCurrentHp = Math.max(0, monsterCurrentHp - damageDealt);
            } else {
                damageTaken = patrol.monster.baseDamage;
                studentCurrentHp = Math.max(0, studentCurrentHp - damageTaken);
                transaction.update(studentRef, { hp: studentCurrentHp });
            }
            
            const monsterDefeated = monsterCurrentHp <= 0;
            let xpGained = 0;
            let goldGained = 0;
            
            if (monsterDefeated) {
                const xpReward = settings.rewards[patrol.monster.difficulty.toLowerCase() as keyof typeof settings.rewards]?.xp || 0;
                xpGained = xpReward;

                // Loot drop logic
                const lootRoll = Math.random() * 100;
                if (lootRoll <= (settings.loot.dropChance || 10)) {
                    const goldBonusPercent = Math.random() * (settings.loot.goldBonusMax - settings.loot.goldBonusMin) + settings.loot.goldBonusMin;
                    const xpBonusPercent = Math.random() * (settings.loot.xpBonusMax - settings.loot.xpBonusMin) + settings.loot.xpBonusMin;
                    
                    goldGained = Math.ceil(xpReward * (goldBonusPercent / 100));
                    xpGained += Math.ceil(xpReward * (xpBonusPercent / 100));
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
                transaction.update(patrolRef, { monsterCurrentHp });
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
            };
        });

        return finalResult;
    } catch (error: any) {
        console.error("Error in patrol turn:", error);
        return { success: false, error: error.message || "An unknown server error occurred." };
    }
}
