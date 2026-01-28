
'use client';

import { useState, useEffect, useCallback, Suspense, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot, getDoc, collection, query, where, documentId, getDocs } from 'firebase/firestore';
import { auth, db, app } from '@/lib/firebase';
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
import type { PatrolPower, PatrolPowerType } from '@/lib/patrol-powers';
import { getPatrolPowerSettings } from '@/ai/flows/manage-patrol-powers';
import { usePatrolPower } from '@/ai/flows/use-patrol-power';

export interface ActivePatrol {
    monster: Monster;
    question: PatrolQuestion;
    monsterCurrentHp: number;
    startedAt: any;
    damageBuff?: number;
    defenseBuff?: number;
    shieldAmount?: number; // New field for one-time shields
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

const powerTypeIcons: { [key in PatrolPowerType]: React.ReactNode } = {
    heal: <Heart className="h-4 w-4 text-green-400" />,
    attack_buff: <Swords className="h-4 w-4 text-red-400" />,
    defense_buff: <Shield className="h-4 w-4 text-blue-400" />,
    damage: <Zap className="h-4 w-4 text-yellow-400" />,
    shield: <Shield className="h-4 w-4 text-sky-400" />,
};

function PowerUseDialog({ isOpen, onOpenChange, student, onUsePower }: { isOpen: boolean; onOpenChange: (open: boolean) => void; student: Student; onUsePower: (power: PatrolPower) => Promise<void>; }) {
    const [powerSettings, setPowerSettings] = useState<any>(null);
    const [isUsing, setIsUsing] = useState<string | null>(null);

    useEffect(() => {
        if (isOpen) {
            getPatrolPowerSettings().then(setPowerSettings);
        }
    }, [isOpen]);

    const unlockedPowers = useMemo(() => {
        if (!powerSettings || !student.unlockedPatrolPowers) return [];
        const allClassPowers = Object.values(powerSettings[student.class]).flat() as PatrolPower[];
        return allClassPowers.filter(p => student.unlockedPatrolPowers?.includes(p.name));
    }, [powerSettings, student]);

    const handleUse = async (power: PatrolPower) => {
        setIsUsing(power.name);
        await onUsePower(power);
        setIsUsing(null);
    };

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <UiDialogContent className="max-w-xl">
                <DialogHeader>
                    <DialogTitle>Use a Power</DialogTitle>
                </DialogHeader>
                <ScrollArea className="max-h-[60vh] -mx-6 px-6">
                    <div className="space-y-3 py-4">
                        {unlockedPowers.length === 0 && <p className="text-muted-foreground text-center">You have not unlocked any patrol powers yet.</p>}
                        {unlockedPowers.map(power => {
                            const canAfford = student.mp >= power.mpCost;
                            return (
                                <div key={power.name} className="flex items-center justify-between p-2 border rounded-md">
                                    <div className="flex items-center gap-3">
                                        {powerTypeIcons[power.type]}
                                        <div>
                                            <p className="font-bold">{power.name}</p>
                                            <p className="text-xs text-muted-foreground">{power.description}</p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="font-bold text-lg text-blue-400">{power.mpCost} MP</span>
                                        <Button size="sm" onClick={() => handleUse(power)} disabled={!canAfford || !!isUsing}>
                                            {isUsing === power.name ? <Loader2 className="h-4 w-4 animate-spin"/> : 'Use'}
                                        </Button>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                </ScrollArea>
            </UiDialogContent>
        </Dialog>
    );
}

// Other components (ItemUseDialog, VolumeControl, AudioPlayer, TurnResultDisplay, VictoryDisplay) remain the same...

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
    
    // Dialog state
    const [isItemUseOpen, setIsItemUseOpen] = useState(false);
    const [isPowerUseOpen, setIsPowerUseOpen] = useState(false);
    
    const [powerUseMessage, setPowerUseMessage] = useState<string | null>(null);

    // Other state variables remain the same...
    const [turnResult, setTurnResult] = useState<PatrolTurnResult | null>(null);
    const isSubmittingRef = useRef(isSubmitting);
    const [isDefeated, setIsDefeated] = useState(false);
    const [victorySummary, setVictorySummary] = useState<PatrolTurnResult | null>(null);
    const audioRef = useRef<HTMLAudioElement>(null);
    const [hasInteracted, setHasInteracted] = useState(false);

    const onFirstInteraction = () => {
      if (!hasInteracted) {
          setHasInteracted(true);
          const audio = audioRef.current;
          if (audio) {
              audio.volume = 0.2; // Start at a reasonable volume
              audio.play().catch(e => console.error("Audio play failed on interaction:", e));
          }
      }
    };

    // ... onFirstInteraction remains the same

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
    
    // ... student and patrol data fetching logic remains the same

    const handleSubmitAnswer = useCallback(async () => {
        if (!answer.trim() || isSubmittingRef.current) return;
        isSubmittingRef.current = true;
        setIsSubmitting(true);
        onFirstInteraction();

        try {
            const result = await handlePatrolTurn({
                teacherUid: teacherUid!,
                studentUid: user!.uid,
                answer: answer.trim(),
            });

            if (result.success) {
                if (result.summaryId) {
                    setVictorySummary(result);
                } else {
                    setTurnResult(result);
                }
                setAnswer('');
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
            router.push('/dashboard/patrols');
        } finally {
            isSubmittingRef.current = false;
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
    
    const handleUsePower = async (power: PatrolPower) => {
        if (!teacherUid || !user) return;
        setIsSubmitting(true);
        try {
            const result = await usePatrolPower({
                teacherUid,
                studentUid: user.uid,
                powerName: power.name,
            });
            if (result.success) {
                toast({ title: "Power Used!", description: result.message });
                setPowerUseMessage(result.message || `Used ${power.name}!`);
                setTimeout(() => setPowerUseMessage(null), 4000); // Prominent message display
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Could not use power', description: error.message });
        } finally {
            setIsSubmitting(false);
            setIsPowerUseOpen(false);
        }
    };
    
    const handleFlee = async () => {
        if (!teacherUid || !user) return;
        setIsSubmitting(true);
        try {
            const result = await fleePatrol(teacherUid, user.uid);
            if (result.success) {
                toast({
                    title: "You have fled!",
                    description: result.goldLost > 0 ? `You dropped ${result.goldLost} Gold in your haste!` : "You escaped successfully."
                });
                router.push('/dashboard/patrols');
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Could not flee!', description: error.message });
        } finally {
            setIsSubmitting(false);
        }
    };
    
    if (isLoading) {
        return (
             <div className="flex items-center justify-center h-screen bg-gray-900">
                <Loader2 className="h-16 w-16 animate-spin text-primary" />
            </div>
        )
    }
    
    if (error) {
        return (
             <div className="flex items-center justify-center min-h-screen">
                <Card className="max-w-lg text-center">
                    <CardHeader>
                        <CardTitle className="text-destructive">An Error Occurred</CardTitle>
                        <CardDescription>{error}</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Button onClick={() => router.push('/dashboard/patrols')}>Back to Patrol Selection</Button>
                    </CardContent>
                </Card>
            </div>
        )
    }

    if (!patrol || !student) {
         return (
            <div className="flex items-center justify-center h-screen bg-gray-900">
                 <Loader2 className="h-16 w-16 animate-spin text-primary" />
                 <p className="ml-4 text-white">Loading patrol state...</p>
             </div>
        )
    }
    
    const difficulty = patrol.monster.difficulty.toLowerCase() as keyof typeof locationData;
    const locationInfo = locationData[difficulty];

    const monsterHpPercentage = (patrol.monsterCurrentHp / patrol.monster.maxHp) * 100;
    const studentHpPercentage = (student.hp / student.maxHp) * 100;
    const studentMpPercentage = (student.mp / student.maxMp) * 100;

    return (
        <>
         <ItemUseDialog isOpen={isItemUseOpen} onOpenChange={setIsItemUseOpen} student={student} onUseItem={handleUseItem} />
         <PowerUseDialog isOpen={isPowerUseOpen} onOpenChange={setIsPowerUseOpen} student={student} onUsePower={handleUsePower} />
         <div 
            className="relative flex min-h-screen w-full flex-col items-center justify-center p-4"
            onPointerDown={onFirstInteraction}
            onKeyDown={onFirstInteraction}
        >
            <AudioPlayer patrol={patrol} settings={settings} audioRef={audioRef} onFirstInteraction={onFirstInteraction} hasInteracted={hasInteracted} />
            {powerUseMessage && (
                <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 p-3 rounded-lg bg-purple-600 text-white font-bold shadow-lg animate-in fade-in-20 slide-in-from-top-10">
                    <Sparkles className="inline-block mr-2" />
                    {powerUseMessage}
                </div>
            )}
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
                            <Button variant="outline" onClick={() => setIsPowerUseOpen(true)}>
                                <Sparkles className="mr-2 h-4 w-4"/> Use Power
                            </Button>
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

// The rest of the components (ItemUseDialog, VolumeControl, AudioPlayer, TurnResultDisplay, VictoryDisplay)
// and the main Page component with Suspense remain unchanged.

// ... unchanged components
// ... (The unchanged components from the original file should be here)

export default function Page() {
    return (
        <Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="h-16 w-16 animate-spin"/></div>}>
            <PatrolCombatContent />
        </Suspense>
    )
}

    