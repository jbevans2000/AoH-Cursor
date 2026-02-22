
'use client';

import { useState, useEffect, Suspense, useMemo } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { doc, getDoc, collection, query, orderBy, getDocs } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, Star, Coins, CheckCircle, XCircle, Trophy, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import type { Student } from '@/lib/data';
import type { DuelQuestion, DuelSettings } from '@/lib/duels';
import { logDuelResult } from '@/ai/flows/log-duel-result';
import Image from 'next/image';
import { getDuelSettings } from '@/lib/duel-settings-client';

interface DuelSummary {
    id: string;
    battleName?: string;
    challengerUid: string;
    opponentUid: string;
    winnerUid?: string;
    loserUid?: string;
    forfeiterUid?: string;
    isDraw?: boolean;
    questions: DuelQuestion[];
    answers: { [uid: string]: number[] };
    createdAt: { seconds: number, nanoseconds: number };
}

function DuelSummaryPageComponent() {
    const router = useRouter();
    const params = useParams();
    const duelId = params.id as string;
    const { toast } = useToast();

    const [user, setUser] = useState<User | null>(null);
    const [teacherUid, setTeacherUid] = useState<string | null>(null);
    const [summary, setSummary] = useState<DuelSummary | null>(null);
    const [challenger, setChallenger] = useState<Student | null>(null);
    const [opponent, setOpponent] = useState<Student | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [duelSettings, setDuelSettings] = useState<DuelSettings | null>(null);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const studentMetaRef = doc(db, 'students', currentUser.uid);
                const studentMetaSnap = await getDoc(studentMetaRef);
                if (studentMetaSnap.exists()) {
                    setTeacherUid(studentMetaSnap.data().teacherUid);
                } else {
                    router.push('/dashboard');
                }
            } else {
                router.push('/');
            }
        });
        return () => unsubscribe();
    }, [router]);

    useEffect(() => {
        if (!user || !teacherUid || !duelId) return;

        const fetchDuelSummary = async () => {
            setIsLoading(true);
            try {
                const duelRef = doc(db, 'teachers', teacherUid, 'duels', duelId);
                const duelSnap = await getDoc(duelRef);

                if (!duelSnap.exists()) {
                    toast({ variant: 'destructive', title: 'Duel not found.' });
                    router.push('/dashboard');
                    return;
                }
                const summaryData = { id: duelSnap.id, ...duelSnap.data() } as DuelSummary;
                setSummary(summaryData);

                const challengerRef = doc(db, 'teachers', teacherUid, 'students', summaryData.challengerUid);
                const opponentRef = doc(db, 'teachers', teacherUid, 'students', summaryData.opponentUid);
                
                const settings = await getDuelSettings(teacherUid);
                setDuelSettings(settings);

                const [challengerSnap, opponentSnap] = await Promise.all([getDoc(challengerRef), getDoc(opponentRef)]);
                if(challengerSnap.exists()) setChallenger(challengerSnap.data() as Student);
                if(opponentSnap.exists()) setOpponent(opponentSnap.data() as Student);
                
            } catch (error) {
                console.error("Error fetching duel summary:", error);
                toast({ variant: 'destructive', title: 'Error loading summary.' });
            } finally {
                setIsLoading(false);
            }
        };

        fetchDuelSummary();
    }, [user, teacherUid, duelId, router, toast]);

    useEffect(() => {
        // This effect runs once to log the duel result.
        // It prevents duplicate logging by using localStorage and only allowing the challenger to log.
        if (!summary || !user || !teacherUid || !duelSettings || !challenger || !opponent) return;
        
        const hasLogged = localStorage.getItem(`duel_${duelId}_logged`);
        if (hasLogged) return;

        // Only the challenger should initiate the log to prevent duplicates.
        if (user.uid !== summary.challengerUid) return;
        
        const logIt = async () => {
            let winner, loser;
            
            const challengerParticipant = {
                uid: challenger.uid,
                name: challenger.characterName,
                xpGained: 0,
                goldGained: 0
            };
            const opponentParticipant = {
                uid: opponent.uid,
                name: opponent.characterName,
                xpGained: 0,
                goldGained: 0,
            };

            if (summary.isDraw) {
                winner = challengerParticipant;
                loser = opponentParticipant;
                winner.xpGained = duelSettings.rewardXp;
                winner.goldGained = duelSettings.rewardGold;
                loser.xpGained = duelSettings.rewardXp; // Full rewards for a draw
                loser.goldGained = duelSettings.rewardGold;
            } else if (summary.winnerUid) {
                if (summary.winnerUid === challenger.uid) {
                    winner = challengerParticipant;
                    loser = opponentParticipant;
                } else {
                    winner = opponentParticipant;
                    loser = challengerParticipant;
                }
                winner.xpGained = duelSettings.rewardXp;
                winner.goldGained = duelSettings.rewardGold;
                
                // Loser gets half rewards, but not if they forfeited
                if (!summary.forfeiterUid) {
                    loser.xpGained = Math.floor(duelSettings.rewardXp / 2);
                    loser.goldGained = Math.floor(duelSettings.rewardGold / 2);
                }
            } else {
                // This could be a forfeit scenario where there is no winner but there is a loser
                if (summary.forfeiterUid === challenger.uid) {
                     winner = opponentParticipant;
                     loser = challengerParticipant;
                } else {
                     winner = challengerParticipant;
                     loser = opponentParticipant;
                }
                 // Winner of a forfeit gets nothing
                 winner.xpGained = 0;
                 winner.goldGained = 0;
                 loser.xpGained = 0;
                 loser.goldGained = 0;
            }

            await logDuelResult({ 
                teacherUid, 
                winner, 
                loser, 
                isDraw: summary.isDraw ?? false 
            });
            localStorage.setItem(`duel_${duelId}_logged`, 'true');
        }

        logIt();

    }, [summary, user, teacherUid, duelId, duelSettings, challenger, opponent]); // Dependencies for the logging effect

    if (isLoading || !summary || !user || !challenger || !opponent || !duelSettings) {
        return <div className="flex h-screen items-center justify-center bg-gray-900"><Loader2 className="h-16 w-16 animate-spin text-primary" /></div>;
    }
    
    const isWinner = user.uid === summary.winnerUid;
    const opponentData = user.uid === challenger.uid ? opponent : challenger;
    
    let title = "The Duel is a Draw!";
    let description = "A hard-fought battle with no victor. No rewards are given for a draw.";
    
    if (summary.forfeiterUid) {
        if (user.uid === summary.forfeiterUid) {
            title = "You have Forfeited!";
            description = `You have forfeited the duel. No rewards are given for a forfeit.`;
        } else {
            title = "Your Opponent has Forfeited!";
            description = `You are victorious! No rewards are given for a forfeit.`;
        }
    } else if (summary.isDraw) {
        title = "A Hard-Fought Draw!";
        description = `Both heroes fought valiantly to a standstill! As a reward for your incredible display of skill, you have both been awarded the full victor's prize: ${duelSettings.rewardXp} XP and ${duelSettings.rewardGold} Gold.`;
    } else if (summary.winnerUid) {
        if (isWinner) {
            title = "You are Victorious!";
            description = `You have proven your knowledge and skill! You have been awarded ${duelSettings.rewardXp} XP and ${duelSettings.rewardGold} Gold.`;
        } else {
            title = "You have been Defeated!";
            const xpReward = Math.floor(duelSettings.rewardXp / 2);
            const goldReward = Math.floor(duelSettings.rewardGold / 2);
            description = `A valiant effort! As a reward for your courage, you have been awarded ${xpReward} XP and ${goldReward} Gold (50% of the victor's prize).`;
        }
    }

    const playerToShow = summary.winnerUid ? (isWinner ? (user.uid === challenger.uid ? challenger : opponent) : opponentData) : (user.uid === challenger.uid ? challenger : opponent);

    return (
        <div className="relative flex min-h-screen flex-col items-center justify-center p-4 text-white overflow-hidden">
            <audio src="https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Battle%20Music%2FVictory%20Theme.mp3?alt=media&token=846c832f-bd29-4ba4-8ad8-680eb8f1689a" autoPlay loop />
            <div
                className="absolute inset-0 -z-10"
                style={{
                    backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2FVictory%20Page.png?alt=media&token=eb9314d1-7673-4987-9fdf-b46186275947')`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                }}
            />
            {playerToShow && (
                <div className="relative w-full flex justify-center items-center h-80">
                     <div className="relative w-80 h-80">
                         <Image src={playerToShow.avatarUrl} alt={playerToShow.characterName} layout="fill" className="object-contain" />
                     </div>
                </div>
            )}
             <div className="relative text-center w-full px-4 mt-8">
                 <div className="bg-black/70 inline-block p-8 rounded-lg">
                    <h2 className="text-5xl font-headline font-bold text-yellow-400 text-shadow-lg">
                        {title}
                    </h2>
                    <p className="text-xl mt-4 text-white/90">{description}</p>
                    <Button className="mt-8" onClick={() => router.push('/dashboard')}>Return to Dashboard</Button>
                </div>
            </div>
             <Card className="relative w-full max-w-2xl mx-auto mt-8 bg-card/80 text-card-foreground">
                <CardHeader>
                    <CardTitle>Duel Report</CardTitle>
                </CardHeader>
                <CardContent>
                    <Accordion type="single" collapsible className="w-full">
                        {summary.questions.map((question, index) => {
                            const userAnswerValue = summary.answers[user.uid]?.[index];
                            const opponentAnswerValue = summary.answers[opponentData.uid]?.[index];
                            const isCorrect = userAnswerValue === 1;

                            return (
                                <AccordionItem key={index} value={`item-${index}`}>
                                    <AccordionTrigger className="text-lg">
                                        <div className="flex justify-between w-full items-center">
                                            <span>Q{index + 1}: {question.text}</span>
                                            {isCorrect ? <CheckCircle className="h-5 w-5 text-green-500" /> : <XCircle className="h-5 w-5 text-red-500" />}
                                        </div>
                                    </AccordionTrigger>
                                    <AccordionContent className="bg-secondary/50 p-4 rounded-md">
                                        <p>You answered: {userAnswerValue !== undefined ? question.answers[summary.answers[user.uid][index]] : "No Answer"}</p>
                                        <p>Opponent answered: {opponentAnswerValue !== undefined ? question.answers[summary.answers[opponentData.uid][index]] : "No Answer"}</p>
                                        <p className="font-bold text-green-600">Correct Answer: {question.answers[question.correctAnswerIndex]}</p>
                                    </AccordionContent>
                                </AccordionItem>
                            );
                        })}
                    </Accordion>
                </CardContent>
             </Card>
        </div>
    );
}


export default function Page() {
    return (
        <Suspense fallback={
            <div className="flex h-screen items-center justify-center bg-gray-900"><Loader2 className="h-16 w-16 animate-spin text-primary" /></div>
        }>
            <DuelSummaryPageComponent />
        </Suspense>
    )
}
