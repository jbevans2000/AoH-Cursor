

'use server';

import { doc, writeBatch, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { logAvatarEvent, type LogEventSource } from '@/lib/avatar-log';
import { handleLevelChange, MAX_LEVEL, XP_FOR_MAX_LEVEL, calculateBaseMaxHp } from '@/lib/game-mechanics';
import type { Student } from '@/lib/data';
import { classData } from '@/lib/data';


interface UpdateStatsInput {
    teacherUid: string;
    studentUids: string[];
    xp?: number;
    gold?: number;
    hp?: number;
    mp?: number;
    reason: string;
}

interface UpdateStatsResponse {
    success: boolean;
    error?: string;
    studentCount?: number;
    maxLevelCount?: number;
}

export async function updateStudentStats(input: UpdateStatsInput): Promise<UpdateStatsResponse> {
    const { teacherUid, studentUids, xp, gold, hp, mp, reason } = input;
    if (!teacherUid || studentUids.length === 0) {
        return { success: false, error: 'Invalid input provided.' };
    }

    const batch = writeBatch(db);
    let studentsAtMaxLevel = 0;
    const logPromises: Promise<void>[] = [];

    try {
        const teacherRef = doc(db, 'teachers', teacherUid);
        const teacherSnap = await getDoc(teacherRef);
        const levelingTable = teacherSnap.exists() ? teacherSnap.data().levelingTable : null;

        for (const uid of studentUids) {
            const studentRef = doc(db, 'teachers', teacherUid, 'students', uid);
            const studentSnap = await getDoc(studentRef);

            if (studentSnap.exists()) {
                const studentData = studentSnap.data() as Student;
                const updates: Partial<Student> = {};

                let xpChange = 0;
                let goldChange = 0;
                let hpChange = 0;
                let mpChange = 0;

                if (xp) {
                    const currentLevel = studentData.level || 1;
                    if (currentLevel >= MAX_LEVEL && xp > 0) {
                        studentsAtMaxLevel++;
                    } else {
                        const currentXp = studentData.xp || 0;
                        let newXp = Math.max(0, currentXp + xp);
                        if (newXp > XP_FOR_MAX_LEVEL) newXp = XP_FOR_MAX_LEVEL;
                        
                        const levelUpdates = handleLevelChange(studentData, newXp, levelingTable);
                        Object.assign(updates, levelUpdates);
                        xpChange = xp;
                    }
                }

                if (gold) {
                    const currentGold = studentData.gold || 0;
                    updates.gold = Math.max(0, currentGold + gold);
                    goldChange = gold;
                }
                
                if (hp) {
                    const currentHp = studentData.hp || 0;
                    updates.hp = Math.max(0, Math.min(studentData.maxHp, currentHp + hp));
                    hpChange = hp;
                }

                if (mp) {
                    const currentMp = studentData.mp || 0;
                    updates.mp = Math.max(0, Math.min(studentData.maxMp, currentMp + mp));
                    mpChange = mp;
                }

                if (Object.keys(updates).length > 0) {
                    batch.update(studentRef, updates);
                    
                    if (xpChange !== 0 || goldChange !== 0 || hpChange !== 0 || mpChange !== 0) {
                        const logPromise = logAvatarEvent(teacherUid, uid, {
                            source: 'Teacher Award',
                            xp: xpChange !== 0 ? xpChange : undefined,
                            gold: goldChange !== 0 ? goldChange : undefined,
                            hp: hpChange !== 0 ? hpChange : undefined,
                            mp: mpChange !== 0 ? mpChange : undefined,
                            reason: reason,
                        });
                        logPromises.push(logPromise);
                    }
                }
            }
        }

        await batch.commit();
        await Promise.all(logPromises);

        return {
            success: true,
            studentCount: studentUids.length,
            maxLevelCount: studentsAtMaxLevel,
        };

    } catch (error: any) {
        console.error("Error in updateStudentStats flow:", error);
        return { success: false, error: error.message || "Failed to update stats." };
    }
}


interface LogAwardsInput {
    teacherUid: string;
    studentUids: string[];
    xp?: number;
    gold?: number;
    reason: string;
}

// New dedicated logging function
export async function logBestowRewards(input: LogAwardsInput): Promise<{ success: boolean; error?: string }> {
    const { teacherUid, studentUids, xp, gold, reason } = input;
    if (!teacherUid || studentUids.length === 0) {
        return { success: false, error: "Invalid input for logging." };
    }

    try {
        const logPromises = studentUids.map(uid => {
            return logAvatarEvent(teacherUid, uid, {
                source: 'Teacher Award',
                xp: xp || undefined,
                gold: gold || undefined,
                reason: reason,
            });
        });

        await Promise.all(logPromises);
        return { success: true };
    } catch (error: any) {
        console.error("Error in logBestowRewards:", error);
        return { success: false, error: error.message || "Failed to log rewards." };
    }
}


interface SetStatInput {
  teacherUid: string;
  studentUid: string;
  stat: 'xp' | 'gold' | 'hp' | 'mp' | 'maxHp' | 'maxMp';
  value: number;
}

export async function setStudentStat(input: SetStatInput): Promise<{success: boolean, error?: string}> {
  const { teacherUid, studentUid, stat, value } = input;
   if (!teacherUid || !studentUid || value < 0) {
    return { success: false, error: "Invalid input." };
  }

  const studentRef = doc(db, 'teachers', teacherUid, 'students', studentUid);

  try {
    const [studentSnap, teacherSnap] = await Promise.all([
        getDoc(studentRef),
        getDoc(doc(db, 'teachers', teacherUid))
    ]);
    
    if (!studentSnap.exists()) throw new Error("Student not found.");
    
    const studentData = studentSnap.data() as Student;
    const levelingTable = teacherSnap.exists() ? teacherSnap.data().levelingTable : null;
    const oldValue = studentData[stat] || 0;
    const change = value - oldValue;
    
    let updates: Partial<Student> = { [stat]: Math.max(0, value) };

    if (stat === 'xp') {
      const levelUpdates = handleLevelChange(studentData, value, levelingTable);
      updates = { ...updates, ...levelUpdates };
    } else if (stat === 'hp') {
        updates.hp = Math.max(0, Math.min(studentData.maxHp, value));
    } else if (stat === 'mp') {
        updates.mp = Math.max(0, Math.min(studentData.maxMp, value));
    }
    
    await updateDoc(studentRef, updates);
    
    if (stat === 'xp' || stat === 'gold' || stat === 'hp' || stat === 'mp') {
        const logData: {
            source: LogEventSource;
            xp?: number;
            gold?: number;
            hp?: number;
            mp?: number;
            reason: string;
        } = {
            source: 'Manual Edit',
            reason: `Stat manually set to ${value}.`,
        };

        if (stat === 'xp') logData.xp = change;
        if (stat === 'gold') logData.gold = change;
        if (stat === 'hp') logData.hp = change;
        if (stat === 'mp') logData.mp = change;

        if (change !== 0) {
            await logAvatarEvent(teacherUid, studentUid, logData);
        }
    }

    return { success: true };

  } catch (error: any) {
    console.error("Error in setStudentStat:", error);
    return { success: false, error: error.message || 'Failed to update stat.' };
  }
}

interface ZeroStatInput {
    teacherUid: string;
    studentUids: string[];
}

export async function setGoldToZero(input: ZeroStatInput): Promise<UpdateStatsResponse> {
    const { teacherUid, studentUids } = input;
    if (!teacherUid || studentUids.length === 0) {
        return { success: false, error: 'Invalid input provided.' };
    }
    
    const batch = writeBatch(db);
    const logPromises: Promise<void>[] = [];
    
    for (const uid of studentUids) {
        const studentRef = doc(db, 'teachers', teacherUid, 'students', uid);
        batch.update(studentRef, { gold: 0 });
        
        const logPromise = logAvatarEvent(teacherUid, uid, {
            source: 'Manual Edit',
            reason: "Teacher set all Gold to 0.",
        });
        logPromises.push(logPromise);
    }
    
    try {
        await batch.commit();
        await Promise.all(logPromises);
        return { success: true, studentCount: studentUids.length };
    } catch (error: any) {
        console.error("Error setting gold to zero:", error);
        return { success: false, error: error.message || "Failed to set gold to zero." };
    }
}

export async function setXpToZero(input: ZeroStatInput): Promise<UpdateStatsResponse> {
    const { teacherUid, studentUids } = input;
    if (!teacherUid || studentUids.length === 0) {
        return { success: false, error: 'Invalid input provided.' };
    }

    const batch = writeBatch(db);
    const logPromises: Promise<void>[] = [];
    
    for (const uid of studentUids) {
        const studentRef = doc(db, 'teachers', teacherUid, 'students', uid);
        const studentSnap = await getDoc(studentRef);

        if (studentSnap.exists()) {
            const studentData = studentSnap.data() as Student;
            const baseStats = classData[studentData.class]?.baseStats || { hp: 10, mp: 10 };
            
            batch.update(studentRef, {
                xp: 0,
                level: 1,
                maxHp: baseStats.hp,
                maxMp: baseStats.mp,
                hp: baseStats.hp,
                mp: baseStats.mp,
                unseenLevelUp: false,
            });
            
            const logPromise = logAvatarEvent(teacherUid, uid, {
                source: 'Manual Edit',
                reason: "Teacher reset all XP and stats to Level 1.",
            });
            logPromises.push(logPromise);
        }
    }
    
    try {
        await batch.commit();
        await Promise.all(logPromises);
        return { success: true, studentCount: studentUids.length };
    } catch (error: any) {
        console.error("Error setting XP to zero:", error);
        return { success: false, error: error.message || "Failed to set XP to zero." };
    }
}
