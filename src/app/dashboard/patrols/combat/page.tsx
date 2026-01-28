
'use client';

import { useState, useEffect, useCallback, Suspense, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot, getDoc } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import type { Student } from '@/lib/data';
import type { Monster, PatrolQuestion, PatrolSettings } from '@/lib/patrols';
import { generateDefeatText } from '@/ai/flows/generate-defeat-text';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Loader2, ArrowLeft, Heart, Zap, Send, Shield, Book, Sparkles, Timer, CheckCircle, XCircle, Star, Coins, Trophy, Hourglass, Skull, VolumeX, Volume1, Volume2 as VolumeIcon } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import Image from 'next/image';
import { Label } from '@/components/ui/label';
import { handlePatrolTurn, fleePatrol, handlePatrolDefeat, type PatrolTurnResult } from '@/ai/flows/patrol-combat-turn';
import { getPatrolSettings } from '@/ai/flows/manage-patrols';
import { cn } from '@/lib/utils';
import type { Timestamp } from 'firebase/firestore';
import { Slider } from '@/components/ui/slider';


export interface ActivePatrol {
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

function VolumeControl({ audioRef, onFirstInteraction }: { audioRef: React.RefObject<HTMLAudioElement>; onFirstInteraction: () => void; }) {
    const [volume, setVolume] = useState(20); 

    const handleVolumeChange = (value: number[]) => {
        onFirstInteraction(); // Signal interaction on any slider move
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

const AudioPlayer = ({ patrol, settings, audioRef, onFirstInteraction }: {
    patrol: ActivePatrol | null;
    settings: PatrolSettings | null;
    audioRef: React.RefObject<HTMLAudioElement>;
    onFirstInteraction: () => void;
}) => {
    useEffect(() => {
        const audio = audioRef.current;
        if (!audio || !patrol || !settings?.music) return;
        
        const difficulty = patrol.monster.difficulty.toLowerCase() as keyof typeof settings.music;
        const musicUrl = settings.music[difficulty];

        if (musicUrl) {
            if (audio.src !== musicUrl) {
                audio.src = musicUrl;
            }
            audio.play().catch(e => console.error("Audio play failed:", e));
        } else {
            audio.pause();
        }
    }, [patrol, settings, audioRef]);
    
    const difficulty = patrol?.monster.difficulty.toLowerCase() as keyof typeof settings.music;
    const musicUrl = settings?.music?.[difficulty];

    return (
        <>
            <audio ref={audioRef} loop />
            {musicUrl && <VolumeControl audioRef={audioRef} onFirstInteraction={onFirstInteraction} />}
        </>
    );
}


function PatrolCombatContent() {
    const router = useRouter();
    const { toast } = useToast();
    const [user, setUser] = useState<User | null>(null);
    const [teacherUid, setTeacherUid] = useState<string | null>(null);
    const [student, setStudent] = useState<Student | null>(null);
    const [patrol, setPatrol] = useState<ActivePatrol | null>(null);
    const [settings, setSettings] = useState<PatrolSettings | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [answer, setAnswer] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const [turnResult, setTurnResult] = useState<PatrolTurnResult | null>(null);
    const [isPlayerDefeated, setIsPlayerDefeated] = useState(false);

    // Audio State
    const audioRef = useRef<HTMLAudioElement>(null);
    const [hasInteracted, setHasInteracted] = useState(false);

    const onFirstInteraction = useCallback(() => {
        if (!hasInteracted) {
            setHasInteracted(true);
            const audio = audioRef.current;
            if (audio) {
                audio.volume = 0.2; // Start at a reasonable volume
                audio.play().catch(e => console.error("Audio play failed on interaction:", e));
            }
        }
    }, [hasInteracted]);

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
        if (!teacherUid || !user) return;
        
        const unsubs: (()=>void)[] = [];

        getPatrolSettings(teacherUid).then(setSettings);
        
        const studentRef = doc(db, 'teachers', teacherUid, 'students', user.uid);
        unsubs.push(onSnapshot(studentRef, (docSnap) => {
            const studentData = docSnap.data() as Student;
            setStudent(studentData);
            if (studentData.hp <= 0) {
                setIsPlayerDefeated(true);
            }
        }));

        const patrolRef = doc(studentRef, 'patrols', 'active_patrol');
        unsubs.push(onSnapshot(patrolRef, (docSnap) => {
            if (docSnap.exists()) {
                setPatrol(docSnap.data() as ActivePatrol);
                setAnswer(''); // Clear answer on new question
            } else {
                if (!turnResult?.monsterDefeated) {
                    setError('Your patrol session has ended.');
                }
            }
            setIsLoading(false);
        }));

        return () => unsubs.forEach(unsub => unsub());
    }, [teacherUid, user, turnResult]);
    
    const handleSubmitAnswer = useCallback(async () => {
        if (isSubmitting || !teacherUid || !user) return;
        
        onFirstInteraction();
        setIsSubmitting(true);
        
        try {
            const result = await handlePatrolTurn({ teacherUid, studentUid: user.uid, answer });
            if (result.success) {
                setTurnResult(result);
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
             toast({ variant: 'destructive', title: 'Submission Error', description: error.message });
             setIsSubmitting(false); // Allow retry on error
        }
    }, [answer, isSubmitting, toast, teacherUid, user, onFirstInteraction]);

    const handleContinue = () => {
        setTurnResult(null);
        setIsSubmitting(false);
    };
    
    const handleFlee = async () => {
        if (!teacherUid || !user) return;
        setIsSubmitting(true); // Disable buttons while fleeing
        try {
            const result = await fleePatrol(teacherUid, user.uid);
            if (result.success) {
                let description = 'You have successfully escaped from the battle.';
                if (result.goldLost > 0) {
                    description = `You escaped, but dropped ${result.goldLost} Gold in your haste!`
                }
                toast({ title: 'Fled from Battle', description });
                router.push('/dashboard/patrols');
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Could Not Flee', description: error.message });
            setIsSubmitting(false); // Re-enable buttons if flee fails
        }
    };


    const handleDefeatReturn = async () => {
        if (!teacherUid || !user) return;
        try {
            const result = await handlePatrolDefeat(teacherUid, user.uid);
            if (!result.success) {
                throw new Error(result.error);
            }
            router.push('/dashboard/patrols');
        } catch (error: any) {
            toast({
                variant: 'destructive',
                title: 'Error',
                description: `Could not clean up patrol session: ${error.message}`
            });
            // Still navigate away so the user isn't stuck
            router.push('/dashboard/patrols');
        }
    };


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

    if (isPlayerDefeated) {
        return (
            <DefeatScreen onReturn={handleDefeatReturn} />
        )
    }

    if (turnResult?.monsterDefeated) {
        return (
            <VictoryScreen 
                monsterName={patrol!.monster.name}
                xpGained={turnResult.xpGained || 0}
                goldGained={turnResult.goldGained || 0}
                onContinue={() => router.push(`/dashboard/patrols/${patrol!.monster.difficulty.toLowerCase()}/start`)}
                onEnd={() => router.push('/dashboard/patrols')}
            />
        )
    }

    if (!patrol || !student) {
        return <div className="flex items-center justify-center min-h-screen"><p>Loading patrol data...</p></div>;
    }
    
    const difficulty = patrol!.monster.difficulty.toLowerCase() as keyof typeof locationData;
    const locationInfo = locationData[difficulty];

    const monsterHpPercentage = (patrol!.monsterCurrentHp / patrol!.monster.maxHp) * 100;
    const studentHpPercentage = (student.hp / student.maxHp) * 100;
    const studentMpPercentage = (student.mp / student.maxMp) * 100;

    return (
         <div 
            className="relative flex min-h-screen w-full flex-col items-center justify-center p-4"
        >
            <AudioPlayer patrol={patrol} settings={settings} audioRef={audioRef} onFirstInteraction={onFirstInteraction} />
            <Image
                src={locationInfo.bg}
                alt={`${patrol!.monster.difficulty} background`}
                fill
                className="object-cover -z-10"
                priority
            />
             <div className="absolute inset-0 bg-black/60 -z-10" />
             <div className="w-full max-w-4xl space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                    <Card className="md:col-span-1 bg-card/80 backdrop-blur-sm text-center">
                        <CardHeader>
                            <CardTitle>{patrol!.monster.name}</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <Image src={patrol!.monster.imageUrl} alt={patrol!.monster.name} width={300} height={300} className="mx-auto rounded-lg shadow-lg border" />
                            <div className="mt-4 space-y-2">
                                <Label>Monster HP</Label>
                                <Progress value={monsterHpPercentage} className="h-4" />
                                <p className="font-mono text-sm">{patrol!.monsterCurrentHp} / {patrol!.monster.maxHp}</p>
                            </div>
                        </CardContent>
                    </Card>
                    <Card className="md:col-span-2 bg-card/80 backdrop-blur-sm">
                        <CardHeader>
                            <div className="flex justify-between items-center">
                                <CardTitle>Question</CardTitle>
                            </div>
                             <CardDescription>{patrol!.question.text}</CardDescription>
                        </CardHeader>
                        <CardContent>
                             {turnResult ? (
                                <TurnResultDisplay result={turnResult} onContinue={handleContinue} onFlee={handleFlee} />
                            ) : (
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
                            )}
                        </CardContent>
                        {!turnResult && (
                             <CardFooter className="flex justify-end">
                                <Button size="lg" disabled={isSubmitting} onClick={() => handleSubmitAnswer()}>
                                    {isSubmitting ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Send className="mr-2 h-5 w-5"/>}
                                    Submit Answer
                                </Button>
                            </CardFooter>
                        )}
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

const TurnResultDisplay = ({ result, onContinue, onFlee }: { result: PatrolTurnResult, onContinue: () => void, onFlee: () => void }) => {
    
    const getResultContent = () => {
        if (result.score === 1) {
            return (
                <>
                    <CheckCircle className="mx-auto h-12 w-12 text-green-500" />
                    <h3 className="text-2xl font-bold">Correct!</h3>
                    <p className="text-muted-foreground">{result.feedback}</p>
                    <div className="font-semibold text-lg text-green-600">You dealt {result.damageDealt} damage!</div>
                </>
            );
        }
        if (result.score && result.score > 0) {
            return (
                 <>
                    <CheckCircle className="mx-auto h-12 w-12 text-yellow-500" />
                    <h3 className="text-2xl font-bold">Partially Correct!</h3>
                    <p className="text-muted-foreground">{result.feedback}</p>
                    <div className="font-semibold text-lg text-yellow-500">
                        You dealt {result.damageDealt} damage out of a possible {result.maxDamage}!
                    </div>
                    {result.damageTaken && result.damageTaken > 0 ? <p className="font-semibold text-lg text-red-600">You took {result.damageTaken} damage!</p> : null}
                </>
            )
        }
        // score is 0 or undefined
        return (
            <>
                <XCircle className="mx-auto h-12 w-12 text-red-500" />
                <h3 className="text-2xl font-bold">Incorrect!</h3>
                <p className="text-muted-foreground">{result.feedback}</p>
                {result.damageTaken ? <p className="font-semibold text-lg text-red-600">You took {result.damageTaken} damage!</p> : null}
            </>
        )
    };

    return (
        <div className="text-center space-y-4 animate-in fade-in-50 h-[218px] flex flex-col justify-between">
            <div className="space-y-2">
                {getResultContent()}
            </div>
             {result.monsterPowerUsed && (
                <div className="p-3 rounded-md bg-purple-900/20 border border-purple-700 text-purple-300">
                    <h4 className="font-bold">{result.monsterPowerUsed.name}</h4>
                    <p>{result.monsterPowerUsed.description}</p>
                </div>
            )}
            <div className="flex justify-center gap-4 pt-4">
                <Button variant="destructive" onClick={onFlee}>Flee!</Button>
                <Button onClick={onContinue}>Continue the Battle</Button>
            </div>
        </div>
    );
};


const VictoryScreen = ({ monsterName, xpGained, goldGained, onContinue, onEnd }: { monsterName: string, xpGained: number, goldGained: number, onContinue: () => void, onEnd: () => void }) => (
    <div className="flex items-center justify-center min-h-screen">
        <Card className="text-center p-8 max-w-lg bg-card/90">
            <CardHeader>
                <Trophy className="h-16 w-16 mx-auto text-yellow-400" />
                <CardTitle className="text-4xl font-headline text-primary">Victory!</CardTitle>
                <CardDescription>You have defeated the {monsterName}!</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <p className="text-xl">Your rewards:</p>
                <div className="flex justify-center gap-6 text-2xl font-bold">
                    <span className="flex items-center gap-2 text-yellow-400"><Star className="h-6 w-6"/> +{xpGained} XP</span>
                    <span className="flex items-center gap-2 text-amber-500"><Coins className="h-6 w-6"/> +{goldGained} Gold</span>
                </div>
            </CardContent>
            <CardFooter className="flex-col sm:flex-row gap-4">
                <Button size="lg" className="flex-1" onClick={onContinue}>Continue Patrol</Button>
                <Button size="lg" variant="outline" className="flex-1" onClick={onEnd}>End Patrol</Button>
            </CardFooter>
        </Card>
    </div>
);

const DefeatScreen = ({ onReturn }: { onReturn: () => void }) => {
    const [defeatText, setDefeatText] = useState('You have been returned to the patrols area to recover.');
    const [isLoadingText, setIsLoadingText] = useState(true);

    useEffect(() => {
        const fetchText = async () => {
            try {
                const text = await generateDefeatText();
                setDefeatText(text);
            } catch (error) {
                console.error("Failed to generate defeat text:", error);
                // Keep the default text on error
            } finally {
                setIsLoadingText(false);
            }
        };
        fetchText();
    }, []);

    return (
        <div className="flex items-center justify-center min-h-screen">
            <Card className="text-center p-8 max-w-lg bg-card/90">
                <CardHeader>
                    <Skull className="h-16 w-16 mx-auto text-destructive" />
                    <CardTitle className="text-4xl font-headline text-destructive">Defeated!</CardTitle>
                    <CardDescription>Your hero has fallen in battle.</CardDescription>
                </CardHeader>
                <CardContent>
                    {isLoadingText ? <Loader2 className="mx-auto h-6 w-6 animate-spin"/> : <p className="text-lg">{defeatText}</p>}
                </CardContent>
                <CardFooter>
                    <Button size="lg" onClick={onReturn}>Return to Patrols</Button>
                </CardFooter>
            </Card>
        </div>
    );
};


export default function Page() {
    return (
        <Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="h-16 w-16 animate-spin"/></div>}>
            <PatrolCombatContent />
        </Suspense>
    )
}
