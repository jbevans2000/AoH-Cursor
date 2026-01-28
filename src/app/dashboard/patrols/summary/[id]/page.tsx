
'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot, getDoc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { Student } from '@/lib/data';
import type { ActivePatrol } from '../combat/page';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, CheckCircle, Coins, Loader2, Skull, Star, Trophy, XCircle } from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import Image from 'next/image';
import { cn } from '@/lib/utils';


interface PatrolSummary extends ActivePatrol {
    result: 'victory' | 'defeat';
    xpGained?: number;
    goldGained?: number;
    endedAt: any;
    defeatText?: string;
}

export default function PatrolSummaryPage() {
    const router = useRouter();
    const params = useParams();
    const summaryId = params.id as string;
    
    const [user, setUser] = useState<User | null>(null);
    const [teacherUid, setTeacherUid] = useState<string | null>(null);
    const [student, setStudent] = useState<Student | null>(null);
    const [summary, setSummary] = useState<PatrolSummary | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const studentMetaRef = doc(db, 'students', currentUser.uid);
                const metaSnap = await getDoc(studentMetaRef);
                if (metaSnap.exists()) {
                    setTeacherUid(metaSnap.data().teacherUid);
                }
            } else {
                router.push('/');
            }
        });
        return () => unsubscribe();
    }, [router]);
    
    useEffect(() => {
        if (!user || !teacherUid || !summaryId) return;

        const summaryRef = doc(db, 'teachers', teacherUid, 'students', user.uid, 'patrolSummaries', summaryId);
        const unsubSummary = onSnapshot(summaryRef, (docSnap) => {
            if (docSnap.exists()) {
                setSummary(docSnap.data() as PatrolSummary);
            }
        });

        const studentRef = doc(db, 'teachers', teacherUid, 'students', user.uid);
        const unsubStudent = onSnapshot(studentRef, (docSnap) => {
            if (docSnap.exists()) {
                setStudent(docSnap.data() as Student);
            }
        });
        
        setIsLoading(false);

        return () => {
            unsubSummary();
            unsubStudent();
        };

    }, [user, teacherUid, summaryId]);

    if (isLoading || !summary || !student) {
        return (
            <div className="flex items-center justify-center min-h-screen">
                <Loader2 className="h-16 w-16 animate-spin text-primary" />
            </div>
        )
    }

    const isVictory = summary.result === 'victory';

    return (
        <div className="flex items-center justify-center min-h-screen bg-muted/40 p-4">
            <Card className="w-full max-w-2xl">
                <CardHeader className="text-center">
                    {isVictory ? (
                        <Trophy className="h-16 w-16 mx-auto text-yellow-400" />
                    ) : (
                        <Skull className="h-16 w-16 mx-auto text-destructive" />
                    )}
                    <CardTitle className="text-4xl font-headline">
                        {isVictory ? "Victory!" : "Defeated!"}
                    </CardTitle>
                    <CardDescription>
                        {isVictory 
                            ? `You have vanquished the ${summary.monster.name}!`
                            : `You were overcome by the ${summary.monster.name}.`
                        }
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                     {isVictory ? (
                        <div className="p-4 rounded-lg bg-green-100 dark:bg-green-900/50 text-center">
                            <h3 className="font-semibold">Rewards</h3>
                            <div className="flex justify-center gap-6 text-xl font-bold mt-2">
                                <span className="flex items-center gap-2 text-yellow-500"><Star className="h-6 w-6"/> +{summary.xpGained || 0} XP</span>
                                <span className="flex items-center gap-2 text-amber-600"><Coins className="h-6 w-6"/> +{summary.goldGained || 0} Gold</span>
                            </div>
                        </div>
                     ) : (
                         <div className="p-4 rounded-lg bg-red-100 dark:bg-red-900/50 text-center">
                            <p className="font-semibold">{summary.defeatText || "Better luck next time, hero."}</p>
                         </div>
                     )}
                     <Accordion type="single" collapsible className="w-full">
                        <AccordionItem value="item-1">
                            <AccordionTrigger>Battle Summary</AccordionTrigger>
                            <AccordionContent>
                                <div className="space-y-4 max-h-60 overflow-y-auto p-1">
                                {(summary.history || []).map((round, index) => (
                                    <div key={index} className="p-3 border rounded-md">
                                        <p className="font-bold">Round {index + 1}: {round.question.text}</p>
                                        <div className={cn("mt-2 p-2 rounded text-sm", round.score > 0 ? "bg-green-500/10" : "bg-red-500/10")}>
                                            <p><span className="font-semibold">Your Answer:</span> {round.answer}</p>
                                            <p><span className="font-semibold">Result:</span> {round.feedback}</p>
                                        </div>
                                    </div>
                                ))}
                                </div>
                            </AccordionContent>
                        </AccordionItem>
                    </Accordion>
                </CardContent>
                <CardFooter className="flex-col gap-4">
                    {student.hp > 0 ? (
                        <Button size="lg" onClick={() => router.push('/dashboard/patrols')}>
                            Patrol Again
                        </Button>
                    ) : (
                        <p className="text-destructive font-bold text-center">You must be healed before you can patrol again.</p>
                    )}
                    <Button variant="outline" onClick={() => router.push('/dashboard')}>
                         <ArrowLeft className="mr-2 h-4 w-4" /> Return to Dashboard
                    </Button>
                </CardFooter>
            </Card>
        </div>
    )
}
