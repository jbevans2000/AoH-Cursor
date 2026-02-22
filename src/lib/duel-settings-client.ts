/**
 * Client-side duel settings reader. Uses Firestore client SDK so student dashboard
 * and other client pages never need Firebase Admin. Use this for reads; use
 * manage-duels (server) for teacher-only writes.
 */
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { DuelSettings } from '@/lib/duels';

const DEFAULT_DUEL_SETTINGS: DuelSettings = {
    rewardXp: 25,
    rewardGold: 10,
    isDuelsEnabled: true,
    dailyDuelLimit: 5,
    isDailyLimitEnabled: true,
    includeDuelsInDailyTraining: true,
    numNormalQuestions: 10,
    numSuddenDeathQuestions: 10,
    dailyTrainingXpReward: 50,
    dailyTrainingGoldReward: 25,
    isDailyTrainingEnabled: true,
    isFortunesWheelEnabled: true,
};

export async function getDuelSettings(teacherUid: string): Promise<DuelSettings> {
    if (!teacherUid) return { ...DEFAULT_DUEL_SETTINGS };
    try {
        const teacherRef = doc(db, 'teachers', teacherUid);
        const teacherSnap = await getDoc(teacherRef);
        if (teacherSnap.exists()) {
            const data = teacherSnap.data();
            const ds = data?.duelSettings;
            return {
                rewardXp: ds?.rewardXp ?? 25,
                rewardGold: ds?.rewardGold ?? 10,
                isDuelsEnabled: ds?.isDuelsEnabled ?? true,
                dailyDuelLimit: ds?.dailyDuelLimit ?? 5,
                isDailyLimitEnabled: ds?.isDailyLimitEnabled ?? true,
                includeDuelsInDailyTraining: ds?.includeDuelsInDailyTraining ?? true,
                numNormalQuestions: ds?.numNormalQuestions ?? 10,
                numSuddenDeathQuestions: ds?.numSuddenDeathQuestions ?? 10,
                dailyTrainingXpReward: ds?.dailyTrainingXpReward ?? 50,
                dailyTrainingGoldReward: ds?.dailyTrainingGoldReward ?? 25,
                isDailyTrainingEnabled: ds?.isDailyTrainingEnabled ?? true,
                isFortunesWheelEnabled: ds?.isFortunesWheelEnabled ?? true,
            };
        }
    } catch (e) {
        console.warn('getDuelSettings (client) failed, using defaults:', e);
    }
    return { ...DEFAULT_DUEL_SETTINGS };
}

export type { DuelSettings };
