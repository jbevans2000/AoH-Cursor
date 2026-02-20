

'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { onSnapshot, doc, getDoc, collection, query, updateDoc, getDocs, writeBatch, serverTimestamp, setDoc, deleteDoc, arrayUnion, arrayRemove, addDoc, orderBy, increment, where, Timestamp } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Loader2, Download, Timer, HeartCrack, Video, ShieldCheck, Sparkles, Skull, Trash2, VolumeX, Volume1, Volume2 as VolumeIcon, MessageSquareOff, CheckCircle, Maximize } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { RoundResults, type Result } from '@/components/teacher/round-results';
import { downloadCsv } from '@/lib/utils';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { handleLevelChange } from '@/lib/game-mechanics';
import type { Student } from '@/lib/data';
import { logGameEvent } from '@/lib/gamelog';
import { logAvatarEvent } from '@/lib/avatar-log';
import { BattleChatBox } from '@/components/battle/chat-box';
import { BattleDisplay } from '@/components/battle/battle-display';
import { BattleLog } from '@/components/battle/battle-log';
import { useToast } from '@/hooks/use-toast';
import { classPowers, type Power } from '@/lib/powers';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { Dialog, DialogTrigger, DialogContent } from '@/components/ui/dialog';
import Image from 'next/image';

const rollDie = (sides: number) => Math.floor(Math.random() * sides) + 1;

// Fisher-Yates shuffle algorithm
const shuffleArray = <T,>(array: T[]): T[] => {
    const newArray = [...array];
    for (let i = newArray.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [newArray[i], newArray[j]] = [newArray[j], newArray[i]];
    }
    return newArray;
};

interface QueuedPower {
    casterUid: string;
    powerName: 'Wildfire' | 'Chaos Storm' | 'Berserker Strike' | 'Martial Sacrifice';
    damage: number;
}

interface QueuedArcaneRedirect {
    casterUid: string;
    maxTargets: number;
}

interface TargetedEvent {
    targetUid: string;
    message: string;
}

interface RoundEvent {
    studentUid: string;
    message: string;
}

interface VoteState {
    isActive: boolean;
    casterName: string;
    votesFor: string[]; // Votes for "Empower Party"
    votesAgainst: string[]; // Votes for "Damage Boss"
    endsAt: { seconds: number; nanoseconds: number; };
    totalVoters: number;
}

interface LiveBattleState {
  battleId: string | null;
  parentArchiveId: string;
  status: 'WAITING' | 'IN_PROGRESS' | 'ROUND_ENDING' | 'SHOWING_RESULTS' | 'BATTLE_ENDED';
  currentQuestionIndex: number;
  timerEndsAt?: { seconds: number; nanoseconds: number; } | null;
  lastRoundDamage?: number;
  lastRoundBaseDamage?: number;
  lastRoundPowerDamage?: number;
  lastRoundPowersUsed?: string[];
  totalDamage?: number;
  totalBaseDamage?: number;
  totalPowerDamage?: number;
  removedAnswerIndices?: number[];
  powerEventMessage?: string;
  targetedEvent?: TargetedEvent | null;
  roundEvents?: RoundEvent[];
  powerUsersThisRound?: { [key: string]: string[] }; // { studentUid: [powerName, ...] }
  queuedPowers?: QueuedPower[];
  arcaneRedirectCasts?: QueuedArcaneRedirect[]; // New
  fallenPlayerUids?: string[];
  empoweredMages?: { mageUid: string; casterUid: string; }[];
  divineJudgmentUses?: { [studentUid: string]: number };
  voteState?: VoteState | null; 
  sorcerersIntuitionUses?: { [key: string]: number }; // For Sorcerer's Intuition
  solarEmpowermentUses?: { [studentUid: string]: boolean };
  elementalFusionCasts?: { [studentUid: string]: number };
  globalElementalFusionCasts?: number;
  shielded?: { [uid: string]: { roundsRemaining: number; casterName: string; } }; // uid -> shield info
  chaosStormCasts?: { [studentUid: string]: number };
  intercepting?: { [casterUid: string]: string }; // casterUid -> targetUid
  damageShields?: { [uid: string]: number };
  zenShieldCasts?: { [studentUid: string]: number }; // For Zen Shield
  zenShieldWasActiveThisRound?: boolean;
  inspiringStrikeCasts?: { [studentUid: string]: number };
  immuneToRevival?: string[]; // For Martial Sacrifice
  martialSacrificeCasterUid?: string | null; // Tracks if the power has been used
  arcaneSacrificeCasterUid?: string | null; // Tracks if the power has been used
  divineSacrificeCasterUid?: string | null;
  isChatDisabled?: boolean;
  partyDamageBuff?: number; // New field for Divine Judgment buff
}

interface PowerActivation {
    id?: string;
    studentUid: string;
    studentName: string;
    powerName: string;
    powerMpCost: number;
    targets: string[];
    timestamp: any;
    inputValue?: number;
}


interface Question {
  questionText: string;
  answers: string[];
  correctAnswerIndex: number;
  damage: number;
  imageUrl?: string;
}

interface Battle {
    id: string;
    battleName: string;
    questions: Question[];
    videoUrl?: string;
    musicUrl?: string;
}

interface StudentResponse {
    studentUid: string;
    characterName: string;
    answer: string;
    answerIndex: number;
    isCorrect: boolean;
}

interface TeacherData {
    name: string;
    levelingTable?: { [level: number]: number; }
}

interface PowerLogEntry {
    round: number;
    casterName: string;
    powerName: string;
    description: string;
    timestamp: any;
}

function CountdownTimer({ expiryTimestamp }: { expiryTimestamp: Date }) {
    const [timeLeft, setTimeLeft] = useState(Math.max(0, Math.round((expiryTimestamp.getTime() - new Date().getTime()) / 1000)));

    useEffect(() => {
        const interval = setInterval(() => {
            const newTimeLeft = Math.max(0, Math.round((expiryTimestamp.getTime() - new Date().getTime()) / 1000));
            setTimeLeft(newTimeLeft);
        }, 1000);

        return () => clearInterval(interval);
    }, [expiryTimestamp]);

    return (
        <div className="flex flex-col items-center justify-center p-4 rounded-lg bg-yellow-100 dark:bg-yellow-900/80 border border-yellow-300 dark:border-yellow-700">
            <Timer className="h-12 w-12 text-yellow-500 mb-2" />
            <p className="text-4xl font-bold text-yellow-700 dark:text-yellow-300">{timeLeft}</p>
            <p className="text-sm font-medium text-yellow-600 dark:text-yellow-400">Round ending...</p>
        </div>
    );
}

const getYouTubeEmbedUrl = (url: string) => {
    if (!url) return '';
    let videoId = '';
    if (url.includes('youtu.be/')) {
        videoId = url.split('youtu.be/')[1];
    } else if (url.includes('watch?v=')) {
        videoId = url.split('watch?v=')[1];
    }
    const ampersandPosition = videoId.indexOf('&');
    if (ampersandPosition !== -1) {
        videoId = videoId.substring(0, ampersandPosition);
    }
    // Add autoplay and mute for the teacher's view
    return `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1`;
};

function VolumeControl({ audioRef }: { audioRef: React.RefObject<HTMLAudioElement> }) {
    const [volume, setVolume] = useState(0); // Start muted

    const handleVolumeChange = (value: number[]) => {
        const newVolume = value[0];
        setVolume(newVolume);
        if (audioRef.current) {
            audioRef.current.volume = newVolume / 100;
        }
    };
    
    const getVolumeIcon = () => {
        if (volume === 0) return <VolumeX className="h-6 w-6" />;
        if (volume <= 50) return <Volume1 className="h-6 w-6" />;
        return <VolumeIcon className="h-6 w-6" />;
    };

    return (
        <div className="fixed bottom-4 right-4 z-50 w-48 p-4 rounded-lg bg-black/50 backdrop-blur-sm text-white">
            <p className="text-xs text-center mb-1">Volume</p>
            <div className="flex items-center gap-2">
                {getVolumeIcon()}
                <Slider
                    value={[volume]}
                    onValueChange={handleVolumeChange}
                    max={100}
                    step={1}
                />
            </div>
        </div>
    );
}


export default function TeacherLiveBattlePage() {
  const params = useParams();
  const router = useRouter();
  const battleId = params.id as string;
  const { toast } = useToast();

  const [battle, setBattle] = useState<Battle | null>(null);
  const [liveState, setLiveState] = useState<LiveBattleState | null>(null);
  const [roundResults, setRoundResults] = useState<Result[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isEndingRound, setIsEndingRound] = useState(false);
  const [isAdvancing, setIsAdvancing] = useState(false);
  const [isEndingBattle, setIsEndingBattle] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [teacherData, setTeacherData] = useState<TeacherData | null>(null);
  const [teacherUid, setTeacherUid] = useState<string | null>(null);
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
        if (currentUser) {
            setUser(currentUser);
            setTeacherUid(currentUser.uid); // Set teacher UID
            const teacherDoc = await getDoc(doc(db, 'teachers', currentUser.uid));
            if (teacherDoc.exists()) {
                setTeacherData(teacherDoc.data() as TeacherData);
            }
        } else {
            router.push('/teacher/login');
        }
    });
    return () => unsubscribe();
  }, [router]);

  useEffect(() => {
    if (!teacherUid) return;
    const fetchStudents = async () => {
        const studentsRef = collection(db, 'teachers', teacherUid, 'students');
        // Use onSnapshot to listen for real-time updates
        const unsubscribe = onSnapshot(studentsRef, (studentsSnapshot) => {
            setAllStudents(studentsSnapshot.docs.map(doc => ({uid: doc.id, ...doc.data()} as Student)));
        });
        return () => unsubscribe(); // Cleanup listener
    }
    fetchStudents();
  }, [teacherUid]);

  const activeParticipants = allStudents.filter(s => s.inBattle);

  // Fetch the static battle definition once
  useEffect(() => {
    if (!battleId || !teacherUid) return;
    const fetchBattle = async () => {
      const docRef = doc(db, 'teachers', teacherUid, 'bossBattles', battleId);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        setBattle({ id: docSnap.id, ...docSnap.data() } as Battle);
      } else {
        // Handle battle not found
      }
    };
    fetchBattle();
  }, [battleId, teacherUid]);

  // Listen for real-time updates on the live battle state
  useEffect(() => {
    if (!teacherUid) return;
    setIsLoading(true);
    const liveBattleRef = doc(db, 'teachers', teacherUid, 'liveBattles', 'active-battle');
    const unsubscribe = onSnapshot(liveBattleRef, (docSnap) => {
      if (docSnap.exists()) {
        const newState = docSnap.data() as LiveBattleState;
        setLiveState(newState);
      } else {
        router.push('/teacher/battles');
      }
      setIsLoading(false);
    }, (error) => {
      console.error("Error listening for live battle state:", error);
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, [battleId, router, teacherUid]);
  
    // Audio playback effect for teacher
    useEffect(() => {
        const audio = audioRef.current;
        if (!audio || !battle || !battle.musicUrl) return;

        if (liveState?.status === 'IN_PROGRESS' || liveState?.status === 'ROUND_ENDING' || liveState?.status === 'SHOWING_RESULTS') {
            if (audio.src !== battle.musicUrl) {
                audio.src = battle.musicUrl;
            }
            audio.volume = 0; // Start muted
            audio.play().catch(e => console.error("Audio play failed:", e));
        } else {
            audio.pause();
        }
    }, [liveState?.status, battle, battle?.musicUrl]);

  // Real-time listener for current round responses
  useEffect(() => {
      if (!teacherUid || !liveState) {
          return;
      }

      const roundDocRef = doc(db, 'teachers', teacherUid, `liveBattles/active-battle/responses/${liveState.currentQuestionIndex}`);

      const unsubscribe = onSnapshot(roundDocRef, (docSnap) => {
          if (docSnap.exists()) {
              const submittedResponses: StudentResponse[] = docSnap.data().responses || [];
              const results: Result[] = submittedResponses.map(res => ({
                  studentUid: res.studentUid,
                  studentName: res.characterName,
                  answer: res.answer,
                  isCorrect: res.isCorrect,
                  powerUsed: liveState.powerUsersThisRound?.[res.studentUid]?.join(', ') || undefined,
              }));
              setRoundResults(results);
          } else {
              setRoundResults([]); // Reset if document doesn't exist (e.g., new round)
          }
      }, (error) => {
          console.error("Error listening to round responses:", error);
      });

      return () => unsubscribe();
  }, [teacherUid, liveState, liveState?.currentQuestionIndex]);

  const handleEndBattleAndAggregate = async () => {
    if (!liveState || !battle || !teacherUid || !liveState.parentArchiveId) return;
    setIsEndingBattle(true);

    try {
        const liveBattleRef = doc(db, 'teachers', teacherUid, 'liveBattles', 'active-battle');
        const batch = writeBatch(db);
        const parentArchiveRef = doc(db, 'teachers', teacherUid, 'savedBattles', liveState.parentArchiveId);
        
        const finalLiveStateSnap = await getDoc(liveBattleRef);
        if (!finalLiveStateSnap.exists()) throw new Error("Live battle document disappeared before aggregation.");
        const finalLiveState = finalLiveStateSnap.data() as LiveBattleState;
        
        const totalDamageDealt = finalLiveState.totalDamage || 0;
        
        const roundsArchiveRef = collection(db, 'teachers', teacherUid, 'savedBattles', liveState.parentArchiveId, 'rounds');
        const roundsSnap = await getDocs(roundsArchiveRef);
        const battleLogRef = collection(db, 'teachers', teacherUid, 'liveBattles/active-battle/battleLog');
        const battleLogSnap = await getDocs(battleLogRef);

        const rewardsByStudent: { [uid: string]: any } = {};
        const participationCount: { [uid: string]: number } = {};
        const powerUsageCount: { [uid: string]: number } = {};
        const participantUids = new Set<string>();
        
        // Find the names of sacrificers now, while we have the student list.
        const findSacrificerName = (uid: string | null | undefined) => allStudents.find(s => s.uid === uid)?.characterName || null;
        
        const martialSacrificeCasterName = findSacrificerName(finalLiveState.martialSacrificeCasterUid);
        const arcaneSacrificeCasterName = findSacrificerName(finalLiveState.arcaneSacrificeCasterUid);
        const divineSacrificeCasterName = findSacrificerName(finalLiveState.divineSacrificeCasterUid);
        
        const wasMartialSacrificeUsed = !!finalLiveState.martialSacrificeCasterUid;
        const wasArcaneSacrificeUsed = !!finalLiveState.arcaneSacrificeCasterUid;
        const wasDivineSacrificeUsed = !!finalLiveState.divineSacrificeCasterUid;
        const sacrificedPlayerUids = [
            finalLiveState.martialSacrificeCasterUid, 
            finalLiveState.arcaneSacrificeCasterUid,
            finalLiveState.divineSacrificeCasterUid
        ].filter(Boolean) as string[];

        // 1. Tally correct answers and participation from archived rounds
        roundsSnap.docs.forEach(roundDoc => {
            const roundData = roundDoc.data();
            (roundData.responses || []).forEach((res: any) => {
                participantUids.add(res.studentUid);
                if (!participationCount[res.studentUid]) participationCount[res.studentUid] = 0;
                participationCount[res.studentUid]++;

                if (!rewardsByStudent[res.studentUid]) {
                    rewardsByStudent[res.studentUid] = { xp: 0, gold: 0, correctAnswers: 0, powersUsed: 0 };
                }
                if (res.isCorrect) {
                    rewardsByStudent[res.studentUid].correctAnswers++;
                }
            });
        });
        
        // 2. Tally power usage from the battle log
        battleLogSnap.docs.forEach(logDoc => {
            const logData = logDoc.data();
            const caster = allStudents.find(s => s.characterName === logData.casterName);
            if (caster) {
                 if (!powerUsageCount[caster.uid]) powerUsageCount[caster.uid] = 0;
                 powerUsageCount[caster.uid]++;
                 if (rewardsByStudent[caster.uid]) {
                    rewardsByStudent[caster.uid].powersUsed = (rewardsByStudent[caster.uid].powersUsed || 0) + 1;
                 }
            }
        });
        
        const currentlyFallenUids = finalLiveState.fallenPlayerUids || [];

        // 3. Revert Solar Empowerment and get updated student data for level-up calcs
        const studentDocs = await getDocs(collection(db, 'teachers', teacherUid, 'students'));
        const studentDataMap = new Map(studentDocs.docs.map(doc => [doc.id, doc.data() as Student]));
        
        if (finalLiveState.empoweredMages) {
            for (const empowered of finalLiveState.empoweredMages) {
                const casterData = studentDataMap.get(empowered.casterUid);
                const empoweredMageData = studentDataMap.get(empowered.mageUid);
                if (casterData && empoweredMageData) {
                    const buffAmount = Math.ceil((casterData.level || 1) * 0.50);
                    const newMaxHp = empoweredMageData.maxHp - buffAmount;
                    const newHp = Math.min(empoweredMageData.hp, newMaxHp);
                    
                    batch.update(doc(db, 'teachers', teacherUid, 'students', empowered.mageUid), {
                        maxHp: newMaxHp,
                        hp: newHp
                    });
                    
                    // Update local map for immediate use in reward calculation
                    empoweredMageData.maxHp = newMaxHp;
                    empoweredMageData.hp = newHp;
                    studentDataMap.set(empowered.mageUid, empoweredMageData);
                }
            }
        }


        // 4. Calculate final rewards for each participant
        for (const uid of participantUids) {
            const studentRewards = rewardsByStudent[uid];
            
            if (sacrificedPlayerUids.includes(uid) || currentlyFallenUids.includes(uid)) {
                studentRewards.xpGained = 0;
                studentRewards.goldGained = 0;
                studentRewards.breakdown = { hadFullParticipation: false, totalDamageDealt };
                continue; // Skip to next student
            }
            
            const xpFromAnswers = studentRewards.correctAnswers * 10;
            const goldFromAnswers = studentRewards.correctAnswers * 10;
            
            const xpFromPowers = studentRewards.powersUsed * 2;
            const goldFromPowers = studentRewards.powersUsed * 1;

            const xpFromParticipation = 25;
            const goldFromParticipation = 10;
            const xpFromDamageShare = Math.floor(totalDamageDealt * 0.10);

            const hasFullParticipation = true;

            const baseTotalXp = xpFromAnswers + xpFromPowers + xpFromParticipation + xpFromDamageShare;
            const baseTotalGold = goldFromAnswers + goldFromPowers + goldFromParticipation;

            let xpBonus = 0;
            let goldBonus = 0;
            
            if (wasMartialSacrificeUsed) {
                xpBonus += Math.ceil(baseTotalXp * 0.25);
                goldBonus += Math.ceil(baseTotalGold * 0.25);
            }
            if (wasArcaneSacrificeUsed) {
                 xpBonus += Math.ceil(baseTotalXp * 0.25);
            }
             if (wasDivineSacrificeUsed) {
                 xpBonus += Math.ceil(baseTotalXp * 0.25);
            }
            
            studentRewards.xpGained = baseTotalXp + xpBonus;
            studentRewards.goldGained = baseTotalGold + goldBonus;
            
            studentRewards.breakdown = {
                xpFromAnswers, goldFromAnswers,
                xpFromPowers, goldFromPowers,
                xpFromParticipation, goldFromParticipation,
                xpFromDamageShare,
                hadFullParticipation: hasFullParticipation,
                totalDamageDealt,
                martialSacrificeBonus: wasMartialSacrificeUsed,
                arcaneSacrificeBonus: wasArcaneSacrificeUsed,
                divineSacrificeBonus: wasDivineSacrificeUsed,
            };

            const studentData = studentDataMap.get(uid);
             if (studentData && !currentlyFallenUids.includes(uid) && !sacrificedPlayerUids.includes(uid)) {
                 const studentRef = doc(db, 'teachers', teacherUid, 'students', uid);
                 const currentXp = studentData.xp || 0;
                 const newXp = currentXp + studentRewards.xpGained;
                 
                 const updates: Partial<Student> = {
                    xp: newXp,
                    gold: (studentData.gold || 0) + studentRewards.goldGained,
                    ...handleLevelChange(studentData, newXp, teacherData?.levelingTable)
                 };
                 
                 batch.update(studentRef, updates);
                 await logAvatarEvent(teacherUid, uid, {
                    source: 'Boss Battle',
                    xp: studentRewards.xpGained,
                    gold: studentRewards.goldGained,
                    reason: `Completed battle: ${battle.battleName}`,
                 });
             }
        }

        batch.update(parentArchiveRef, {
            status: 'BATTLE_ENDED',
            fallenAtEnd: finalLiveState.fallenPlayerUids || [],
            rewardsByStudent: rewardsByStudent,
            participantUids: Array.from(participantUids),
            totalDamage: finalLiveState.totalDamage || 0,
            totalBaseDamage: finalLiveState.totalBaseDamage || 0,
            totalPowerDamage: finalLiveState.totalPowerDamage || 0,
            martialSacrificeCasterUid: finalLiveState.martialSacrificeCasterUid || null,
            arcaneSacrificeCasterUid: finalLiveState.arcaneSacrificeCasterUid || null,
            divineSacrificeCasterUid: finalLiveState.divineSacrificeCasterUid || null,
            martialSacrificeCasterName,
            arcaneSacrificeCasterName,
            divineSacrificeCasterName,
        });

        
        await batch.commit();

        await updateDoc(liveBattleRef, { status: 'BATTLE_ENDED' });

        await logGameEvent(teacherUid, 'BOSS_BATTLE', `Battle '${battle.battleName}' ended.`);
        router.push(`/teacher/battle/summary/${liveState.parentArchiveId}`);
    } catch (e) {
        console.error("Error ending battle:", e);
        toast({ variant: 'destructive', title: 'Error', description: 'Failed to end battle and aggregate results.' });
        setIsEndingBattle(false);
    }
};


    const calculateAndSetResults = async ({ isDivinationSkip = false }: { isDivinationSkip?: boolean } = {}) => {
        if (!liveState || !battle || !teacherUid || !allStudents.length) return;

        const liveBattleRef = doc(db, 'teachers', teacherUid, 'liveBattles', 'active-battle');
        const batch = writeBatch(db);
        
        const currentLiveSnap = await getDoc(liveBattleRef);
        if (!currentLiveSnap.exists()) return;
        const currentLiveState = currentLiveSnap.data() as LiveBattleState;
        
        const roundEvents: RoundEvent[] = [];
        
        // Decrement any active shields
        const currentShields = currentLiveState.shielded || {};
        const newShields: { [uid: string]: { roundsRemaining: number; casterName: string; } } = {};
        for (const uid in currentShields) {
            const shield = currentShields[uid];
            if (shield.roundsRemaining > 1) {
                newShields[uid] = { ...shield, roundsRemaining: shield.roundsRemaining - 1 };
            }
        }
        batch.update(liveBattleRef, { shielded: newShields });

        const studentMap = new Map(allStudents.map(doc => [doc.uid, doc]));
        const newlyFallenUids: string[] = [];
        
        const studentsInBattle = allStudents.filter(s => s.inBattle);
        const roundResponses = (await getDoc(doc(liveBattleRef, `responses/${liveState.currentQuestionIndex}`))).data()?.responses || [];

        let finalRoundResponses = [...roundResponses];

        // --- PHASE 1: Sorcerer's Intuition ---
        const sorcererCastersThisRound = Object.keys(currentLiveState.powerUsersThisRound || {}).filter(uid => 
            currentLiveState.powerUsersThisRound![uid].includes("Sorcerer’s Intuition")
        );

        if (sorcererCastersThisRound.length > 0) {
            sorcererCastersThisRound.forEach(casterUid => {
                const casterResponseIndex = finalRoundResponses.findIndex(res => res.studentUid === casterUid);
                if (casterResponseIndex > -1) {
                    if (finalRoundResponses[casterResponseIndex].isCorrect === false) {
                        roundEvents.push({
                            studentUid: casterUid,
                            message: "The Oracle's insight corrects your path! Your answer is now correct."
                        });
                    }
                    finalRoundResponses[casterResponseIndex].isCorrect = true;
                }
            });
            
            const incorrectResponders = finalRoundResponses.filter(res => 
                !res.isCorrect && !sorcererCastersThisRound.includes(res.studentUid)
            );
            
            const shuffledIncorrectResponders = incorrectResponders.sort(() => 0.5 - Math.random());
            const targetsToCorrect = shuffledIncorrectResponders.slice(0, 1 * sorcererCastersThisRound.length);

            targetsToCorrect.forEach(target => {
                const targetResponseIndex = finalRoundResponses.findIndex(res => res.studentUid === target.studentUid);
                if (targetResponseIndex > -1) {
                    finalRoundResponses[targetResponseIndex].isCorrect = true;
                    roundEvents.push({
                        studentUid: target.studentUid,
                        message: "The Oracle's insight corrects your path! Your answer is now correct."
                    });
                }
            });
        }
        
        let powerDamage = 0;
        const powersUsedThisRound: string[] = [];
        const battleLogRef = collection(db, 'teachers', teacherUid!, 'liveBattles/active-battle/battleLog');
        let baseDamageFromAnswers = 0;
        
        const interceptors = currentLiveState.intercepting || {};
        for (const interceptorUid in interceptors) {
            const interceptorResponse = finalRoundResponses.find(r => r.studentUid === interceptorUid);
            if (interceptorResponse?.isCorrect) {
                powerDamage += 5;
            }
        }
        
        // --- POWER DAMAGE LOGIC ---
        if (!isDivinationSkip) {
            // Store base damage of successful Wildfires
            const wildfireBaseDamages = new Map<string, number>();

            for (const power of currentLiveState.queuedPowers || []) {
                const casterResponse = finalRoundResponses.find(res => res.studentUid === power.casterUid);
                if (power.powerName === 'Wildfire' && casterResponse?.isCorrect) {
                    wildfireBaseDamages.set(power.casterUid, power.damage);
                    powerDamage += power.damage;
                    powersUsedThisRound.push(`${power.powerName} (${power.damage} dmg)`);
                    batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: casterResponse.characterName, powerName: power.powerName, description: `Dealt ${power.damage} base damage.`, timestamp: serverTimestamp() });
                } else if (power.powerName !== 'Wildfire') {
                     powerDamage += power.damage;
                     powersUsedThisRound.push(`${power.powerName} (${power.damage} dmg)`);
                     batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: casterResponse?.characterName || 'Unknown Hero', powerName: power.powerName, description: `Dealt ${power.damage} damage.`, timestamp: serverTimestamp() });
                } else {
                     batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: casterResponse?.characterName || 'Unknown Hero', powerName: power.powerName, description: 'Fizzled due to incorrect answer.', timestamp: serverTimestamp() });
                }
            }

            // --- ARCANE REDIRECT LOGIC ---
            if (currentLiveState.arcaneRedirectCasts && currentLiveState.arcaneRedirectCasts.length > 0) {
                const successfulWildfireCasters = Array.from(wildfireBaseDamages.keys());

                for (const redirect of currentLiveState.arcaneRedirectCasts) {
                    const potentialTargets = successfulWildfireCasters.filter(mageUid => mageUid !== redirect.casterUid);
                    const targetsToEmpower = shuffleArray(potentialTargets).slice(0, redirect.maxTargets);
                    
                    let empoweredCount = 0;
                    for (const targetUid of targetsToEmpower) {
                        const baseDamage = wildfireBaseDamages.get(targetUid);
                        if (baseDamage) {
                            powerDamage += baseDamage; // Additive doubling
                            empoweredCount++;
                            const casterName = studentMap.get(redirect.casterUid)?.characterName || 'A Guardian';
                            const targetName = studentMap.get(targetUid)?.characterName || 'a Mage';
                             batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName, powerName: 'Arcane Redirect', description: `Doubled ${targetName}'s Wildfire damage by ${baseDamage}.`, timestamp: serverTimestamp() });
                        }
                    }
                    if (empoweredCount > 0) {
                        const cost = empoweredCount * 15;
                        const guardianRef = doc(db, 'teachers', teacherUid!, 'students', redirect.casterUid);
                        batch.update(guardianRef, { mp: increment(-cost) });
                    }
                }
            }
            
        } else {
             powerDamage = liveState.lastRoundPowerDamage || 0;
             powersUsedThisRound.push(...(liveState.lastRoundPowersUsed || []));
        }

        const studentDamageShields = { ...(currentLiveState.damageShields || {}) };

        if (!isDivinationSkip) {
            const currentQuestion = battle.questions[liveState.currentQuestionIndex];
            const damageOnIncorrect = currentQuestion.damage || 0;
            const damageToTakeByStudent: { [uid: string]: number } = {};

            if (damageOnIncorrect > 0) {
                 for (const student of studentsInBattle) {
                     const studentResponse = finalRoundResponses.find(res => res.studentUid === student.uid);
                     if (!studentResponse || !studentResponse.isCorrect) {
                        damageToTakeByStudent[student.uid] = (damageToTakeByStudent[student.uid] || 0) + damageOnIncorrect;
                     }
                 }
            }
            
             for(const student of studentsInBattle) {
                const guardianUid = student.guardedBy;
                if (guardianUid && damageToTakeByStudent[student.uid] > 0) {
                    const guardianName = studentMap.get(guardianUid)?.characterName || 'A Guardian';
                    const damageRedirected = damageToTakeByStudent[student.uid];
                    
                    const powerUsed = currentLiveState.intercepting?.[guardianUid] ? 'intercepted the enemy\'s attack on' : 'Guard protected';
                    const message = powerUsed === 'Guard protected'
                        ? `Your Guard protected ${student.characterName}! You took ${damageRedirected} additional damage on your ally's behalf!`
                        : `You intercepted the enemy's attack on ${student.characterName}! You took ${damageRedirected} damage on their behalf!`;

                    roundEvents.push({ studentUid: student.uid, message: `${guardianName} protected you from ${damageRedirected} damage!` });
                    roundEvents.push({ studentUid: guardianUid, message: message });
                    
                    damageToTakeByStudent[guardianUid] = (damageToTakeByStudent[guardianUid] || 0) + damageRedirected;
                    
                    delete damageToTakeByStudent[student.uid];
                }
            }


            for (const studentUid in damageToTakeByStudent) {
                const student = studentMap.get(studentUid);
                if(!student) continue;

                let damageToApply = damageToTakeByStudent[studentUid];
                const isShielded = newShields[student.uid]?.roundsRemaining > 0 || currentLiveState.shielded?.[student.uid]?.roundsRemaining > 0;
                
                if (isShielded) {
                     const casterName = (newShields[student.uid] || currentLiveState.shielded?.[student.uid])?.casterName || "An ally";
                     roundEvents.push({ studentUid: student.uid, message: `Your shield from ${casterName} absorbed all damage!` });
                     continue; 
                }
                
                if (studentDamageShields[student.uid] && studentDamageShields[student.uid] > 0) {
                    const shieldAmount = studentDamageShields[student.uid];
                    roundEvents.push({ studentUid: student.uid, message: `Your Absorb shield negated some damage!` });
                    if (damageToApply <= shieldAmount) {
                        studentDamageShields[student.uid] -= damageToApply;
                        damageToApply = 0;
                    } else {
                        damageToApply -= shieldAmount;
                        delete studentDamageShields[student.uid];
                    }
                }

                if (damageToApply > 0) {
                    const studentRef = doc(db, 'teachers', teacherUid!, 'students', student.uid);
                    const newHp = Math.max(0, student.hp - damageToApply);
                    batch.update(studentRef, { hp: newHp });
                    if (newHp === 0 && !liveState.fallenPlayerUids?.includes(student.uid)) {
                        newlyFallenUids.push(student.uid);
                    }
                }
            }
        }
        
        const damageBuff = currentLiveState.partyDamageBuff || 0;
        finalRoundResponses.forEach(res => {
            if (res.isCorrect) {
                baseDamageFromAnswers += (1 + damageBuff);
            }
        });
        
        const elementalFusionCasters = new Set<string>();
        if(currentLiveState.powerUsersThisRound) {
            for (const studentUid in currentLiveState.powerUsersThisRound) {
                if (currentLiveState.powerUsersThisRound[studentUid].includes('Elemental Fusion')) {
                    elementalFusionCasters.add(studentUid);
                }
            }
        }
        const inspiringStrikeCasters = new Set<string>();
        if(currentLiveState.powerUsersThisRound) {
            for (const studentUid in currentLiveState.powerUsersThisRound) {
                if (currentLiveState.powerUsersThisRound[studentUid].includes('Inspiring Strike')) {
                    inspiringStrikeCasters.add(studentUid);
                }
            }
        }
        
        if (elementalFusionCasters.size > 0) {
            const bonusDamage = powerDamage * 2; 
            powerDamage += bonusDamage;
            powersUsedThisRound.push(`Elemental Fusion (x3 Power Dmg)`);
        }
        if (inspiringStrikeCasters.size > 0) {
            const bonusDamage = powerDamage * 2; 
            powerDamage += bonusDamage;
            powersUsedThisRound.push(`Inspiring Strike (x3 Power Dmg)`);
        }

        // --- ZEN SHIELD SHATTER LOGIC ---
        if (currentLiveState.zenShieldWasActiveThisRound) {
            const activePlayerCount = studentsInBattle.filter(s => s.hp > 0).length;
            const incorrectCount = finalRoundResponses.filter(r => !r.isCorrect).length;
            if (activePlayerCount > 0 && (incorrectCount / activePlayerCount) > 0.25) {
                const casterUid = Object.keys(currentLiveState.zenShieldCasts || {})[0];
                const caster = studentMap.get(casterUid);
                if (caster) {
                    const shatterDamage = (Math.floor(Math.random() * 6) + 1) + (Math.floor(Math.random() * 6) + 1) + (Math.floor(Math.random() * 6) + 1) + (caster.level || 1);
                    powerDamage += shatterDamage;
                    batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: caster.characterName, powerName: 'Zen Shield (Shatter)', description: `Dealt ${shatterDamage} damage.`, timestamp: serverTimestamp() });
                }
            }
        }

        const totalDamageThisRound = baseDamageFromAnswers + powerDamage;

        const updatePayload: Partial<LiveBattleState> = {
            status: 'SHOWING_RESULTS',
            timerEndsAt: null,
            lastRoundDamage: totalDamageThisRound,
            lastRoundBaseDamage: baseDamageFromAnswers,
            lastRoundPowerDamage: powerDamage,
            lastRoundPowersUsed: powersUsedThisRound,
            totalDamage: (currentLiveState.totalDamage || 0) + totalDamageThisRound,
            totalBaseDamage: (currentLiveState.totalBaseDamage || 0) + baseDamageFromAnswers,
            totalPowerDamage: (currentLiveState.totalPowerDamage || 0) + powerDamage,
            voteState: null,
            damageShields: studentDamageShields,
            roundEvents: roundEvents,
            arcaneRedirectCasts: [], // Clear casts for the next round
            zenShieldWasActiveThisRound: false, // Reset the flag
        };

        if (newlyFallenUids.length > 0) {
            updatePayload.fallenPlayerUids = arrayUnion(...newlyFallenUids);
        }

        batch.update(liveBattleRef, updatePayload);
        await batch.commit();

        const updatedLiveSnap = await getDoc(liveBattleRef);
        if (updatedLiveSnap.exists() && liveState.parentArchiveId) {
             const stateToSave = {
                ...updatedLiveSnap.data(),
                responses: finalRoundResponses
             };

            const archiveRoundRef = doc(db, 'teachers', teacherUid, 'savedBattles', liveState.parentArchiveId, 'rounds', String(liveState.currentQuestionIndex));
            await setDoc(archiveRoundRef, stateToSave);
        }
    };

  // Effect for Divine Judgment vote resolution
  useEffect(() => {
    if (!liveState?.voteState?.isActive || !liveState?.voteState?.endsAt || !teacherUid) return;

    const expiryDate = new Date(liveState.voteState.endsAt.seconds * 1000);
    const now = new Date();
    const timeUntilExpiry = expiryDate.getTime() - now.getTime();
    const liveBattleRef = doc(db, 'teachers', teacherUid, 'liveBattles', 'active-battle');

    const timer = setTimeout(async () => {
        const battleSnap = await getDoc(liveBattleRef);
        if (!battleSnap.exists()) return;
        const currentLiveState = battleSnap.data() as LiveBattleState;
        const currentVoteState = currentLiveState.voteState as VoteState;
        if (!currentVoteState.isActive) return;

        const caster = allStudents.find(s => s.characterName === currentVoteState.casterName);

        let empowerVotes = currentVoteState.votesFor.length;
        let damageVotes = currentVoteState.votesAgainst.length;
        let outcome: 'empower' | 'damage';

        if (empowerVotes > damageVotes) {
            outcome = 'empower';
        } else if (damageVotes > empowerVotes) {
            outcome = 'damage';
        } else {
            outcome = Math.random() < 0.5 ? 'empower' : 'damage'; // Random on tie
        }

        const batch = writeBatch(db);
        const battleLogRef = collection(db, 'teachers', teacherUid, 'liveBattles/active-battle/battleLog');
        
        let updates: { [key: string]: any } = { voteState: null };


        if (outcome === 'empower') {
            updates.partyDamageBuff = increment(2);
            batch.set(doc(battleLogRef), {
                round: currentLiveState.currentQuestionIndex + 1,
                casterName: caster?.characterName || 'A Healer',
                powerName: 'Divine Judgment (Empower)',
                description: "Granted party a +2 base damage buff for the rest of the battle.",
                timestamp: serverTimestamp()
            });
        } else { // Damage
            let totalDamage = 0;
            for (let i = 0; i < 4; i++) {
                totalDamage += Math.floor(Math.random() * 20) + 1;
            }
            totalDamage += (caster?.level || 1);
            
            updates.totalDamage = increment(totalDamage);
            updates.totalPowerDamage = increment(totalDamage);
            updates.lastRoundPowerDamage = increment(totalDamage);

            batch.set(doc(battleLogRef), {
                round: currentLiveState.currentQuestionIndex + 1,
                casterName: caster?.characterName || 'A Healer',
                powerName: 'Divine Judgment (Damage)',
                description: `Dealt ${totalDamage} direct damage.`,
                timestamp: serverTimestamp()
            });
        }
        
        batch.update(liveBattleRef, updates);
        await batch.commit();
    }, timeUntilExpiry > 0 ? timeUntilExpiry : 0);

    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveState?.voteState, teacherUid, allStudents]);

  // Power Activation Listener
  useEffect(() => {
    if (!liveState || !battle || !teacherUid || (liveState.status !== 'IN_PROGRESS' && liveState.status !== 'ROUND_ENDING')) return;
    
    const liveBattleRef = doc(db, 'teachers', teacherUid, 'liveBattles', 'active-battle');
    const powerActivationsRef = collection(db, 'teachers', teacherUid, 'liveBattles/active-battle/powerActivations');
    const q = query(powerActivationsRef);

    const unsubscribe = onSnapshot(q, (snapshot) => {
        snapshot.docChanges().forEach(async (change) => {
            if (change.type === 'added') {
                const activation = { id: change.doc.id, ...change.doc.data() } as PowerActivation;
                const battleLogRef = collection(db, 'teachers', teacherUid!, 'liveBattles/active-battle/battleLog');

                const studentRef = doc(db, 'teachers', teacherUid!, 'students', activation.studentUid);
                const battleDoc = await getDoc(liveBattleRef);
                const studentDoc = await getDoc(studentRef);

                if (!battleDoc.exists() || !studentDoc.exists()) return;
                const battleData = battleDoc.data() as LiveBattleState;
                const studentData = studentDoc.data() as Student;

                if (studentData.mp < activation.powerMpCost) return;
                if ((battleData.powerUsersThisRound?.[activation.studentUid] || []).length > 0) return;

                const batch = writeBatch(db);

                if (activation.powerName === 'Arcane Redirect') {
                    const newRedirect: QueuedArcaneRedirect = { casterUid: activation.studentUid, maxTargets: activation.inputValue || 0 };
                    batch.update(liveBattleRef, { arcaneRedirectCasts: arrayUnion(newRedirect) });
                    batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: `Pledged to empower up to ${activation.inputValue} Mages.`, timestamp: serverTimestamp() });
                } else if (activation.powerName === 'Nature’s Guidance') {
                    const baseChance = 0.20;
                    const levelBonus = (studentData.level || 1) * 0.01;
                    const successChance = baseChance + levelBonus;
                    const roll = Math.random();

                    if (roll <= successChance) {
                        const currentQuestion = battle!.questions[battleData!.currentQuestionIndex];
                        const incorrectAnswerIndices = currentQuestion.answers.map((_, i) => i).filter(i => i !== currentQuestion.correctAnswerIndex);
                        const removableIndices = incorrectAnswerIndices.filter(i => !(battleData!.removedAnswerIndices || []).includes(i));
                        if (removableIndices.length > 0) {
                            const indexToRemove = removableIndices[Math.floor(Math.random() * removableIndices.length)];
                            batch.update(liveBattleRef, {
                                removedAnswerIndices: arrayUnion(indexToRemove),
                            });
                            batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: 'Removed one incorrect answer.', timestamp: serverTimestamp() });
                        }
                    } else {
                        batch.update(liveBattleRef, {
                            targetedEvent: { targetUid: activation.studentUid, message: "Your plea to nature went unanswered!" }
                        });
                        batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: 'Fizzled and had no effect.', timestamp: serverTimestamp() });
                    }
                } else if (activation.powerName === 'Absorb') {
                    const hpToConvert = activation.inputValue || 0;
                    if (hpToConvert > 0 && hpToConvert < studentData.hp) {
                        const mpGained = Math.floor(hpToConvert / 2);
                        const newHp = studentData.hp - hpToConvert;
                        const newMp = Math.min(studentData.maxMp, studentData.mp + mpGained);
                        batch.update(studentRef, { hp: newHp, mp: newMp });
                        batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: `Converted ${hpToConvert} HP into ${mpGained} MP.`, timestamp: serverTimestamp() });
                        batch.update(liveBattleRef, { targetedEvent: { targetUid: activation.studentUid, message: `You converted ${hpToConvert} HP into ${mpGained} MP!` } });
                    }
                } else if (activation.powerName === 'Martial Sacrifice') {
                    if (battleData.martialSacrificeCasterUid) {
                        batch.update(liveBattleRef, { targetedEvent: { targetUid: activation.studentUid, message: `${allStudents.find(s => s.uid === battleData.martialSacrificeCasterUid)?.characterName || 'A hero'} has already sacrificed themself for the glory of the group! Don't let it be in vain!` } });
                    } else {
                        const roll1 = Math.floor(Math.random() * 20) + 1;
                        const roll2 = Math.floor(Math.random() * 20) + 1;
                        const damage = roll1 + roll2 + (studentData.level || 1);
                        const newQueuedPower: QueuedPower = { casterUid: activation.studentUid, powerName: 'Martial Sacrifice', damage: damage };
                        
                        batch.update(liveBattleRef, {
                            queuedPowers: arrayUnion(newQueuedPower),
                            martialSacrificeCasterUid: activation.studentUid,
                            immuneToRevival: arrayUnion(activation.studentUid),
                            fallenPlayerUids: arrayUnion(activation.studentUid),
                            targetedEvent: { targetUid: activation.studentUid, message: "You brace yourself for the ultimate sacrifice. Your vision fades as you pour your life force into a final, heroic strike for the sake of your allies!"}
                        });
                        batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: 'Made the ultimate sacrifice to empower their allies.', timestamp: serverTimestamp() });
                        batch.update(studentRef, { hp: 0, mp: 0 });
                    }
                } else if (activation.powerName === 'Arcane Sacrifice') {
                    if (battleData.arcaneSacrificeCasterUid) {
                        batch.update(liveBattleRef, { targetedEvent: { targetUid: activation.studentUid, message: `${allStudents.find(s => s.uid === battleData.arcaneSacrificeCasterUid)?.characterName || 'A mage'} has already sacrificed themself for the glory of the group! Don't let their sacrifice be in vain!` } });
                    } else {
                        const livingStudents = allStudents.filter(s => s.inBattle && s.hp > 0 && s.uid !== activation.studentUid);
                        for (const student of livingStudents) {
                            const targetRef = doc(db, 'teachers', teacherUid!, 'students', student.uid);
                            const newMaxMp = student.maxMp + 5;
                            const newMp = Math.min(newMaxMp, student.mp + 15);
                            batch.update(targetRef, { maxMp: newMaxMp, mp: newMp });
                        }

                        batch.update(liveBattleRef, {
                            arcaneSacrificeCasterUid: activation.studentUid,
                            immuneToRevival: arrayUnion(activation.studentUid),
                            fallenPlayerUids: arrayUnion(activation.studentUid),
                            targetedEvent: { targetUid: activation.studentUid, message: "You pull upon the leylines, letting an overwhelming surge of arcane energy flow through you and into your allies before your vision fades to black."}
                        });
                        batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: 'Made the Arcane Sacrifice to empower their allies.', timestamp: serverTimestamp() });
                        batch.update(studentRef, { hp: 0, mp: 0 });
                    }
                } else if (activation.powerName === 'Divine Sacrifice') {
                    if (battleData.divineSacrificeCasterUid) {
                        batch.update(liveBattleRef, { targetedEvent: { targetUid: activation.studentUid, message: `${allStudents.find(s => s.uid === battleData.divineSacrificeCasterUid)?.characterName || 'A Healer'} has already sacrificed themselves for the glory of the group! Don't let their sacrifice be in vain!` } });
                    } else {
                        const livingStudents = allStudents.filter(s => s.inBattle && s.hp > 0 && s.uid !== activation.studentUid);
                        for (const student of livingStudents) {
                            const targetRef = doc(db, 'teachers', teacherUid!, 'students', student.uid);
                            const newMaxHp = student.maxHp + 5;
                            const newHp = Math.min(newMaxHp, student.hp + 15);
                            batch.update(targetRef, { maxHp: newMaxHp, hp: newHp });
                        }

                        batch.update(liveBattleRef, {
                            divineSacrificeCasterUid: activation.studentUid,
                            immuneToRevival: arrayUnion(activation.studentUid),
                            fallenPlayerUids: arrayUnion(activation.studentUid),
                            targetedEvent: { targetUid: activation.studentUid, message: "You channel all of your life's energy into a final, selfless act, sending a wave of pure vitality to your allies as your spirit departs the battlefield." }
                        });
                        batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: 'Made the Divine Sacrifice to empower their allies.', timestamp: serverTimestamp() });
                        batch.update(studentRef, { hp: 0, mp: 0 });
                    }
                } else if (activation.powerName === 'Wildfire') {
                    const roll1 = Math.floor(Math.random() * 6) + 1;
                    const roll2 = Math.floor(Math.random() * 6) + 1;
                    const damage = roll1 + roll2 + (studentData.level || 1);
                    const newQueuedPower: QueuedPower = { casterUid: activation.studentUid, powerName: 'Wildfire', damage: damage };
                    batch.update(liveBattleRef, { queuedPowers: arrayUnion(newQueuedPower) });
                } else if (activation.powerName === 'Berserker Strike') {
                    const roll = Math.floor(Math.random() * 20) + 1;
                    if (roll >= 6) {
                        const damage = roll + (studentData.level || 1);
                        const newQueuedPower: QueuedPower = { casterUid: activation.studentUid, powerName: 'Berserker Strike', damage: damage };
                        batch.update(liveBattleRef, { queuedPowers: arrayUnion(newQueuedPower), targetedEvent: { targetUid: activation.studentUid, message: `You charge into the fray in a berserker rage, and strike the enemy for ${damage} damage!` } });
                        batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: `Dealt ${damage} damage.`, timestamp: serverTimestamp() });
                    } else {
                        const selfDamage = studentData.level || 1;
                        const newHp = Math.max(0, studentData.hp - selfDamage);
                        batch.update(studentRef, { hp: newHp });
                        if (newHp === 0 && !(battleData.fallenPlayerUids || []).includes(activation.studentUid)) {
                            batch.update(liveBattleRef, { fallenPlayerUids: arrayUnion(activation.studentUid) });
                        }
                        batch.update(liveBattleRef, { targetedEvent: { targetUid: activation.studentUid, message: `You charge in to the fray with reckless abandon and pay the price, taking ${selfDamage} damage from the enemy!` } });
                        batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: `Took ${selfDamage} self-inflicted damage.`, timestamp: serverTimestamp() });
                    }
                } else if (activation.powerName === 'Chaos Storm') {
                    const casts = battleData.chaosStormCasts?.[activation.studentUid] || 0;
                    if (casts >= 2) {
                        batch.update(liveBattleRef, { targetedEvent: { targetUid: activation.studentUid, message: "You are too exhausted to control the forces of Chaos! Choose another power!" } });
                    } else {
                        const damage = Array.from({ length: 10 }, () => Math.floor(Math.random() * 6) + 1).reduce((a, b) => a + b, 0) + (studentData.level || 1);
                        const newQueuedPower: QueuedPower = { casterUid: activation.studentUid, powerName: 'Chaos Storm', damage };
                        batch.update(liveBattleRef, { 
                            queuedPowers: arrayUnion(newQueuedPower),
                            [`chaosStormCasts.${activation.studentUid}`]: increment(1), 
                        });
                        batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: `Queued Chaos Storm to deal ${damage} damage.`, timestamp: serverTimestamp() });
                    }
                } else if (activation.powerName === 'Enduring Spirit') {
                    if (!activation.targets || activation.targets.length === 0) return;
                    const targetUid = activation.targets[0];
                    const targetRef = doc(db, 'teachers', teacherUid!, 'students', targetUid);
                    const targetSnap = await getDoc(targetRef);
                    if (targetSnap.exists() && targetSnap.data().hp <= 0 && !(battleData.immuneToRevival || []).includes(targetUid)) {
                        const targetData = targetSnap.data() as Student;
                        const healAmount = Math.ceil(targetData.maxHp * 0.1);
                        batch.update(targetRef, { hp: healAmount });
                        batch.update(liveBattleRef, { fallenPlayerUids: arrayRemove(targetUid), targetedEvent: { targetUid: targetUid, message: `${studentData.characterName} has brought you back from the brink! Get back into the fight!` } });
                        batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: `Revived ${targetData.characterName}.`, timestamp: serverTimestamp() });
                    } else if (targetSnap.exists()) {
                        const message = (battleData.immuneToRevival || []).includes(targetUid) ? "This hero's sacrifice is absolute. They cannot be revived." : `${targetSnap.data().characterName} has already been restored! Choose another power.`;
                        const targetedEvent: TargetedEvent = { targetUid: activation.studentUid, message: message };
                        await updateDoc(liveBattleRef, { targetedEvent: targetedEvent });
                        setTimeout(async () => { await updateDoc(liveBattleRef, { targetedEvent: null }); }, 5000);
                        return;
                    }
                } else if (activation.powerName === 'Lesser Heal') {
                    if (!activation.targets || activation.targets.length === 0) return;
                    const powerDef = classPowers.Healer.find(p => p.name === 'Lesser Heal');
                    const maxTargets = powerDef?.targetCount || 1;
                    const totalHeal = rollDie(6) + rollDie(6) + (studentData.level || 1);
                    const healPerTarget = Math.ceil(totalHeal / maxTargets);
                    const targetNames: string[] = [];
                    for (const targetUid of activation.targets) {
                        const targetRef = doc(db, 'teachers', teacherUid!, 'students', targetUid);
                        const targetDoc = await getDoc(targetRef);
                        if (targetDoc.exists()) {
                            const targetData = targetDoc.data() as Student;
                            targetNames.push(targetData.characterName);
                            const newHp = Math.min(targetData.maxHp, targetData.hp + healPerTarget);
                            batch.update(targetRef, { hp: newHp });
                        }
                    }
                    const logDescription = `Healed ${targetNames.join(', ')} for up to ${healPerTarget} HP each.`;
                    batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: logDescription, timestamp: serverTimestamp() });
                } else if (activation.powerName === 'Focused Restoration') {
                    if (!activation.targets || activation.targets.length !== 1) return;
                    const targetUid = activation.targets[0];
                    const targetRef = doc(db, 'teachers', teacherUid!, 'students', targetUid);
                    const targetSnap = await getDoc(targetRef);
                    if (targetSnap.exists()) {
                        const targetData = targetSnap.data() as Student;
                        const roll1 = Math.floor(Math.random() * 8) + 1;
                        const roll2 = Math.floor(Math.random() * 8) + 1;
                        const roll3 = Math.floor(Math.random() * 8) + 1;
                        const healAmount = roll1 + roll2 + roll3 + (studentData.level || 1);
                        const newHp = Math.min(targetData.maxHp, targetData.hp + healAmount);
                        batch.update(targetRef, { hp: newHp });
                        batch.update(liveBattleRef, { targetedEvent: { targetUid: targetUid, message: `${activation.studentName} has healed you. Your body and spirit have been renewed!` } });
                        batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: `Healed ${targetData.characterName} for ${healAmount} HP.`, timestamp: serverTimestamp() });
                    }
                } else if (activation.powerName === 'Solar Empowerment') {
                    if (!activation.targets || activation.targets.length === 0 || battleData.solarEmpowermentUses?.[activation.studentUid]) return;
                    
                    const boostAmount = Math.ceil((studentData.level || 1) * 0.50);
                    const targetNames: string[] = [];
                    const empoweredMagesPayload = activation.targets.map(targetUid => {
                        const targetData = allStudents.find(s => s.uid === targetUid);
                        if(targetData) targetNames.push(targetData.characterName);
                        const targetRef = doc(db, 'teachers', teacherUid!, 'students', targetUid);
                        batch.update(targetRef, { hp: increment(boostAmount), maxHp: increment(boostAmount) });
                        return { mageUid: targetUid, casterUid: activation.studentUid };
                    });
                    
                    batch.update(liveBattleRef, { 
                        empoweredMages: arrayUnion(...empoweredMagesPayload),
                        [`solarEmpowermentUses.${activation.studentUid}`]: true, 
                    });
                    batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: `Empowered ${targetNames.join(', ')}.`, timestamp: serverTimestamp() });

                } else if (activation.powerName === 'Divine Judgment') {
                    const individualCasts = battleData.divineJudgmentUses?.[activation.studentUid] || 0;
                    const totalCasts = Object.values(battleData.divineJudgmentUses || {}).reduce((a, b) => a + b, 0);
                    if (individualCasts >= 1) {
                        batch.update(liveBattleRef, { targetedEvent: { targetUid: activation.studentUid, message: "You have already called upon the divine this battle." } });
                    } else if (totalCasts >= 3) {
                        batch.update(liveBattleRef, { targetedEvent: { targetUid: activation.studentUid, message: "The Divine Realm will no longer answer for the rest of this battle!" } });
                    } else if (battleData.status === 'ROUND_ENDING') {
                        batch.update(liveBattleRef, { targetedEvent: { targetUid: activation.studentUid, message: "It is too late to cast this power! The round is ending!" } });
                    } else {
                        const activePlayers = allStudents.filter(s => s.inBattle && s.hp > 0);
                        const voteEndsAt = new Date(Date.now() + 15000);
                        batch.update(liveBattleRef, { [`divineJudgmentUses.${activation.studentUid}`]: increment(1), voteState: { isActive: true, casterName: activation.studentName, votesFor: [], votesAgainst: [], endsAt: voteEndsAt, totalVoters: activePlayers.length } });
                    }
                } else if (activation.powerName === 'Regeneration Field') {
                    const healAmount = Math.ceil((studentData.level || 1) * 0.25);
                    const targetsToHeal = allStudents.filter(s => s.hp > 0 && s.hp < s.maxHp);
                    for (const target of targetsToHeal) {
                        const targetRef = doc(db, 'teachers', teacherUid!, 'students', target.uid);
                        const newHp = Math.min(target.maxHp, target.hp + healAmount);
                        batch.update(targetRef, { hp: newHp });
                    }
                    batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: `Healed all allies for up to ${healAmount} HP.`, timestamp: serverTimestamp() });
                } else if (activation.powerName === 'Psionic Aura') {
                    if (!activation.targets || activation.targets.length === 0) return;
                    const powerDef = classPowers.Mage.find(p => p.name === 'Psionic Aura');
                    const maxTargets = powerDef?.targetCount || 1;
                    const roll = Math.floor(Math.random() * 6) + 1;
                    const totalRestore = roll + (studentData.level || 1);
                    const restorePerTarget = Math.ceil(totalRestore / maxTargets);
                    const targetNames = [];
                    for (const targetUid of activation.targets) {
                        const targetRef = doc(db, 'teachers', teacherUid!, 'students', targetUid);
                        const targetDoc = await getDoc(targetRef);
                        if (targetDoc.exists()) {
                            const targetData = targetDoc.data() as Student;
                            targetNames.push(targetData.characterName);
                            const newMp = Math.min(targetData.maxMp, targetData.mp + restorePerTarget);
                            batch.update(targetRef, { mp: newMp });
                            batch.update(liveBattleRef, { targetedEvent: { targetUid: targetUid, message: `${studentData.characterName} has renewed your arcane energies!` } });
                        }
                    }
                    const logDescription = `Restored MP to ${targetNames.join(', ')}.`;
                    batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: logDescription, timestamp: serverTimestamp() });
                } else if (activation.powerName === 'Sorcerer’s Intuition') {
                    const uses = battleData.sorcerersIntuitionUses?.[activation.studentUid] || 0;
                    if (uses >= 3) {
                        batch.update(liveBattleRef, { targetedEvent: { targetUid: activation.studentUid, message: `The Psychic winds will no longer answer your call.` } });
                    } else {
                        batch.update(liveBattleRef, { [`sorcerersIntuitionUses.${activation.studentUid}`]: increment(1), targetedEvent: { targetUid: activation.studentUid, message: `You cast Sorcerer’s Intuition! Your strike will partially land even if you get the wrong answer!` } });
                        batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: `Guaranteed base damage.`, timestamp: serverTimestamp() });
                    }
                } else if (activation.powerName === 'Psychic Flare') {
                    if (!activation.targets || activation.targets.length !== 1) return;
                    const targetUid = activation.targets[0];
                    const targetRef = doc(db, 'teachers', teacherUid!, 'students', targetUid);
                    const targetSnap = await getDoc(targetRef);
                    if (targetSnap.exists()) {
                        const targetData = targetSnap.data() as Student;
                        const actualCost = Math.max(20, Math.floor(studentData.mp * 0.5));
                        
                        if (studentData.mp < actualCost) return; // Final check

                        if (targetData.mp >= targetData.maxMp * 0.5) {
                            batch.update(liveBattleRef, { targetedEvent: { targetUid: activation.studentUid, message: `Your spell fizzled! ${targetData.characterName}'s magic was already potent enough. Your power was not consumed.` } });
                            await batch.commit();
                            const activationDocRef = doc(db, `${liveBattleRef.path}/powerActivations`, activation.id!);
                            await deleteDoc(activationDocRef); 
                            setTimeout(async () => { await updateDoc(liveBattleRef, { targetedEvent: null }); }, 5000);
                            return;
                        }
                        
                        batch.update(studentRef, { mp: increment(-actualCost) }); // Deduct dynamic cost
                        batch.update(targetRef, { mp: targetData.maxMp });
                        batch.update(liveBattleRef, { targetedEvent: { targetUid: targetUid, message: `${activation.studentName} has restored your magic points to their maximum value!` } });
                        batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: `Restored ${targetData.characterName} to full MP.`, timestamp: serverTimestamp() });
                    }
                } else if (activation.powerName === 'Elemental Fusion') {
                    const personalCasts = battleData.elementalFusionCasts?.[activation.studentUid] || 0;
                    const globalCasts = battleData.globalElementalFusionCasts || 0;
                    if (personalCasts >= 2) {
                        batch.update(liveBattleRef, { targetedEvent: { targetUid: activation.studentUid, message: "You have exhausted your connection to the elements. Choose a different power." } });
                    } else if (globalCasts >= 6) {
                        batch.update(liveBattleRef, { targetedEvent: { targetUid: activation.studentUid, message: "The Elemental energies of the area have been drained! Choose a different power!" } });
                    } else {
                        batch.update(liveBattleRef, { [`elementalFusionCasts.${activation.studentUid}`]: increment(1), globalElementalFusionCasts: increment(1), targetedEvent: { targetUid: activation.studentUid, message: "You have cast Elemental Fusion! The attacks of your allies FLARE with Primordial Knowledge!" } });
                        batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: `Tripled the party's power damage for the round.`, timestamp: serverTimestamp() });
                    }
                } else if (activation.powerName === 'Inspiring Strike') {
                    const casts = battleData.inspiringStrikeCasts?.[studentData.uid] || 0;
                    if (casts >= 2) {
                        batch.update(liveBattleRef, { targetedEvent: { targetUid: activation.studentUid, message: "Your voice is hoarse! You cannot inspire again this battle." } });
                    } else {
                        batch.update(liveBattleRef, { [`inspiringStrikeCasts.${activation.studentUid}`]: increment(1), targetedEvent: { targetUid: activation.studentUid, message: "Your inspiring shout fills your allies with courage, tripling the power of their attacks!" } });
                        batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: `Tripled the party's power damage for the round.`, timestamp: serverTimestamp() });
                    }
                } else if (activation.powerName === 'Arcane Shield') {
                    if (!activation.targets || activation.targets.length === 0) return;
                    const targetNames: string[] = [];
                    for (const targetUid of activation.targets) {
                       const targetData = allStudents.find(s => s.uid === targetUid);
                       if (targetData) {
                          targetNames.push(targetData.characterName);
                          batch.update(liveBattleRef, { [`shielded.${targetUid}`]: { roundsRemaining: 2, casterName: activation.studentName } });
                       }
                    }
                    batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: `Shielded ${targetNames.join(', ')} for 2 rounds.`, timestamp: serverTimestamp() });
                } else if (activation.powerName === 'Guard') {
                    if (!activation.targets || activation.targets.length === 0) return;
                    const targetNames: string[] = [];
                    for (const targetUid of activation.targets) {
                        const targetRef = doc(db, 'teachers', teacherUid!, 'students', targetUid);
                        const targetDoc = await getDoc(targetRef);
                        if (targetDoc.exists()) {
                            targetNames.push(targetDoc.data().characterName);
                            batch.update(targetRef, { guardedBy: activation.studentUid });
                        }
                    }
                    batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: `Protected ${targetNames.join(', ')}.`, timestamp: serverTimestamp() });
                } else if (activation.powerName === 'Intercept') {
                    const eligibleTargets = allStudents.filter(s => s.inBattle && s.hp > 0 && s.uid !== activation.studentUid && !s.guardedBy);
                    if (eligibleTargets.length > 0) {
                        const target = eligibleTargets[Math.floor(Math.random() * eligibleTargets.length)];
                        const targetRef = doc(db, 'teachers', teacherUid!, 'students', target.uid);
                        batch.update(targetRef, { guardedBy: activation.studentUid });
                        batch.update(liveBattleRef, { 
                            intercepting: { [activation.studentUid]: target.uid }
                        });
                        batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: `Intercepting for ${target.characterName}.`, timestamp: serverTimestamp() });
                    }
                } else if (activation.powerName === 'Zen Shield') {
                    const casts = battleData.zenShieldCasts?.[activation.studentUid] || 0;
                    if (casts >= 1) {
                        batch.update(liveBattleRef, { targetedEvent: { targetUid: activation.studentUid, message: "You have already achieved Zen this battle. The power cannot be used again." } });
                    } else {
                        const activePlayers = allStudents.filter(s => s.inBattle && s.hp > 0);
                        const updates: { [key: string]: any } = { 
                            [`zenShieldCasts.${activation.studentUid}`]: increment(1), 
                            zenShieldWasActiveThisRound: true,
                            targetedEvent: { targetUid: activation.studentUid, message: "You create a shield of pure focus around your allies, protecting them from harm." } 
                        };
                        activePlayers.forEach(player => { updates[`shielded.${player.uid}`] = { roundsRemaining: 1, casterName: activation.studentName }; });
                        batch.update(liveBattleRef, updates);
                        batch.set(doc(battleLogRef), { round: liveState.currentQuestionIndex + 1, casterName: activation.studentName, powerName: activation.powerName, description: `Shielded all active party members for 1 round.`, timestamp: serverTimestamp() });
                    }
                }
                if (activation.powerName !== 'Sorcerer’s Intuition' || (battleData.sorcerersIntuitionUses?.[activation.studentUid] || 0) < 3) {
                    if (activation.powerName !== 'Psychic Flare' && activation.powerName !== 'Arcane Redirect') {
                       batch.update(studentRef, { mp: increment(-activation.powerMpCost) });
                    }
                    batch.update(liveBattleRef, { [`powerUsersThisRound.${activation.studentUid}`]: arrayUnion(activation.powerName) });
                }

                await batch.commit();
                setTimeout(async () => { await updateDoc(liveBattleRef, { powerEventMessage: '' }); }, 5000);
                const activationDocRef = doc(db, `${liveBattleRef.path}/powerActivations`, activation.id!);
                await deleteDoc(activationDocRef);
            }
        });
    });
    return () => unsubscribe();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveState?.status, liveState?.currentQuestionIndex, battle, teacherUid, allStudents]);

  // Effect to handle timer expiration
  useEffect(() => {
      if (liveState?.status !== 'ROUND_ENDING' || !liveState.timerEndsAt) return;

      const expiryDate = new Date(liveState.timerEndsAt.seconds * 1000);
      const now = new Date();
      const timeUntilExpiry = expiryDate.getTime() - now.getTime();

      const timer = setTimeout(() => {
          calculateAndSetResults({});
      }, timeUntilExpiry > 0 ? timeUntilExpiry : 0);

      return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveState?.status, liveState?.timerEndsAt]);

  const handleStartFirstQuestion = async () => {
    if(!teacherUid || !battle) return;

    const initiallyFallenUids = allStudents
        .filter(s => s.inBattle && s.hp <= 0)
        .map(s => s.uid);

    const liveBattleRef = doc(db, 'teachers', teacherUid, 'liveBattles', 'active-battle');
    await updateDoc(liveBattleRef, {
        status: 'IN_PROGRESS',
        currentQuestionIndex: 0,
        totalDamage: 0,
        totalBaseDamage: 0,
        totalPowerDamage: 0,
        fallenAtEnd: initiallyFallenUids,
        empoweredMages: [],
        divineJudgmentUses: {},
        sorcerersIntuitionUses: {},
        solarEmpowermentUses: {},
        elementalFusionCasts: {},
        globalElementalFusionCasts: 0,
        inspiringStrikeCasts: {},
        voteState: null,
        shielded: {},
        damageShields: {},
        chaosStormCasts: {},
        intercepting: {},
        zenShieldCasts: {},
        zenShieldWasActiveThisRound: false,
        immuneToRevival: [],
        martialSacrificeCasterUid: null,
        arcaneSacrificeCasterUid: null,
        divineSacrificeCasterUid: null,
        isChatDisabled: false,
        partyDamageBuff: 0,
    });
    await logGameEvent(teacherUid, 'BOSS_BATTLE', `Round 1 of '${battle.battleName}' has started.`);
  };

  const handleEndRound = async () => {
    if (!battle || liveState === null || isEndingRound || !teacherUid) return;

    setIsEndingRound(true);

    try {
        const liveBattleRef = doc(db, 'teachers', teacherUid, 'liveBattles', 'active-battle');
        const timerEndsAt = new Date(Date.now() + 10000);
        await updateDoc(liveBattleRef, {
            status: 'ROUND_ENDING',
            timerEndsAt: timerEndsAt,
        });
    } catch (error) {
        console.error("Error starting round end timer:", error);
    } finally {
        setIsEndingRound(false);
    }
  };

  const handleNextQuestion = async () => {
    if (!battle || liveState === null || !teacherUid || liveState.currentQuestionIndex >= battle.questions.length - 1) return;

    setIsAdvancing(true);

    setRoundResults([]);
    try {
        const batch = writeBatch(db);

        const studentCollectionRef = collection(db, 'teachers', teacherUid, 'students');
        const studentsSnapshot = await getDocs(studentCollectionRef);
        studentsSnapshot.forEach(studentDoc => {
            if (studentDoc.data().guardedBy) {
                batch.update(studentDoc.ref, { guardedBy: null });
            }
        });
        
        const prevRoundDocRef = doc(db, 'teachers', teacherUid, `liveBattles/active-battle/responses/${liveState.currentQuestionIndex}`);
        batch.delete(prevRoundDocRef);

        const liveBattleRef = doc(db, 'teachers', teacherUid, 'liveBattles', 'active-battle');
        const nextQuestionIndex = liveState.currentQuestionIndex + 1;
        batch.update(liveBattleRef, {
            status: 'IN_PROGRESS',
            currentQuestionIndex: nextQuestionIndex,
            timerEndsAt: null,
            lastRoundDamage: 0,
            lastRoundBaseDamage: 0,
            lastRoundPowerDamage: 0,
            lastRoundPowersUsed: [],
            removedAnswerIndices: [],
            powerEventMessage: '',
            targetedEvent: null,
            powerUsersThisRound: {},
            queuedPowers: [],
            roundEvents: [],
            intercepting: {},
            damageShields: {},
            arcaneRedirectCasts: [],
            zenShieldWasActiveThisRound: false,
        });

        await batch.commit();

        await logGameEvent(teacherUid, 'BOSS_BATTLE', `Round ${nextQuestionIndex + 1} of '${battle.battleName}' has started.`);
    } catch (error) {
        console.error("Error advancing to next question:", error);
    } finally {
        setIsAdvancing(false);
    }
  };

  const handleExport = () => {
    if (!battle || roundResults.length === 0 || !liveState) return;
    const questionText = battle.questions[liveState.currentQuestionIndex].questionText;
    const headers = ['Student Name', 'Answer', 'Correct'];
    const data = roundResults.map(r => [r.studentName, r.answer, r.isCorrect ? 'Yes' : 'No']);
    downloadCsv(data, headers, `battle_results_q${liveState.currentQuestionIndex + 1}.csv`);
  };

  const handleClearChat = async () => {
    if (!teacherUid || !battleId) return;

    const messagesRef = collection(db, 'teachers', teacherUid, `liveBattles/active-battle/messages`);
    try {
        const querySnapshot = await getDocs(messagesRef);
        if (querySnapshot.empty) {
            toast({ title: "Chat is already empty." });
            return;
        }
        const batch = writeBatch(db);
        querySnapshot.docs.forEach(doc => {
            batch.delete(doc.ref);
        });
        await batch.commit();
        toast({ title: "Chat Cleared", description: "All messages have been removed from the war council." });
    } catch (error) {
        console.error("Error clearing chat:", error);
        toast({ variant: "destructive", title: "Error", description: "Could not clear the chat." });
    }
  };
  
  const handleToggleChat = async () => {
    if (!teacherUid || !liveState) return;
    const liveBattleRef = doc(db, 'teachers', teacherUid, 'liveBattles', 'active-battle');
    const newChatStatus = !(liveState.isChatDisabled ?? false);
    try {
        await updateDoc(liveBattleRef, { isChatDisabled: newChatStatus });
        toast({
            title: 'Chat Updated',
            description: `Chat has been ${newChatStatus ? 'disabled' : 'enabled'}.`
        });
    } catch (error) {
        console.error("Error toggling chat:", error);
        toast({ variant: 'destructive', title: 'Error', description: 'Could not update chat status.' });
    }
  };


  if (isLoading || !battle || !liveState || !user || !teacherData) {
    return (
        <>
            <TeacherHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-4xl mx-auto space-y-4">
                    <Skeleton className="h-10 w-1/3" />
                    <Skeleton className="w-full h-64" />
                    <Skeleton className="w-full h-32" />
                </div>
            </main>
        </>
    );
  }

  const isWaitingToStart = liveState.status === 'WAITING';
  const isRoundInProgress = liveState.status === 'IN_PROGRESS' || liveState.status === 'ROUND_ENDING';
  const isRoundEndingStatus = liveState.status === 'ROUND_ENDING';
  const areResultsShowing = liveState.status === 'SHOWING_RESULTS';
  const isLastQuestion = liveState.currentQuestionIndex >= battle.questions.length - 1;
  const expiryTimestamp = liveState.timerEndsAt ? new Date(liveState.timerEndsAt.seconds * 1000) : null;
  const videoSrc = battle.videoUrl ? getYouTubeEmbedUrl(battle.videoUrl) : '';
  const currentQuestion = battle.questions[liveState.currentQuestionIndex];


  return (
    <div
        className="relative flex min-h-screen w-full flex-col"
    >
        <audio ref={audioRef} loop />
        <div
            className="absolute inset-0 -z-10 bg-black/50"
            style={{
                backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2Fenvato-labs-ai-0228de24-54d4-47df-9ff6-6184afb3ad3d.jpg?alt=media&token=a005d161-a938-4096-8b7f-fec4388c36a8')`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundAttachment: 'fixed',
            }}
        />
         <div className="absolute inset-0 -z-10 bg-black/60" />
      <TeacherHeader />
      <main className="flex-1 p-4 md:p-6 lg:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 max-w-7xl mx-auto">
            <div className="lg:col-span-2 space-y-6">
                <Card className="bg-card/60 backdrop-blur-sm">
                    <CardHeader>
                        <CardTitle className="text-3xl">{battle.battleName}</CardTitle>
                        <CardDescription>Live Battle Control Panel</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-6">
                        <div>
                            <p>Status: <span className="font-bold text-primary">{liveState.status.replace('_', ' ')}</span></p>
                            <p>Current Question: <span className="font-bold">{liveState.currentQuestionIndex + 1} / {battle.questions.length}</span></p>
                            <p>Total Damage Dealt So Far: <span className="font-bold text-red-500">{liveState.totalDamage || 0}</span></p>
                        </div>

                        {isWaitingToStart && videoSrc && (
                            <div className="p-4 border rounded-lg space-y-2">
                                <h3 className="font-semibold text-lg flex items-center gap-2"><Video className="w-5 h-5"/> Intro Video Preview</h3>
                                <div className="w-full aspect-video">
                                    <iframe
                                        className="w-full h-full rounded-lg shadow-lg border"
                                        src={videoSrc}
                                        title="YouTube video player"
                                        frameBorder="0"
                                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                        allowFullScreen
                                    ></iframe>
                                </div>
                            </div>
                        )}
                        
                        {isRoundInProgress && currentQuestion && (
                            <Card className="bg-background/70">
                                <CardHeader>
                                    <CardTitle>Current Question</CardTitle>
                                </CardHeader>
                                <CardContent>
                                    {currentQuestion.imageUrl && (
                                        <Dialog>
                                            <DialogTrigger asChild>
                                                <div className="mb-4 relative group cursor-pointer w-fit mx-auto">
                                                    <Image src={currentQuestion.imageUrl} alt="Question" width={200} height={100} className="rounded-md object-contain border" />
                                                    <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                                        <Maximize className="h-8 w-8 text-white" />
                                                    </div>
                                                </div>
                                            </DialogTrigger>
                                            <DialogContent className="max-w-4xl h-auto">
                                                <Image src={currentQuestion.imageUrl} alt="Question enlarged" width={800} height={600} className="w-full h-auto object-contain rounded-md" />
                                            </DialogContent>
                                        </Dialog>
                                    )}
                                    <p className="text-xl font-semibold mb-4">{currentQuestion.questionText}</p>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                        {currentQuestion.answers.map((answer, index) => (
                                            <div key={index} className={cn(
                                                "p-2 border rounded-md flex items-center gap-2",
                                                index === currentQuestion.correctAnswerIndex ? "bg-green-100 dark:bg-green-900/50 border-green-500" : "bg-secondary"
                                            )}>
                                                {index === currentQuestion.correctAnswerIndex && <CheckCircle className="h-5 w-5 text-green-600" />}
                                                <p>{answer}</p>
                                            </div>
                                        ))}
                                    </div>
                                </CardContent>
                            </Card>
                        )}

                        <div className="p-4 border rounded-lg">
                            <h3 className="font-semibold text-lg mb-2">Controls</h3>
                            <div className="flex flex-wrap items-center gap-4">
                                {isWaitingToStart && (
                                    <Button onClick={handleStartFirstQuestion} size="lg">Start First Question</Button>
                                )}
                                <Button onClick={handleEndRound} disabled={!isRoundInProgress || isRoundEndingStatus}>
                                    {isEndingRound ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                    End Round
                                </Button>
                                <Button onClick={handleNextQuestion} disabled={!areResultsShowing || isLastQuestion || isAdvancing}>
                                    {isAdvancing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                    Next Question
                                </Button>
                                 <AlertDialog>
                                    <AlertDialogTrigger asChild>
                                        <Button variant="outline" className="text-destructive border-destructive hover:bg-destructive/10 hover:text-destructive">
                                            <Trash2 className="mr-2 h-4 w-4" /> Clear Chat
                                        </Button>
                                    </AlertDialogTrigger>
                                    <AlertDialogContent>
                                    <AlertDialogHeader>
                                        <AlertDialogTitle>Clear the Chat Log?</AlertDialogTitle>
                                        <AlertDialogDescription>
                                        This will permanently delete all messages from the chat for this battle session. This cannot be undone.
                                        </AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                                        <AlertDialogAction onClick={handleClearChat}>Yes, Clear Chat</AlertDialogAction>
                                    </AlertDialogFooter>
                                    </AlertDialogContent>
                                </AlertDialog>
                                <Button variant="destructive" onClick={handleEndBattleAndAggregate} disabled={isEndingBattle || isAdvancing || isEndingRound}>
                                    {isEndingBattle ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                    End Battle
                                </Button>
                                 <div className="flex items-center space-x-2">
                                    <Switch id="disable-chat" checked={liveState.isChatDisabled ?? false} onCheckedChange={handleToggleChat} />
                                    <Label htmlFor="disable-chat" className="flex items-center gap-1 cursor-pointer">
                                        <MessageSquareOff className="w-4 h-4"/>
                                        Disable Chat
                                    </Label>
                                </div>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {isWaitingToStart && (
                    <Card className="bg-card/60 backdrop-blur-sm">
                        <CardHeader>
                            <CardTitle>Waiting for Students</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <p className="text-muted-foreground">Students can now join the pre-battle waiting room by clicking "Ready for Battle" on their dashboards. When you are ready, click "Start First Question" to begin.</p>
                        </CardContent>
                    </Card>
                )}

                 <Card className="bg-card/60 backdrop-blur-sm">
                    <CardHeader className="flex flex-row items-center justify-between">
                        <div>
                            <CardTitle>Round Results</CardTitle>
                            <CardDescription>Live view of student answers for the current round.</CardDescription>
                        </div>
                         <Button onClick={handleExport} variant="outline" size="sm" disabled={roundResults.length === 0}>
                            <Download className="mr-2 h-4 w-4" />
                            Export to CSV
                        </Button>
                    </CardHeader>
                    <CardContent>
                        {isRoundEndingStatus && expiryTimestamp && <CountdownTimer expiryTimestamp={expiryTimestamp} />}
                        <RoundResults results={roundResults} />
                         {(areResultsShowing && liveState.lastRoundDamage !== undefined) && (
                            <div className="mt-4 p-4 rounded-md bg-sky-900/70 border border-sky-700 text-sky-200 flex flex-col gap-4">
                                <div className="flex items-center justify-center gap-4 text-center">
                                    <div className="flex-1">
                                        <p className="text-sm font-bold uppercase text-sky-300">Base Damage</p>
                                        <p className="text-2xl font-bold">{liveState.lastRoundBaseDamage || 0}</p>
                                    </div>
                                    <div className="text-2xl font-bold">+</div>
                                    <div className="flex-1">
                                        <p className="text-sm font-bold uppercase text-sky-300">Power Damage</p>
                                        <p className="text-2xl font-bold">{liveState.lastRoundPowerDamage || 0}</p>
                                    </div>
                                    <div className="text-2xl font-bold">=</div>
                                    <div className="flex-1">
                                        <p className="text-sm font-bold uppercase text-sky-300">Total Damage</p>
                                        <p className="text-3xl font-extrabold text-white">{liveState.lastRoundDamage || 0}</p>
                                    </div>
                                </div>
                                {(liveState.lastRoundPowersUsed && liveState.lastRoundPowersUsed.length > 0) && (
                                     <div className="border-t border-sky-600 pt-2 mt-2">
                                        <h4 className="font-semibold text-center text-sky-200">Powers Used This Round:</h4>
                                        <ul className="text-center text-sm text-sky-100">
                                            {liveState.lastRoundPowersUsed.map((power, index) => <li key={index}>{power}</li>)}
                                        </ul>
                                     </div>
                                )}
                            </div>
                         )}
                    </CardContent>
                </Card>
            </div>
             <div className="lg:col-span-1 flex flex-col gap-6 max-h-[90vh]">
                <BattleDisplay students={activeParticipants} partyDamageBuff={liveState.partyDamageBuff} />
                {liveState.battleId && <BattleLog teacherUid={teacherUid} />}
                <div className="flex-grow min-h-0">
                    <BattleChatBox
                        isTeacher={true}
                        userName={teacherData?.name || 'Guild Leader'}
                        teacherUid={teacherUid || ''}
                        battleId={'active-battle'}
                        isChatDisabled={liveState.isChatDisabled ?? false}
                    />
                </div>
            </div>
        </div>
      </main>
      {battle.musicUrl && <VolumeControl audioRef={audioRef} />}
    </div>
  );
}

```
- src/hooks/use-auth.tsx:
```tsx

'use client';

import { useEffect, useState, createContext, useContext, ReactNode } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, db } from '@/lib/firebase';
import { useRouter } from 'next/navigation';
import { doc, getDoc } from 'firebase/firestore';

interface AuthContextType {
    user: User | null;
    isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
    const [user, setUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (user) => {
            setUser(user);
            setIsLoading(false);
        });

        return () => unsubscribe();
    }, []);

    return (
        <AuthContext.Provider value={{ user, isLoading }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};

// Hook to protect routes
export function useRequireAuth(redirectUrl = '/login') {
    const { user, isLoading } = useAuth();
    const router = useRouter();

    useEffect(() => {
        if (!isLoading && !user) {
            router.push(redirectUrl);
        }
    }, [user, isLoading, router, redirectUrl]);

    return { user, isLoading };
}

```
- src/hooks/use-firestore.ts:
```tsx
import { useState, useEffect } from 'react';
import {
  collection,
  onSnapshot,
  query,
  orderBy,
  doc,
  where,
  Query,
  DocumentData,
  collectionGroup,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';

export function useCollection<T>(collectionName: string) {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = query(collection(db, collectionName));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setData(snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as unknown as T)));
      setLoading(false);
    });

    return () => unsubscribe();
  }, [collectionName]);

  return { data, loading };
}

export function useDoc<T>(collectionName: string, docId: string) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!docId) {
        setLoading(false);
        setData(null);
        return;
    };
    
    const docRef = doc(db, collectionName, docId);
    const unsubscribe = onSnapshot(docRef, (doc) => {
      if (doc.exists()) {
        setData({ id: doc.id, ...doc.data() } as unknown as T);
      } else {
        setData(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [collectionName, docId]);

  return { data, loading };
}

// A more generic hook that can handle queries
export function useQuery<T>(q: Query<DocumentData> | null) {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!q) {
      setData([]);
      setLoading(false);
      return;
    }

    const unsubscribe = onSnapshot(q, (snapshot) => {
      setData(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as unknown as T)));
      setLoading(false);
    }, (error) => {
      console.error("Error with useQuery:", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [q]); // Re-run effect if the query object changes

  return { data, loading };
}

export function useCollectionGroup<T>(collectionName: string) {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = query(collectionGroup(db, collectionName));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setData(snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as unknown as T)));
      setLoading(false);
    });

    return () => unsubscribe();
  }, [collectionName]);

  return { data, loading };
}
```
- src/middleware.ts:
```ts

import { NextResponse, type NextRequest } from 'next/server';
import { getGlobalSettings } from './ai/flows/manage-settings';

export async function middleware(request: NextRequest) {
    const { isMaintenanceModeOn, maintenanceWhitelist } = await getGlobalSettings();

    if (isMaintenanceModeOn) {
        const { geo, ip } = request;
        const country = geo?.country || 'Unknown';
        const city = geo?.city || 'Unknown';
        const region = geo?.region || 'Unknown';
        
        const isWhitelisted = (maintenanceWhitelist || []).includes(ip || '');

        if (!isWhitelisted && !request.nextUrl.pathname.startsWith('/maintenance')) {
            console.log(`Maintenance Mode: Blocking request from ${ip} (${city}, ${region}, ${country})`);
            return NextResponse.rewrite(new URL('/maintenance', request.url));
        }
    }

    return NextResponse.next();
}

export const config = {
    // Matcher excluding static files and API routes
    matcher: [
        '/((?!api|_next/static|_next/image|assets|favicon.ico|sw.js).*)',
    ],
};

```
- tsconfig.ts:
```ts

import type {Config} from 'tailwindcss';

export default {
  darkMode: ['class'],
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-lora)', 'sans-serif'],
        headline: ['var(--font-cinzel)', 'serif'],
      },
      colors: {
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        chart: {
          '1': 'hsl(var(--chart-1))',
          '2': 'hsl(var(--chart-2))',
          '3': 'hsl(var(--chart-3))',
          '4': 'hsl(var(--chart-4))',
          '5': 'hsl(var(--chart-5))',
        },
        sidebar: {
          DEFAULT: 'hsl(var(--sidebar-background))',
          foreground: 'hsl(var(--sidebar-foreground))',
          primary: 'hsl(var(--sidebar-primary))',
          'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
          accent: 'hsl(var(--sidebar-accent))',
          'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
          border: 'hsl(var(--sidebar-border))',
          ring: 'hsl(var(--sidebar-ring))',
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      keyframes: {
        'accordion-down': {
          from: {
            height: '0',
          },
          to: {
            height: 'var(--radix-accordion-content-height)',
          },
        },
        'accordion-up': {
          from: {
            height: 'var(--radix-accordion-content-height)',
          },
          to: {
            height: '0',
          },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
} satisfies Config;

```
- next-env.d.ts:
```ts
/// <reference types="next" />
/// <reference types="next/image-types/global" />

// NOTE: This file should not be edited
// see https://nextjs.org/docs/basic-features/typescript for more information.

```Of course. I will update the attack buff icon in the `battle-display.tsx` component to only appear when the `partyDamageBuff` is greater than zero, ensuring the "0" value is no longer displayed.

Here are the changes to resolve the issue.

<changes>
  <description>This change updates the `battle-display.tsx` component to conditionally render the attack buff icon (`Swords`) and its tooltip. The icon will now only be displayed if `partyDamageBuff` is a positive number, preventing the "0" from appearing when the buff is not active.</description>
  <change>
    <file>src/components/battle/battle-display.tsx</file>
    <content><![CDATA[

'use client';

import type { Student } from '@/lib/data';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Heart, Shield, Wand2, Skull, Swords } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Progress } from '@/components/ui/progress';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { ScrollArea } from '../ui/scroll-area';

interface BattleDisplayProps {
    students: Student[];
    partyDamageBuff?: number;
}

const classStyles = {
    Guardian: 'border-amber-500 bg-amber-500/10',
    Healer: 'border-green-500 bg-green-500/10',
    Mage: 'border-blue-500 bg-blue-500/10',
    '': 'border-gray-500 bg-gray-500/10',
};

const classIcons = {
    Guardian: <Shield className="h-5 w-5 text-amber-500" />,
    Healer: <Heart className="h-5 w-5 text-green-500" />,
    Mage: <Wand2 className="h-5 w-5 text-blue-500" />,
    '': null
}

export function BattleDisplay({ students, partyDamageBuff }: BattleDisplayProps) {
    
    const sortedStudents = [...students].sort((a, b) => a.characterName.localeCompare(b.characterName));
    
    return (
        <TooltipProvider>
            <Card className="bg-card/60 backdrop-blur-sm flex flex-col max-h-[40vh]">
                <CardHeader>
                    <CardTitle>Battle Display</CardTitle>
                    <CardDescription>Your party's status.</CardDescription>
                </CardHeader>
                <CardContent className="flex-grow overflow-hidden">
                    <ScrollArea className="h-full pr-4">
                            <div className="space-y-3">
                                {sortedStudents.map(student => {
                                    const isFallen = student.hp <= 0;
                                    const hpPercentage = isFallen ? 0 : (student.hp / student.maxHp) * 100;
                                    const mpPercentage = isFallen ? 0 : (student.mp / student.maxMp) * 100;
                                    const isShielded = student.shielded && student.shielded.roundsRemaining > 0;
                                    const isGuarded = !!student.guardedBy;
                                    const guardian = isGuarded ? students.find(s => s.uid === student.guardedBy) : null;

                                    return (
                                        <Tooltip key={student.uid} delayDuration={100}>
                                            <TooltipTrigger asChild>
                                                <div className={cn(
                                                    "p-2 border-l-4 rounded-md", 
                                                    classStyles[student.class] || classStyles[''],
                                                    isFallen && "opacity-50"
                                                )}>
                                                    <div className="flex justify-between items-center text-sm font-bold">
                                                        <div className="flex items-center gap-1.5">
                                                            {isFallen ? <Skull className="h-5 w-5 text-gray-500" /> : classIcons[student.class]}
                                                            <span>{student.characterName}</span>
                                                            <div className={cn("flex items-center", !partyDamageBuff || partyDamageBuff <= 0 ? "hidden" : "")}>
                                                                <Tooltip>
                                                                    <TooltipTrigger>
                                                                        <div className='flex items-center gap-1'>
                                                                            <Swords className="h-4 w-4 text-yellow-400" />
                                                                            <span className="font-bold text-yellow-400">
                                                                                +{partyDamageBuff}
                                                                            </span>
                                                                        </div>
                                                                    </TooltipTrigger>
                                                                    <TooltipContent>
                                                                        <p>You have been empowered with a +{partyDamageBuff} base attack damage!</p>
                                                                    </TooltipContent>
                                                                </Tooltip>
                                                            </div>
                                                            {isShielded && (
                                                                <Tooltip>
                                                                    <TooltipTrigger asChild>
                                                                        <span className="cursor-help"><Shield className="h-4 w-4 text-sky-400" /></span>
                                                                    </TooltipTrigger>
                                                                    <TooltipContent>
                                                                        <p>Protected by {student.shielded?.casterName}'s Arcane Shield.</p>
                                                                    </TooltipContent>
                                                                </Tooltip>
                                                            )}
                                                            {isGuarded && (
                                                                <Tooltip>
                                                                    <TooltipTrigger asChild>
                                                                        <span className="cursor-help"><Shield className="h-4 w-4 text-amber-600" /></span>
                                                                    </TooltipTrigger>
                                                                    <TooltipContent>
                                                                        <p>Protected by {guardian?.characterName || 'a Guardian'}.</p>
                                                                    </TooltipContent>
                                                                </Tooltip>
                                                            )}
                                                        </div>
                                                        {isFallen && <span className="text-xs font-bold text-destructive">FALLEN</span>}
                                                    </div>
                                                    <div className="mt-1 space-y-1">
                                                        <div className="flex items-center gap-2 text-xs">
                                                            <span className="w-6 font-semibold text-red-500">HP:</span>
                                                            <Progress value={hpPercentage} className="h-2 flex-grow" />
                                                        </div>
                                                        <div className="flex items-center gap-2 text-xs">
                                                            <span className="w-6 font-semibold text-blue-500">MP:</span>
                                                            <Progress value={mpPercentage} className="h-2 flex-grow" />
                                                        </div>
                                                    </div>
                                                </div>
                                            </TooltipTrigger>
                                            <TooltipContent side="right">
                                                <p>HP: {student.hp} / {student.maxHp}</p>
                                                <p>MP: {student.mp} / {student.maxMp}</p>
                                            </TooltipContent>
                                        </Tooltip>
                                    )
                                })}
                            </div>
                    </ScrollArea>
                </CardContent>
            </Card>
        </TooltipProvider>
    );
}
