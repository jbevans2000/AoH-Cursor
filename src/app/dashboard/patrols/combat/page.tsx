'use client';

import { useState, useEffect, useCallback, Suspense, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot, getDoc, collection, query, where, documentId, getDocs } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import type { Student } from '@/lib/data';
import type { Monster, PatrolQuestion, PatrolSettings } from '@/lib/patrols';
import type { Boon } from '@/lib/boons';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Loader2, ArrowLeft, Heart, Zap, Send, Shield, Book, Sparkles, Timer, CheckCircle, XCircle, Star, Coins, Trophy, Hourglass, Skull, VolumeX, Volume1, Volume2 as VolumeIcon, Swords } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import Image from 'next/image';
import { Label } from '@/components/ui/label';
import { handlePatrolTurn, fleePatrol, handlePatrolDefeat, type PatrolTurnResult } from '@/ai/flows/patrol-combat-turn';
import { usePatrolItem } from '@/ai/flows/use-patrol-item';
import { getPatrolSettings } from '@/ai/flows/manage-patrols';
import { cn } from '@/lib/utils';
import type { Timestamp } from 'firebase/firestore';
import { Slider } from '@/components/ui/slider';
import { Dialog, DialogContent as UiDialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';

export interface ActivePatrol {
    monster: Monster;
    question: PatrolQuestion;
    monsterCurrentHp: number;
    startedAt: any;
    damageBuff?: number;
    defenseBuff?: number;
    history?: {
        question: PatrolQuestion;
        answer: string;
        score: number;
        feedback: string;
        damageDealt?: number;
        damageTaken?: number;
        monsterPowerUsed?: { name: string; description: string; } | null;
    }[];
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

function ItemUseDialog({ isOpen, onOpenChange, student, onUseItem }: { isOpen: boolean; onOpenChange: (open: boolean) => void; student: Student; onUseItem: (itemId: string) => Promise<void>; }) {
    const [eligibleItems, setEligibleItems] = useState<Boon[]>([]);
    const [isUsing, setIsUsing] = useState<string | null>(null);

    useEffect(() => {
        if (!isOpen || !student.teacherUid) return;

        const inventory = student.inventory || {};
        const ownedItemIds = Object.keys(inventory).filter(id => inventory[id] > 0);

        if (ownedItemIds.length === 0) {
            setEligibleItems([]);
            return;
        }

        const itemsRef = collection(db, 'teachers', student.teacherUid, 'boons');
        const q = query(itemsRef, where(documentId(), 'in', ownedItemIds.slice(0,30)));

        const fetchItems = async () => {
            const snapshot = await getDocs(q);
            const allOwnedItems = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Boon));
            const filtered = allOwnedItems.filter(item => 
                item.isConsumable && (
                    item.effect.hpPercent || 
                    item.effect.mpPercent ||
                    item.effect.patrolDamageBonus ||
                    item.effect.patrolDefenseBonus
                )
            );
            setEligibleItems(filtered);
        };
        fetchItems();

    }, [isOpen, student]);

    const handleUse = async (itemId: string) => {
        setIsUsing(itemId);
        await onUseItem(itemId);
        setIsUsing(null);
    }

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <UiDialogContent className="max-w-xl">
                <DialogHeader>
                    <DialogTitle>Use an Item</DialogTitle>
                </DialogHeader>
                <ScrollArea className="max-h-[60vh] -mx-6 px-6">
                    <div className="space-y-3 py-4">
                        {eligibleItems.length === 0 && <p className="text-muted-foreground text-center">You have no usable items for patrol combat.</p>}
                        {eligibleItems.map(item => (
                            <div key={item.id} className="flex items-center justify-between p-2 border rounded-md">
                                <div className="flex items-center gap-3">
                                    <Image src={item.imageUrl} alt={item.name} width={40} height={40} className="rounded-md bg-secondary" />
                                    <div>
                                        <p className="font-bold">{item.name}</p>
                                        <p className="text-xs text-muted-foreground">{item.description}</p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                     <span className="font-bold text-lg">x{student.inventory?.[item.id] || 0}</span>
                                     <Button size="sm" onClick={() => handleUse(item.id)} disabled={!!isUsing}>
                                        {isUsing === item.id ? <Loader2 className="h-4 w-4 animate-spin"/> : 'Use'}
                                    </Button>
                                </div>
                            </div>
                        ))}
                    </div>
                </ScrollArea>
            </UiDialogContent>
        </Dialog>
    )
}


function VolumeControl({ audioRef, onFirstInteraction }: { audioRef: React.RefObject<HTMLAudioElement>; onFirstInteraction: () => void; }) {
    const [volume, setVolume] = useState(20); 

    const handleVolumeChange = (value: number[]) => {
        onFirstInteraction(); 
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

const AudioPlayer = ({ patrol, settings, audioRef, onFirstInteraction, hasInteracted }: {
    patrol: ActivePatrol | null;
    settings: PatrolSettings | null;
    audioRef: React.RefObject<HTMLAudioElement>;
    onFirstInteraction: () => void;
    hasInteracted: boolean;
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
            if (hasInteracted && audio.paused) {
                audio.play().catch(e => console.error("Audio play failed:", e));
            }
        } else {
            audio.pause();
        }
        
        return () => {
            if (audio) {
                audio.pause();
            }
        };
    }, [patrol, settings, audioRef, hasInteracted]);
    
    const difficulty = patrol?.monster.difficulty.toLowerCase() as keyof typeof settings.music;
    const musicUrl = settings?.music?.[difficulty];

    return (
        <>
            <audio ref={audioRef} loop />
            {musicUrl && <VolumeControl audioRef={audioRef} onFirstInteraction={onFirstInteraction} />}
        </>
    );
};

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
        <div className="text-center space-y-4 animate-in fade-in-50 flex flex-col justify-between">
            <div className="space-y-2">
                {getResultContent()}
            </div>
            {result.monsterPowerUsed && (
                <div className="p-3 rounded-md bg-purple-200 dark:bg-purple-900/50 border border-purple-400">
                    <h4 className="font-bold text-black">{result.monsterPowerUsed.name}</h4>
                    <p className="text-black">{result.monsterPowerUsed.description}</p>
                </div>
            )}
            <div className="flex justify-center gap-4 pt-4">
                <Button variant="destructive" onClick={onFlee}>Flee!</Button>
                <Button onClick={onContinue}>Continue the Battle</Button>
            </div>
        </div>
    );
};

const VictoryDisplay = ({ result, router }: { result: PatrolTurnResult, router: any }) => {
    return (
        <div className="text-center space-y-4 animate-in fade-in-50 flex flex-col justify-center items-center h-48">
            <div className="space-y-2">
                <Trophy className="mx-auto h-16 w-16 text-yellow-400" />
                <h3 className="text-3xl font-bold">Victory!</h3>
                <p className="text-muted-foreground">{`You have defeated the ${result.monsterName}!`}</p>
                <div className="font-semibold text-lg text-green-600">Your final blow dealt {result.damageDealt} damage!</div>
            </div>
            <Button size="lg" onClick={() => router.push(`/dashboard/patrols/summary/${result.summaryId}`)}>
                Proceed to Patrol Summary
            </Button>
        </div>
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
    const [isItemUseOpen, setIsItemUseOpen] = useState(false);

    const [turnResult, setTurnResult] = useState<PatrolTurnResult | null>(null);
    const isSubmittingRef = useRef(isSubmitting);
    const [isDefeated, setIsDefeated] = useState(false);
    
    const [victorySummary, setVictorySummary] = useState<PatrolTurnResult | null>(null);
    
    useEffect(() => {
        isSubmittingRef.current = isSubmitting;
    }, [isSubmitting]);

    const audioRef = useRef<HTMLAudioElement>(null);
    const [hasInteracted, setHasInteracted] = useState(false);

    const onFirstInteraction = useCallback(() => {
        if (!hasInteracted) {
            setHasInteracted(true);
            const audio = audioRef.current;
            if (audio) {
                audio.volume = 0.2;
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
        
        let unsubStudent: () => void;
        getPatrolSettings(teacherUid).then(setSettings);
        
        const studentRef = doc(db, 'teachers', teacherUid, 'students', user.uid);
        unsubStudent = onSnapshot(studentRef, (docSnap) => {
            if(docSnap.exists()) {
                const studentData = docSnap.data() as Student;
                setStudent(studentData);
                 if (studentData.hp <= 0 && !isDefeated) {
                    setIsDefeated(true);
                }
            }
        });

        const patrolRef = doc(studentRef, 'patrols', 'active_patrol');
        const unsubPatrol = onSnapshot(patrolRef, (docSnap) => {
            if (docSnap.exists()) {
                setPatrol(docSnap.data() as ActivePatrol);
                setAnswer('');
            } else {
                if (!isSubmittingRef.current && !victorySummary) {
                    setError('Your patrol session has ended.');
                }
            }
            setIsLoading(false);
        });

        return () => {
            unsubStudent();
            unsubPatrol();
        }

    }, [teacherUid, user, isDefeated, victorySummary]);
    
    useEffect(() => {
        if (isDefeated) {
            const endPatrolOnDefeat = async () => {
                if (!teacherUid || !user) return;
                const result = await handlePatrolDefeat(teacherUid, user.uid);
                if (result.success && result.summaryId) {
                    router.push(`/dashboard/patrols/summary/${result.summaryId}`);
                } else {
                    toast({ variant: 'destructive', title: 'Error', description: 'Could not save defeat summary.' });
                    router.push('/dashboard/patrols');
                }
            };
            endPatrolOnDefeat();
        }
    }, [isDefeated, teacherUid, user, router, toast]);
    
    const handleSubmitAnswer = useCallback(async () => {
        if (isSubmittingRef.current || !teacherUid || !user) return;
        
        onFirstInteraction();
        setIsSubmitting(true);
        
        try {
            const result = await handlePatrolTurn({ teacherUid, studentUid: user.uid, answer });
            
            if (result.success) {
                if (result.monsterDefeated) {
                    setVictorySummary(result);
                } else if (result.summaryId) {
                    router.push(`/dashboard/patrols/summary/${result.summaryId}`);
                } else {
                    setTurnResult(result);
                }
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
             toast({ variant: 'destructive', title: 'Submission Error', description: error.message });
             setIsSubmitting(false);
        }
    }, [answer, toast, teacherUid, user, onFirstInteraction, router]);

    const handleContinue = () => {
        setTurnResult(null);
        setIsSubmitting(false);
    };
    
    const handleUseItem = async (itemId: string) => {
        if (!teacherUid || !user) return;
        setIsSubmitting(true);
        try {
            const result = await usePatrolItem({
                teacherUid,
                studentUid: user.uid,
                boonId: itemId,
            });
            if (result.success) {
                toast({ title: "Item Used!", description: result.message });
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Could not use item', description: error.message });
        } finally {
            setIsSubmitting(false);
            setIsItemUseOpen(false);
        }
    };
    
    const handleFlee = async () => {
        if (!teacherUid || !user) return;
        setIsSubmitting(true); 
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
            setIsSubmitting(false); 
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

    if (!patrol || !student) {
        return <div className="flex items-center justify-center min-h-screen"><Loader2 className="h-16 w-16 animate-spin text-primary"/></div>;
    }
    
    const difficulty = patrol.monster.difficulty.toLowerCase() as keyof typeof locationData;
    const locationInfo = locationData[difficulty];

    const monsterHpPercentage = (patrol.monsterCurrentHp / patrol.monster.maxHp) * 100;
    const studentHpPercentage = (student.hp / student.maxHp) * 100;
    const studentMpPercentage = (student.mp / student.maxMp) * 100;

    return (
        <>
         <ItemUseDialog isOpen={isItemUseOpen} onOpenChange={setIsItemUseOpen} student={student} onUseItem={handleUseItem} />
         <div 
            className="relative flex min-h-screen w-full flex-col items-center justify-center p-4"
            onPointerDown={onFirstInteraction}
            onKeyDown={onFirstInteraction}
        >
            <AudioPlayer patrol={patrol} settings={settings} audioRef={audioRef} onFirstInteraction={onFirstInteraction} hasInteracted={hasInteracted} />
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
                    <Card className="md:col-span-2 bg-card/80 backdrop-blur-sm min-h-[400px]">
                        <CardHeader>
                            <div className="flex justify-between items-center">
                                <CardTitle>Question</CardTitle>
                            </div>
                             <CardDescription>{patrol.question.text}</CardDescription>
                        </CardHeader>
                        <CardContent>
                            {victorySummary ? (
                                <VictoryDisplay result={victorySummary} router={router} />
                            ) : turnResult ? (
                                <TurnResultDisplay result={turnResult} onContinue={handleContinue} onFlee={handleFlee} />
                            ) : isSubmitting ? (
                                 <div className="flex items-center justify-center h-48">
                                    <Loader2 className="h-12 w-12 animate-spin text-primary" />
                                </div>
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
                        {!victorySummary && !turnResult && !isSubmitting && (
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
                    <CardContent className="grid grid-cols-1 md:grid-cols-6 gap-4 items-center">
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
                          <div className="space-y-2 text-center">
                            <Label className="flex items-center justify-center gap-2"><Swords className="text-gray-400"/> Base Attack</Label>
                             <p className="text-2xl font-bold">{student.level * 5}</p>
                         </div>
                         <div className="space-y-2 text-center">
                            <Label className="flex items-center justify-center gap-2"><Shield className="text-yellow-500"/> Damage Buff</Label>
                             <p className="text-2xl font-bold">{patrol.damageBuff || 0}</p>
                         </div>
                         <div className="space-y-2 text-center">
                            <Label className="flex items-center justify-center gap-2"><Shield className="text-gray-400"/> Defense Buff</Label>
                             <p className="text-2xl font-bold">{patrol.defenseBuff || 0}</p>
                         </div>
                         <div className="flex gap-2 justify-center">
                            <Button variant="outline" onClick={() => setIsItemUseOpen(true)}>
                                <Book className="mr-2 h-4 w-4"/> Use Item
                            </Button>
                         </div>
                    </CardContent>
                </Card>
             </div>
        </div>
        </>
    );
}

export default function Page() {
    return (
        <Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="h-16 w-16 animate-spin"/></div>}>
            <PatrolCombatContent />
        </Suspense>
    )
}
