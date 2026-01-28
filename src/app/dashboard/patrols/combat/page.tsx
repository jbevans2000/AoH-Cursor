
'use client';

import { useState, useEffect, useCallback, Suspense } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import type { Student } from '@/lib/data';
import type { Monster, PatrolQuestion } from '@/lib/patrols';

import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Loader2, ArrowLeft, Heart, Zap, Send, Shield, Book, Sparkles, Timer } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import Image from 'next/image';
import { Label } from '@/components/ui/label';
import { handlePatrolTurn } from '@/ai/flows/patrol-combat-turn';

interface ActivePatrol {
    monster: Monster;
    question: PatrolQuestion;
    monsterCurrentHp: number;
    startedAt: any;
}

const locationData = {
    meadows: {
        bg: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Patrols%2FImage_fx.png?alt=media&token=991323a3-b09b-44dc-8885-69a56f490746',
    },
    badlands: {
        bg: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Patrols%2FImage_fx%20(1).png?alt=media&token=a94604c5-3a4f-427c-b766-9d0860227111',
    },
    mountains: {
        bg: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Patrols%2FImage_fx%20(2).png?alt=media&token=5b652c0c-2701-4e8d-96dd-88e37be151eb',
    }
};

const formatTime = (totalSeconds: number) => {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
};

function PatrolCombatContent() {
    const router = useRouter();
    const { toast } = useToast();
    const [user, setUser] = useState<User | null>(null);
    const [student, setStudent] = useState<Student | null>(null);
    const [patrol, setPatrol] = useState<ActivePatrol | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [answer, setAnswer] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [timeLeft, setTimeLeft] = useState(180);

    const handleSubmitAnswer = useCallback(async (isTimeout = false) => {
        if (isSubmitting) return;

        setIsSubmitting(true);
        if (isTimeout) {
            toast({ title: "Time's Up!", description: "Submitting your current answer for grading." });
        }
        
        try {
            await handlePatrolTurn(answer);
            // This is where Phase 4 logic will go.
            // For now, we'll just log and maybe show a placeholder success.
             toast({ title: "Answer Submitted", description: "Awaiting grading from the Oracle..." });
        } catch (error: any) {
             toast({ variant: 'destructive', title: 'Submission Error', description: error.message });
             setIsSubmitting(false); // Allow retry on error
        }

    }, [answer, isSubmitting, toast]);


    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const studentMetaRef = doc(db, 'students', currentUser.uid);
                const metaSnap = await onSnapshot(studentMetaRef, (docSnap) => {
                    if (docSnap.exists()) {
                        const teacherUid = docSnap.data().teacherUid;
                        
                        const studentRef = doc(db, 'teachers', teacherUid, 'students', currentUser.uid);
                        const unsubStudent = onSnapshot(studentRef, (doc) => setStudent(doc.data() as Student));

                        const patrolRef = doc(db, 'teachers', teacherUid, 'students', currentUser.uid, 'patrols', 'active_patrol');
                        const unsubPatrol = onSnapshot(patrolRef, (docSnap) => {
                            if (docSnap.exists()) {
                                setPatrol(docSnap.data() as ActivePatrol);
                            } else {
                                setError('Your patrol session has ended or could not be found.');
                            }
                            setIsLoading(false);
                        });

                        return () => { unsubStudent(); unsubPatrol(); };
                    }
                });
                return () => metaSnap();
            } else {
                router.push('/');
            }
        });
        return () => unsubscribe();
    }, [router]);
    
    useEffect(() => {
        if (patrol && !isSubmitting) {
            setTimeLeft(180);
        }
    }, [patrol, isSubmitting]);

    useEffect(() => {
        if (isSubmitting || !patrol || timeLeft <= 0) return;

        const timer = setInterval(() => {
            setTimeLeft(prev => {
                if (prev <= 1) {
                    clearInterval(timer);
                    handleSubmitAnswer(true); // Auto-submit when time is up
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);

        return () => clearInterval(timer);
    }, [isSubmitting, patrol, timeLeft, handleSubmitAnswer]);


    if (isLoading) {
        return (
            <div className="flex items-center justify-center min-h-screen">
                <Loader2 className="h-16 w-16 animate-spin text-primary" />
            </div>
        );
    }
    
    if (error) {
        return (
            <div className="flex items-center justify-center min-h-screen">
                <Card className="max-w-lg text-center">
                    <CardHeader>
                        <CardTitle>Patrol Ended</CardTitle>
                        <CardDescription>{error}</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Button onClick={() => router.push('/dashboard/patrols')}>Return to Patrols</Button>
                    </CardContent>
                </Card>
            </div>
        );
    }

    if (!patrol || !student) {
        return <div className="flex items-center justify-center min-h-screen"><p>Loading patrol data...</p></div>;
    }
    
    const difficulty = patrol.monster.difficulty.toLowerCase() as keyof typeof locationData;
    const locationInfo = locationData[difficulty];

    const monsterHpPercentage = (patrol.monsterCurrentHp / patrol.monster.maxHp) * 100;
    const studentHpPercentage = (student.hp / student.maxHp) * 100;
    const studentMpPercentage = (student.mp / student.maxMp) * 100;

    return (
         <div 
            className="relative flex min-h-screen w-full flex-col items-center justify-center p-4"
        >
            <Image
                src={locationInfo.bg}
                alt={`${patrol.monster.difficulty} background`}
                fill
                className="object-cover -z-10"
                priority
            />
             <div className="absolute inset-0 bg-black/60 -z-10" />
             <div className="w-full max-w-4xl space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                    <Card className="md:col-span-1 bg-card/80 backdrop-blur-sm text-center">
                        <CardHeader>
                            <CardTitle>{patrol.monster.name}</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <Image src={patrol.monster.imageUrl} alt={patrol.monster.name} width={300} height={300} className="mx-auto rounded-lg shadow-lg border" />
                            <div className="mt-4 space-y-2">
                                <Label>Monster HP</Label>
                                <Progress value={monsterHpPercentage} className="h-4" />
                                <p className="font-mono text-sm">{patrol.monsterCurrentHp} / {patrol.monster.maxHp}</p>
                            </div>
                        </CardContent>
                    </Card>
                    <Card className="md:col-span-2 bg-card/80 backdrop-blur-sm">
                        <CardHeader>
                            <div className="flex justify-between items-center">
                                <CardTitle>Question</CardTitle>
                                <div className="flex items-center gap-2 text-2xl font-bold font-mono text-yellow-400">
                                    <Timer className="h-6 w-6" />
                                    <span>{formatTime(timeLeft)}</span>
                                </div>
                            </div>
                             <CardDescription>{patrol.question.text}</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Textarea
                                value={answer}
                                onChange={(e) => setAnswer(e.target.value)}
                                onPaste={(e) => {
                                    e.preventDefault();
                                    toast({ variant: 'destructive', title: 'Action Not Allowed', description: 'Copy-pasting is disabled for patrols.' });
                                }}
                                placeholder="Type your answer here..."
                                rows={6}
                                className="text-base"
                                disabled={isSubmitting}
                            />
                        </CardContent>
                         <CardFooter className="flex justify-end">
                            <Button size="lg" disabled={isSubmitting} onClick={() => handleSubmitAnswer(false)}>
                                {isSubmitting ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Send className="mr-2 h-5 w-5"/>}
                                Submit Answer
                            </Button>
                        </CardFooter>
                    </Card>
                </div>
                <Card className="bg-card/80 backdrop-blur-sm">
                    <CardHeader>
                        <CardTitle className="text-center">{student.characterName}</CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
                         <div className="space-y-2">
                            <Label className="flex items-center gap-2"><Heart className="text-red-500"/> HP</Label>
                            <Progress value={studentHpPercentage} className="h-4" />
                            <p className="font-mono text-center">{student.hp} / {student.maxHp}</p>
                         </div>
                         <div className="space-y-2">
                            <Label className="flex items-center gap-2"><Zap className="text-blue-500"/> MP</Label>
                            <Progress value={studentMpPercentage} className="h-4" />
                            <p className="font-mono text-center">{student.mp} / {student.maxMp}</p>
                         </div>
                         <div className="flex gap-2 justify-center">
                            <Button variant="outline" disabled>
                                <Book className="mr-2 h-4 w-4"/> Use Item
                            </Button>
                             <Button variant="outline" disabled>
                                <Sparkles className="mr-2 h-4 w-4"/> Use Power
                            </Button>
                         </div>
                    </CardContent>
                </Card>
             </div>
        </div>
    );
}

export default function Page() {
    return (
        <Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="h-16 w-16 animate-spin"/></div>}>
            <PatrolCombatContent />
        </Suspense>
    )
}

    