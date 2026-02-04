
'use client';

import { useState, useEffect, useCallback, Suspense, useRef, useMemo } from 'react';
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
import { handlePatrolTurn, fleePatrol, type PatrolTurnResult } from '@/ai/flows/patrol-combat-turn';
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
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { PatrolLog } from '@/components/battle/patrol-log';


export interface ActivePatrol {
    monster: Monster;
    question: PatrolQuestion;
    monsterCurrentHp: number;
    startedAt: any;
    damageBuff?: number;
    defenseBuff?: number;
    shieldAmount?: number;
    powerUsersThisRound?: string[];
    queuedDamage?: number;
    usedQuestionIds?: string[];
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

function ItemUseDialog({ isOpen, onOpenChange, student, onUseItem }: { isOpen: boolean, onOpenChange: (open: boolean) => void, student: Student, onUseItem: (itemId: string) => void }) {
    const [consumables, setConsumables] = useState<Boon[]>([]);
    const [isLoadingItems, setIsLoadingItems] = useState(false);
    const [isUsing, setIsUsing] = useState<string | null>(null);

    useEffect(() => {
        if (isOpen && student.teacherUid && student.inventory) {
            const ownedConsumableIds = Object.keys(student.inventory).filter(id => student.inventory![id] > 0);
            if (ownedConsumableIds.length === 0) return;

            setIsLoadingItems(true);
            const itemsQuery = query(collection(db, 'teachers', student.teacherUid, 'boons'), where(documentId(), 'in', ownedConsumableIds));
            const unsubscribe = onSnapshot(itemsQuery, snapshot => {
                const fetchedItems = snapshot.docs
                    .map(doc => ({ id: doc.id, ...doc.data() } as Boon))
                    .filter(item => item.isConsumable && (item.effect.patrolDamageBonus || item.effect.patrolDefenseBonus || item.effect.hpPercent || item.effect.mpPercent));
                setConsumables(fetchedItems);
                setIsLoadingItems(false);
            });
            return () => unsubscribe();
        }
    }, [isOpen, student.teacherUid, student.inventory]);
    
    const handleUse = async (itemId: string) => {
        setIsUsing(itemId);
        await onUseItem(itemId);
        setIsUsing(null);
    }

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <UiDialogContent>
                <DialogHeader>
                    <DialogTitle>Use an Item</DialogTitle>
                </DialogHeader>
                <ScrollArea className="max-h-[60vh] -mx-6 px-6">
                    <div className="space-y-3 py-4">
                        {isLoadingItems && <Loader2 className="h-6 w-6 animate-spin mx-auto" />}
                        {!isLoadingItems && consumables.length === 0 && <p className="text-muted-foreground text-center">You have no usable patrol items.</p>}
                        {consumables.map(item => (
                            <div key={item.id} className="flex items-center justify-between p-2 border rounded-md">
                                <div className="flex items-center gap-3">
                                    <Image src={item.imageUrl} alt={item.name} width={40} height={40} className="rounded-md" />
                                    <div>
                                        <p className="font-bold">{item.name}</p>
                                        <p className="text-xs text-muted-foreground">{item.description}</p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                     <span className="font-bold text-lg">{student.inventory?.[item.id] || 0}x</span>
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

function PowerUseDialog({ isOpen, onOpenChange, student, onUsePower, hasUsedPowerThisRound }: { isOpen: boolean; onOpenChange: (open: boolean) => void; student: Student; onUsePower: (power: PatrolPower) => Promise<void>; hasUsedPowerThisRound: boolean; }) {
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
                                        <Button size="sm" onClick={() => handleUse(power)} disabled={!canAfford || !!isUsing || hasUsedPowerThisRound}>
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

function VolumeControl({ audioRef, onFirstInteraction, hasInteracted }: { audioRef: React.RefObject<HTMLAudioElement>; onFirstInteraction: () => void; hasInteracted: boolean; }) {
    const [volume, setVolume] = useState(hasInteracted ? 20 : 0); 

    const handleVolumeChange = (value: number[]) => {
        if (!hasInteracted) onFirstInteraction();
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
    const musicUrl = patrol && settings?.music?.[patrol.monster.difficulty.toLowerCase() as keyof typeof settings.music];
    
    useEffect(() => {
        const audio = audioRef.current;
        if (!audio || !musicUrl) return;

        if (audio.src !== musicUrl) {
            audio.src = musicUrl;
        }
        if (hasInteracted) {
             audio.play().catch(e => console.error("Audio play failed:", e));
        }
        
        return () => {
            audio.pause();
        };
    }, [musicUrl, audioRef, hasInteracted]);
    
    return (
        <>
            <audio ref={audioRef} loop />
            {musicUrl && <VolumeControl audioRef={audioRef} onFirstInteraction={onFirstInteraction} hasInteracted={hasInteracted} />}
        </>
    );
}

const TurnResultDisplay = ({ result, onContinue, onFlee }: { result: PatrolTurnResult, onContinue: () => void, onFlee: () => void }) => (
    <Card className="text-center p-4 space-y-4 animate-in fade-in-50 bg-card/80 backdrop-blur-sm">
        <CardHeader>
            <CardTitle>Round Result</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
            <p>Your answer was <span className="font-bold">{(result.score || 0) * 100}% correct</span>.</p>
            <p className="text-lg">{result.feedback}</p>
            <div className="grid grid-cols-2 gap-4 text-center">
                <div className="p-2 bg-green-900/50 rounded">
                    <p className="text-sm">Damage Dealt</p>
                    <p className="text-2xl font-bold">{result.damageDealt || 0}</p>
                </div>
                <div className="p-2 bg-red-900/50 rounded">
                    <p className="text-sm">Damage Taken</p>
                    <p className="text-2xl font-bold">{result.damageTaken || 0}</p>
                </div>
            </div>
            {result.monsterPowerUsed && (
                <div className="p-2 bg-purple-900/50 rounded">
                    <p className="font-bold text-purple-300">{result.monsterPowerUsed.name}</p>
                    <p className="text-sm">{result.monsterPowerUsed.description}</p>
                </div>
            )}
        </CardContent>
        <CardFooter className="flex justify-center gap-4">
            <Button onClick={onContinue}>Continue</Button>
            <Button variant="destructive" onClick={onFlee}>Flee</Button>
        </CardFooter>
    </Card>
);

const VictoryDisplay = ({ result, router }: { result: PatrolTurnResult, router: any }) => (
    <Card className="text-center p-4 space-y-4 animate-in fade-in-50 bg-card/80 backdrop-blur-sm">
        <CardHeader>
            <Trophy className="h-16 w-16 text-yellow-400 mx-auto"/>
            <CardTitle className="text-4xl font-headline">Victory!</CardTitle>
            <CardDescription>You have defeated the {result.monsterName}!</CardDescription>
        </CardHeader>
        <CardContent>
            <div className="p-4 rounded-lg bg-green-100 dark:bg-green-900/50 text-center">
                <h4 className="font-semibold">Rewards</h4>
                <div className="flex justify-center gap-6 text-xl font-bold mt-2">
                    <span className="flex items-center gap-2 text-yellow-500"><Star className="h-6 w-6"/> +{result.xpGained || 0} XP</span>
                    <span className="flex items-center gap-2 text-amber-600"><Coins className="h-6 w-6"/> +{result.goldGained || 0} Gold</span>
                </div>
            </div>
        </CardContent>
        <CardFooter>
            <Button onClick={() => router.push(`/dashboard/patrols/summary/${result.summaryId}`)}>View Summary</Button>
        </CardFooter>
    </Card>
);

const DefeatDisplay = ({ result, monsterName, router }: { result: { summaryId?: string; defeatText?: string }, monsterName: string, router: any }) => (
    <Card className="text-center p-4 space-y-4 animate-in fade-in-50 bg-card/80 backdrop-blur-sm">
        <CardHeader>
            <Skull className="h-16 w-16 text-destructive mx-auto"/>
            <CardTitle className="text-4xl font-headline">Defeated!</CardTitle>
            <CardDescription>You were overcome by the {monsterName}.</CardDescription>
        </CardHeader>
        <CardContent>
            {result.defeatText && (
                <blockquote className="p-4 bg-secondary border-l-4 border-muted-foreground italic">
                    "{result.defeatText}"
                </blockquote>
            )}
        </CardContent>
        <CardFooter>
            <Button onClick={() => router.push(`/dashboard/patrols/summary/${result.summaryId}`)}>
                View Summary
            </Button>
        </CardFooter>
    </Card>
);

const DrawDisplay = ({ result, router }: { result: PatrolTurnResult, router: any }) => (
    <Card className="text-center p-4 space-y-4 animate-in fade-in-50 bg-card/80 backdrop-blur-sm border-2 border-amber-500">
        <CardHeader>
            <div className="flex justify-center"><Swords className="h-16 w-16 text-amber-500"/></div>
            <CardTitle className="text-4xl font-headline">A Valiant End!</CardTitle>
            <CardDescription>You defeated the {result.monsterName}, but fell in the same moment.</CardDescription>
        </CardHeader>
        <CardContent>
            {result.defeatText && (
                <blockquote className="p-4 bg-secondary border-l-4 border-muted-foreground italic">
                    "{result.defeatText}"
                </blockquote>
            )}
            <div className="mt-4 p-4 rounded-lg bg-yellow-100 dark:bg-yellow-900/50 text-center">
                <h4 className="font-semibold">Rewards for your Sacrifice</h4>
                <div className="flex justify-center gap-6 text-xl font-bold mt-2">
                    <span className="flex items-center gap-2 text-yellow-500"><Star className="h-6 w-6"/> +{result.xpGained || 0} XP</span>
                    <span className="flex items-center gap-2 text-amber-600"><Coins className="h-6 w-6"/> +{result.goldGained || 0} Gold</span>
                </div>
                 <p className="text-xs text-muted-foreground mt-2">(50% of the victor's prize)</p>
            </div>
        </CardContent>
        <CardFooter>
            <Button onClick={() => router.push(`/dashboard/patrols/summary/${result.summaryId}`)}>View Summary</Button>
        </CardFooter>
    </Card>
);

function PatrolCombatUI({ 
    student,
    patrol,
    teacherUid,
    user,
    answer,
    setAnswer,
    isSubmitting,
    handleSubmitAnswer,
    onFleeClick,
    onItemClick,
    onPowerClick,
    hasUsedPowerThisRound,
}: { 
    student: Student;
    patrol: ActivePatrol;
    teacherUid: string;
    user: User;
    answer: string;
    setAnswer: (value: string) => void;
    isSubmitting: boolean;
    handleSubmitAnswer: () => void;
    onFleeClick: () => void;
    onItemClick: () => void;
    onPowerClick: () => void;
    hasUsedPowerThisRound: boolean;
}) {
    const { toast } = useToast();
    const monsterHpPercentage = (patrol.monsterCurrentHp / patrol.monster.maxHp) * 100;
    const studentHpPercentage = (student.hp / student.maxHp) * 100;
    const studentMpPercentage = (student.mp / student.maxMp) * 100;

    const enabledPowers = patrol.monster.powers ? Object.entries(patrol.monster.powers).filter(([, power]) => power?.isEnabled) : [];
    
    return (
        <div className="w-full h-full flex flex-col gap-6">
            <div className="flex-grow grid grid-cols-1 lg:grid-cols-3 gap-6 min-h-0">
                <div className="lg:col-span-2 min-h-0 flex flex-col">
                    <Card className="bg-card/80 backdrop-blur-sm h-full flex flex-col">
                        <CardHeader className="flex-grow flex items-center justify-center p-6">
                            <p className="text-4xl font-semibold text-center">{patrol.question.text}</p>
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
                                className="text-base w-full h-full resize-none min-h-[150px]"
                                disabled={isSubmitting}
                            />
                        </CardContent>
                        <CardFooter className="flex justify-between items-center">
                            <Button variant="destructive" onClick={onFleeClick} className="bg-red-800/80">Flee</Button>
                            <Button size="lg" disabled={isSubmitting} onClick={handleSubmitAnswer}>
                                {isSubmitting ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Send className="mr-2 h-5 w-5"/>}
                                Submit Answer
                            </Button>
                        </CardFooter>
                    </Card>
                </div>
                <div className="lg:col-span-1 flex flex-col gap-6">
                    <Card className="bg-card/80 backdrop-blur-sm text-center">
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
                             <div className="mt-4 space-y-2 text-left">
                                <Accordion type="single" collapsible>
                                    <AccordionItem value="item-1">
                                        <AccordionTrigger>View Monster Stats</AccordionTrigger>
                                        <AccordionContent className="space-y-3 pt-2">
                                            <div className="flex justify-between text-sm">
                                                <Label className="font-semibold flex items-center gap-1"><Zap className="h-4 w-4"/> Base Damage</Label>
                                                <span>{patrol.monster.baseDamage}</span>
                                            </div>
                                            <div className="flex justify-between text-sm">
                                                 <Label className="font-semibold flex items-center gap-1"><Shield className="h-4 w-4"/> Vulnerability</Label>
                                                <span>{patrol.monster.vulnerability}%</span>
                                            </div>
                                            {enabledPowers.length > 0 && (
                                                <div className="space-y-2 pt-2 border-t">
                                                    <h4 className="font-semibold text-sm">Special Powers</h4>
                                                    <ul className="space-y-1 text-xs text-muted-foreground">
                                                        {enabledPowers.map(([key, power]) => (
                                                            <li key={key}>
                                                                <p><strong>{key.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase())}</strong>: {power!.chance}% chance, {power!.value}d3 effect</p>
                                                            </li>
                                                        ))}
                                                    </ul>
                                                </div>
                                            )}
                                        </AccordionContent>
                                    </AccordionItem>
                                </Accordion>
                            </div>
                        </CardContent>
                    </Card>
                    <PatrolLog teacherUid={teacherUid} studentUid={student.uid} />
                </div>
            </div>
             <div className="flex-shrink-0">
                <Card className="bg-card/80 backdrop-blur-sm">
                    <CardHeader>
                        <CardTitle className="text-center">{student.characterName}</CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-2 md:grid-cols-4 gap-4 items-center">
                        <div className="col-span-2 grid grid-cols-2 gap-4">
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
                        </div>
                        <div className="col-span-2 grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
                             <div className="space-y-2">
                                <Label className="flex items-center justify-center gap-2"><Swords className="text-gray-400"/> Base Attack</Label>
                                 <p className="text-2xl font-bold">{student.level * 5}</p>
                             </div>
                             <div className="space-y-2">
                                <Label className="flex items-center justify-center gap-2 text-yellow-500"><Shield/> Damage Buff</Label>
                                 <p className="text-2xl font-bold">{patrol.damageBuff || 0}</p>
                             </div>
                             <div className="space-y-2">
                                <Label className="flex items-center justify-center gap-2"><Shield className="text-gray-400"/> Defense Buff</Label>
                                 <p className="text-2xl font-bold">{patrol.defenseBuff || 0}</p>
                             </div>
                            <div className="space-y-2">
                                <Label className={cn("flex items-center justify-center gap-2", (patrol.shieldAmount || 0) > 0 && "text-sky-400")}><Shield/> Shield</Label>
                                <p className={cn("text-2xl font-bold", (patrol.shieldAmount || 0) > 0 && "animate-pulse text-sky-400")}>{patrol.shieldAmount || 0}</p>
                            </div>
                         </div>
                    </CardContent>
                     <CardFooter className="justify-center gap-4 pt-4">
                        <Button variant="outline" onClick={onPowerClick} disabled={isSubmitting || hasUsedPowerThisRound}>
                            <Sparkles className="mr-2 h-4 w-4"/> Use Power
                        </Button>
                        <Button variant="outline" onClick={onItemClick} disabled={isSubmitting}>
                            <Book className="mr-2 h-4 w-4"/> Use Item
                        </Button>
                    </CardFooter>
                </Card>
            </div>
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
    
    // UI State
    const [turnResult, setTurnResult] = useState<PatrolTurnResult | null>(null);
    const [defeatInfo, setDefeatInfo] = useState<{ summaryId: string, defeatText: string } | null>(null);
    const [drawInfo, setDrawInfo] = useState<PatrolTurnResult | null>(null);
    const [victorySummary, setVictorySummary] = useState<PatrolTurnResult | null>(null);
    const [answer, setAnswer] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    
    const audioRef = useRef<HTMLAudioElement>(null);
    const [hasInteracted, setHasInteracted] = useState(false);

    // Dialog state
    const [isItemUseOpen, setIsItemUseOpen] = useState(false);
    const [isPowerUseOpen, setIsPowerUseOpen] = useState(false);
    const [isFleeConfirmOpen, setIsFleeConfirmOpen] = useState(false);
    const [isFleeing, setIsFleeing] = useState(false);
    
    const [powerUseMessage, setPowerUseMessage] = useState<string | null>(null);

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
        let unsubPatrol: () => void;

        const setupListeners = async () => {
            setIsLoading(true);
            try {
                const settingsData = await getPatrolSettings(teacherUid);
                setSettings(settingsData);

                const studentRef = doc(db, 'teachers', teacherUid, 'students', user.uid);
                unsubStudent = onSnapshot(studentRef, (docSnap) => {
                    if (docSnap.exists()) setStudent({ uid: docSnap.id, ...docSnap.data() } as Student);
                });

                const patrolRef = doc(db, 'teachers', teacherUid, 'students', user.uid, 'patrols', 'active_patrol');
                unsubPatrol = onSnapshot(patrolRef, (docSnap) => {
                    if (docSnap.exists()) {
                        setPatrol(docSnap.data() as ActivePatrol);
                    } else if (!isSubmitting && !victorySummary && !defeatInfo && !drawInfo) {
                       setError("Your patrol session could not be found. It may have ended.");
                    }
                });
            } catch (err: any) {
                setError(err.message || "Failed to load patrol data.");
            } finally {
                setIsLoading(false);
            }
        };

        setupListeners();
        return () => {
            unsubStudent?.();
            unsubPatrol?.();
        };
    }, [teacherUid, user, isSubmitting, victorySummary, defeatInfo, drawInfo]);


    const handleSubmitAnswer = useCallback(async () => {
        if (!answer.trim() || !teacherUid || !user) {
            toast({
                variant: 'destructive',
                title: 'No Answer',
                description: 'Please provide an answer to the question.',
            });
            return;
        }

        onFirstInteraction();
        setIsSubmitting(true);
        setTurnResult(null);
        setDrawInfo(null);

        try {
            const result = await handlePatrolTurn({
                teacherUid,
                studentUid: user.uid,
                answer,
            });
            
            setAnswer('');

            if (result.success) {
                if (result.outcome === 'draw') {
                    setDrawInfo(result);
                } else if (result.outcome === 'defeat') {
                    setDefeatInfo({ summaryId: result.summaryId!, defeatText: result.defeatText! });
                } else if (result.outcome === 'victory') {
                    setVictorySummary(result);
                } else {
                    setTurnResult(result);
                }
            } else {
                throw new Error(result.error);
            }
        } catch (err: any) {
            toast({ variant: 'destructive', title: 'Action Failed', description: err.message });
            setIsSubmitting(false); // Only reset on error
        }
    }, [answer, toast, teacherUid, user, onFirstInteraction]);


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
                setPowerUseMessage(result.message || `Used ${power.name}!`);
                setTimeout(() => setPowerUseMessage(null), 4000);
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
        setIsFleeing(true);
        try {
            const result = await fleePatrol(teacherUid, user.uid);
            if (result.success) {
                toast({
                    title: 'Fled from Battle',
                    description: result.goldLost > 0 ? `In your haste, you dropped ${result.goldLost} Gold!` : 'You escaped safely!',
                });
                router.push('/dashboard/patrols');
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Could not flee', description: error.message });
            setIsFleeing(false);
        }
        setIsFleeConfirmOpen(false);
    };

    const hasUsedPowerThisRound = useMemo(() => {
        if (!patrol?.powerUsersThisRound || !user) return false;
        return patrol.powerUsersThisRound.includes(user.uid);
    }, [patrol, user]);
    
    if (isLoading) {
        return (
            <div className="flex items-center justify-center min-h-screen">
                <Loader2 className="h-16 w-16 animate-spin text-primary" />
            </div>
        )
    }
    
    if (error) {
        return (
            <div className="flex items-center justify-center min-h-screen">
                <Card className="max-w-lg text-center">
                    <CardHeader><CardTitle>Error</CardTitle><CardDescription>{error}</CardDescription></CardHeader>
                    <CardContent><Button onClick={() => router.push('/dashboard/patrols')}>Back to Patrol Selection</Button></CardContent>
                </Card>
            </div>
        )
    }

    if (!patrol || !student) {
         return (
            <div className="flex items-center justify-center min-h-screen">
                <p>Loading patrol session...</p>
            </div>
        )
    }
    
    const difficulty = patrol.monster.difficulty.toLowerCase() as keyof typeof locationData;
    const locationInfo = locationData[difficulty];

    return (
        <>
        <AlertDialog open={isFleeConfirmOpen} onOpenChange={setIsFleeConfirmOpen}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Are you sure you want to flee?</AlertDialogTitle>
                    <AlertDialogDescription>
                        You will escape the battle, but you may lose some gold in your haste! You will not receive any rewards for this patrol.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={isFleeing}>Stay and Fight</AlertDialogCancel>
                    <AlertDialogAction onClick={handleFlee} disabled={isFleeing} className="bg-destructive hover:bg-destructive/90">
                        {isFleeing && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}
                        Flee Battle
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
         <ItemUseDialog isOpen={isItemUseOpen} onOpenChange={setIsItemUseOpen} student={student} onUseItem={handleUseItem} />
         <PowerUseDialog isOpen={isPowerUseOpen} onOpenChange={setIsPowerUseOpen} student={student} onUsePower={handleUsePower} hasUsedPowerThisRound={hasUsedPowerThisRound} />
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

             {turnResult === null && !victorySummary && !defeatInfo && !drawInfo ? (
                 <PatrolCombatUI 
                    student={student}
                    patrol={patrol}
                    teacherUid={teacherUid!}
                    user={user!}
                    answer={answer}
                    setAnswer={setAnswer}
                    isSubmitting={isSubmitting}
                    handleSubmitAnswer={handleSubmitAnswer}
                    onFleeClick={() => setIsFleeConfirmOpen(true)}
                    onItemClick={() => setIsItemUseOpen(true)}
                    onPowerClick={() => setIsPowerUseOpen(true)}
                    hasUsedPowerThisRound={hasUsedPowerThisRound}
                 />
            ) : victorySummary ? (
                <VictoryDisplay result={victorySummary} router={router} />
            ) : defeatInfo ? (
                <DefeatDisplay result={defeatInfo} monsterName={patrol.monster.name} router={router} />
            ) : drawInfo ? (
                <DrawDisplay result={drawInfo} router={router} />
            ) : (
                turnResult && <TurnResultDisplay result={turnResult} onContinue={handleContinue} onFlee={() => setIsFleeConfirmOpen(true)} />
            )}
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

```
- src/app/teacher/patrols/page.tsx:
```tsx

'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { ArrowLeft, PlusCircle, Trash2, Edit, Loader2, Save, Sparkles, Upload, Dna, Settings, ShieldAlert, Star, Coins, Music, RefreshCcw, X } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, db, app } from '@/lib/firebase';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { v4 as uuidv4 } from 'uuid';
import { collection, onSnapshot, query, where, orderBy, doc, getDoc, addDoc, updateDoc, deleteDoc, writeBatch } from 'firebase/firestore';
import type { PatrolQuestion, PatrolSettings, PatrolSection } from '@/lib/patrols';
import { 
    getPatrolSettings, 
    updatePatrolSettings, 
    addPatrolQuestion, 
    updatePatrolQuestion, 
    deletePatrolQuestion,
    createPatrolSection,
    updatePatrolSection,
    deletePatrolSection,
    togglePatrolSectionActive
} from '@/ai/flows/manage-patrols';
import { resetAllPatrolCounts } from '@/ai/flows/manage-duels';
import { generatePatrolQuestions } from '@/ai/flows/patrol-question-generator';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { cn } from '@/lib/utils';
import Papa from 'papaparse';
import { useGuild } from '@/context/GuildContext';


const gradeLevels = ['Kindergarten', '1st Grade', '2nd Grade', '3rd Grade', '4th Grade', '5th Grade', '6th Grade', '7th Grade', '8th Grade', '9th Grade', '10th Grade', '11th Grade', '12th Grade'];


function QuestionEditor({ isOpen, onOpenChange, question, sectionId, onSave, isSaving }: { 
    isOpen: boolean, 
    onOpenChange: (open: boolean) => void, 
    question: Partial<PatrolQuestion> | null, 
    sectionId: string,
    onSave: (q: Partial<PatrolQuestion>) => void, 
    isSaving: boolean 
}) {
    const [currentQuestion, setCurrentQuestion] = useState<Partial<PatrolQuestion>>({});

    useEffect(() => {
        if (isOpen) {
            setCurrentQuestion(question || { difficulty: 'Meadows', text: '', idealAnswer: '', keywords: '', sectionId });
        }
    }, [isOpen, question, sectionId]);

    const handleFieldChange = (field: keyof PatrolQuestion, value: any) => {
        setCurrentQuestion(prev => ({ ...prev, [field]: value }));
    };

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{question?.id ? 'Edit Question' : 'Add New Question'}</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 py-4">
                    <div className="space-y-2">
                        <Label htmlFor="q-text">Question</Label>
                        <Textarea id="q-text" value={currentQuestion.text || ''} onChange={e => handleFieldChange('text', e.target.value)} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="q-answer">Ideal Answer</Label>
                        <Textarea id="q-answer" value={currentQuestion.idealAnswer || ''} onChange={e => handleFieldChange('idealAnswer', e.target.value)} />
                    </div>
                     <div className="space-y-2">
                        <Label htmlFor="q-keywords">Keywords (Optional, comma-separated)</Label>
                        <Input id="q-keywords" value={currentQuestion.keywords || ''} onChange={e => handleFieldChange('keywords', e.target.value)} />
                    </div>
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                    <Button onClick={() => onSave(currentQuestion)} disabled={isSaving}>
                        {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}
                        Save
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}


export default function ManagePatrolsPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [teacher, setTeacher] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [settings, setSettings] = useState<PatrolSettings | null>(null);
    const [questions, setQuestions] = useState<PatrolQuestion[]>([]);
    const [sections, setSections] = useState<PatrolSection[]>([]);
    
    // Dialog states
    const [isQuestionEditorOpen, setIsQuestionEditorOpen] = useState(false);
    const [editingQuestion, setEditingQuestion] = useState<PatrolQuestion | null>(null);
    const [questionToDelete, setQuestionToDelete] = useState<PatrolQuestion | null>(null);
    const [isSectionDialogOpen, setIsSectionDialogOpen] = useState(false);
    const [editingSection, setEditingSection] = useState<PatrolSection | null>(null);
    const [sectionToDelete, setSectionToDelete] = useState<PatrolSection | null>(null);
    const [newSectionForDifficulty, setNewSectionForDifficulty] = useState<PatrolSection['difficulty'] | null>(null);

    const [isSaving, setIsSaving] = useState(false);
    
    const [aiSubject, setAiSubject] = useState('');
    const [aiGradeLevel, setAiGradeLevel] = useState('');
    const [aiNumQuestions, setAiNumQuestions] = useState<number | string>(3);
    const [aiTargetSectionId, setAiTargetSectionId] = useState('');
    const [isGeneratingQuestions, setIsGeneratingQuestions] = useState(false);

    const [csvTargetSectionId, setCsvTargetSectionId] = useState('');
    const [isUploadingCsv, setIsUploadingCsv] = useState(false);
    
    const [isResettingPatrols, setIsResettingPatrols] = useState(false);
    
    const [activeTab, setActiveTab] = useState<'Meadows' | 'Badlands' | 'Mountains'>('Meadows');

    const [sectionName, setSectionName] = useState('');
    const { activeGuild } = useGuild();
    const [mainTeacherUid, setMainTeacherUid] = useState<string | null>(null);

    // Music state
    const [musicFiles, setMusicFiles] = useState<{ [key: string]: File | null }>({
        meadows: null,
        badlands: null,
        mountains: null,
    });
    const [isUploadingMusic, setIsUploadingMusic] = useState<string | null>(null);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async user => {
            if (user) {
                setTeacher(user);
                const teacherDocRef = doc(db, 'teachers', user.uid);
                const teacherDocSnap = await getDoc(teacherDocRef);
                if (teacherDocSnap.exists() && teacherDocSnap.data().accountType === 'co-teacher') {
                    setMainTeacherUid(teacherDocSnap.data().mainTeacherUid);
                } else {
                    setMainTeacherUid(user.uid);
                }
            } else {
                router.push('/teacher/login');
            }
        });
        return () => unsubscribe();
    }, [router]);

    useEffect(() => {
        if (!mainTeacherUid) return;
        
        getPatrolSettings(mainTeacherUid).then(setSettings).finally(() => setIsLoading(false));
        
        const qSections = query(collection(db, 'teachers', mainTeacherUid, 'patrolSections'), orderBy('name', 'asc'));
        const unsubSections = onSnapshot(qSections, (snapshot) => {
            setSections(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PatrolSection)));
        });

        const qQuestions = query(collection(db, 'teachers', mainTeacherUid, 'patrolQuestions'));
        const unsubQuestions = onSnapshot(qQuestions, (snapshot) => {
            setQuestions(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PatrolQuestion)));
        });

        return () => {
            unsubSections();
            unsubQuestions();
        }
    }, [mainTeacherUid]);
    
    const handleSettingsChange = (field: keyof PatrolSettings, value: any) => {
        if (!settings) return;
        
        const deepClone = JSON.parse(JSON.stringify(settings));

        if (field === 'rewards') {
            const [parent, child] = value.key.split('.');
            if (deepClone.rewards && deepClone.rewards[parent as keyof typeof deepClone.rewards]) {
                (deepClone.rewards[parent as keyof typeof deepClone.rewards] as any)[child] = value.value;
            }
        } else if (field === 'loot') {
            if (deepClone.loot) {
                (deepClone.loot as any)[value.key as keyof PatrolSettings['loot']] = value.value;
            }
        } else if (field === 'music') {
             if (!deepClone.music) deepClone.music = { meadows: '', badlands: '', mountains: '' };
            (deepClone.music as any)[value.key] = value.value;
        } else if (field === 'scoreBonuses') {
             if (!deepClone.scoreBonuses) deepClone.scoreBonuses = { isEnabled: false, bonus60to70: 0, bonus70to80: 0, bonus80to90: 0, bonus90to99: 0, bonus100: 0 };
            (deepClone.scoreBonuses as any)[value.key] = value.value;
        }
        else {
            (deepClone as any)[field] = value;
        }
        setSettings(deepClone);
    };

    const handleMusicUpload = async (difficulty: 'meadows' | 'badlands' | 'mountains') => {
        const file = musicFiles[difficulty];
        if (!file || !mainTeacherUid) {
            toast({ variant: 'destructive', title: 'No File Selected' });
            return;
        }

        setIsUploadingMusic(difficulty);
        try {
            const storage = getStorage(app);
            const musicId = uuidv4();
            const storageRef = ref(storage, `patrol-music/${mainTeacherUid}/${musicId}`);
            
            await uploadBytes(storageRef, file);
            const downloadUrl = await getDownloadURL(storageRef);

            const newMusicSettings = {
                ...settings?.music,
                [difficulty]: downloadUrl
            };

            const result = await updatePatrolSettings(mainTeacherUid, { music: newMusicSettings });
            if (!result.success) throw new Error(result.error);

            toast({ title: 'Upload Successful!', description: `${difficulty} music has been updated.` });
            
            setMusicFiles(prev => ({ ...prev, [difficulty]: null }));
        } catch (error: any) {
            console.error("Error uploading music:", error);
            toast({ variant: 'destructive', title: 'Upload Failed', description: error.message });
        } finally {
            setIsUploadingMusic(null);
        }
    };

    const handleSaveSettings = async () => {
        if (!mainTeacherUid || !settings) return;
        setIsSaving(true);
        const result = await updatePatrolSettings(mainTeacherUid, settings);
        if (result.success) {
            toast({ title: 'Settings Saved' });
        } else {
            toast({ variant: 'destructive', title: 'Error', description: result.error });
        }
        setIsSaving(false);
    };
    
    const handleSaveQuestion = async (questionData: Partial<PatrolQuestion>) => {
        if (!mainTeacherUid) return;
        setIsSaving(true);
        try {
            if (questionData.id) {
                await updatePatrolQuestion(mainTeacherUid, questionData as PatrolQuestion);
            } else {
                await addPatrolQuestion(mainTeacherUid, questionData as Omit<PatrolQuestion, 'id'>);
            }
            toast({ title: 'Question Saved' });
            setIsQuestionEditorOpen(false);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsSaving(false);
        }
    };
    
    const handleDeleteQuestion = async () => {
        if (!mainTeacherUid || !questionToDelete) return;
        setIsSaving(true);
        try {
            await deletePatrolQuestion(mainTeacherUid, questionToDelete.id, questionToDelete.sectionId);
            toast({ title: 'Question Deleted' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsSaving(false);
            setQuestionToDelete(null);
        }
    };

    const handleSaveSection = async () => {
        if (!mainTeacherUid || !activeGuild) return;
        if (!sectionName.trim()) {
            toast({ variant: 'destructive', title: 'Name required' });
            return;
        }
        setIsSaving(true);
        try {
            if (editingSection) {
                await updatePatrolSection(mainTeacherUid, editingSection.id, sectionName);
            } else if (newSectionForDifficulty) {
                await createPatrolSection(mainTeacherUid, sectionName, newSectionForDifficulty);
            }
            toast({ title: 'Section saved' });
            setIsSectionDialogOpen(false);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsSaving(false);
        }
    };
    
    const handleDeleteSection = async () => {
        if (!mainTeacherUid || !sectionToDelete) return;
        setIsSaving(true);
        try {
            await deletePatrolSection(mainTeacherUid, sectionToDelete.id);
            toast({ title: 'Section deleted' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsSaving(false);
            setSectionToDelete(null);
        }
    };

    const handleToggleSectionActive = async (section: PatrolSection) => {
        if (!mainTeacherUid) return;
        setIsSaving(true);
        try {
            await togglePatrolSectionActive(mainTeacherUid, section.id, !section.isActive);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsSaving(false);
        }
    };
    
    const handleGenerateQuestions = async () => {
        if (!aiSubject || !aiGradeLevel || !aiNumQuestions || !settings || !aiTargetSectionId) {
            toast({ variant: 'destructive', title: 'Missing Info', description: 'Please provide a subject, grade, number of questions, and target section.' });
            return;
        }
        setIsGeneratingQuestions(true);
        try {
            const results = await generatePatrolQuestions({
                subject: aiSubject,
                gradeLevel: aiGradeLevel,
                numQuestions: Number(aiNumQuestions),
                sensitivity: settings.aiGradingSensitivity || 'Standard',
                difficulty: activeTab,
            });
            const questionPromises = results.map(q => addPatrolQuestion(teacher!.uid, { ...q, difficulty: activeTab, sectionId: aiTargetSectionId }));
            await Promise.all(questionPromises);
            toast({ title: 'Questions Generated!', description: `${results.length} questions have been added to the selected section.` });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Generation Failed', description: error.message });
        } finally {
            setIsGeneratingQuestions(false);
        }
    }
    
    const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
        if (!csvTargetSectionId) {
            toast({ variant: 'destructive', title: 'No Section Selected', description: 'Please choose a target section for the CSV import.' });
            event.target.value = '';
            return;
        }

        const file = event.target.files?.[0];
        if (!file || !teacher) return;

        setIsUploadingCsv(true);

        Papa.parse<any>(file, {
            header: true,
            skipEmptyLines: true,
            complete: async (results) => {
                const requiredHeaders = ['Question', 'Answer', 'Keywords'];
                const fileHeaders = results.meta.fields || [];

                if (!requiredHeaders.every(h => fileHeaders.includes(h))) {
                    toast({
                        variant: 'destructive',
                        title: 'Invalid CSV Headers',
                        description: `CSV must contain headers: ${requiredHeaders.join(', ')}`,
                        duration: 8000,
                    });
                    setIsUploadingCsv(false);
                    return;
                }
                
                let questionsAdded = 0;
                for (const row of results.data) {
                    const questionText = row.Question?.trim();
                    const idealAnswer = row.Answer?.trim();
                    if (!questionText || !idealAnswer) continue;
                    
                    try {
                        const result = await addPatrolQuestion(teacher.uid, {
                            text: questionText,
                            idealAnswer: idealAnswer,
                            keywords: row.Keywords?.trim() || '',
                            difficulty: activeTab,
                            sectionId: csvTargetSectionId,
                        });
                        if (result.success) questionsAdded++;
                    } catch (e) { /* ignore individual failures */ }
                }

                toast({
                    title: 'CSV Import Complete',
                    description: `${questionsAdded} questions were added to the selected section.`
                });
                setIsUploadingCsv(false);
            },
            error: (error: any) => {
                toast({ variant: 'destructive', title: 'CSV Parsing Error', description: error.message });
                setIsUploadingCsv(false);
            }
        });
        event.target.value = '';
    };

    const handleResetPatrols = async () => {
        if (!teacher) return;
        setIsResettingPatrols(true);
        try {
            const result = await resetAllPatrolCounts(teacher.uid);
            if (result.success) {
                toast({ title: 'Patrols Reset', description: result.message });
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
             toast({ variant: 'destructive', title: 'Reset Failed', description: error.message });
        } finally {
            setIsResettingPatrols(false);
        }
    };
    
    const sectionsForTab = useMemo(() => sections.filter(s => s.difficulty === activeTab && s.guildId === activeGuild?.id), [sections, activeTab, activeGuild]);

    if (isLoading || !settings) {
        return (
            <div className="flex min-h-screen w-full flex-col bg-muted/40">
                <TeacherHeader />
                <main className="flex-1 p-4 md:p-6 lg:p-8"><Loader2 className="mx-auto h-12 w-12 animate-spin" /></main>
            </div>
        )
    }

    return (
        <>
            <QuestionEditor 
                isOpen={isQuestionEditorOpen} 
                onOpenChange={setIsQuestionEditorOpen} 
                question={editingQuestion}
                sectionId={editingQuestion?.sectionId || ''} 
                onSave={handleSaveQuestion} 
                isSaving={isSaving} 
            />
            <AlertDialog open={!!questionToDelete} onOpenChange={() => setQuestionToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete this question?</AlertDialogTitle>
                        <AlertDialogDescription>This action cannot be undone.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDeleteQuestion} disabled={isSaving} className="bg-destructive hover:bg-destructive/90">
                           {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : null} Delete
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            <Dialog open={isSectionDialogOpen} onOpenChange={setIsSectionDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{editingSection ? 'Edit Section Name' : `Create New ${newSectionForDifficulty} Section`}</DialogTitle>
                    </DialogHeader>
                    <div className="py-4">
                        <Label htmlFor="section-name">Section Name</Label>
                        <Input id="section-name" value={sectionName} onChange={(e) => setSectionName(e.target.value)} placeholder="e.g., Unit 3: Ecosystems"/>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsSectionDialogOpen(false)}>Cancel</Button>
                        <Button onClick={handleSaveSection} disabled={isSaving}>
                            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}
                            Save
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            <AlertDialog open={!!sectionToDelete} onOpenChange={() => setSectionToDelete(null)}>
                 <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete section "{sectionToDelete?.name}"?</AlertDialogTitle>
                        <AlertDialogDescription>This will delete the section and all questions within it. This action is irreversible.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDeleteSection} disabled={isSaving} className="bg-destructive hover:bg-destructive/90">
                           {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : null} Delete
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <div className="flex min-h-screen w-full flex-col bg-muted/40">
                <TeacherHeader />
                <main className="flex-1 p-4 md:p-6 lg:p-8">
                    <div className="w-full max-w-5xl mx-auto space-y-6">
                        <Button variant="outline" onClick={() => router.push('/teacher/dashboard')}>
                            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Podium
                        </Button>
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2"><Settings/> Patrol Settings</CardTitle>
                                <CardDescription>Configure the rules for student patrols.</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-6">
                                <div className="flex items-center space-x-2">
                                    <Switch id="patrol-enabled" checked={settings.isPatrolsEnabled} onCheckedChange={(val) => handleSettingsChange('isPatrolsEnabled', val)} />
                                    <Label htmlFor="patrol-enabled" className="text-base font-semibold">Patrols are {settings.isPatrolsEnabled ? 'Enabled' : 'Disabled'}</Label>
                                </div>
                                <div className="flex items-end gap-4">
                                    <div className="space-y-2 max-w-xs flex-grow">
                                        <Label htmlFor="daily-limit">Daily Patrol Limit</Label>
                                        <Input id="daily-limit" type="number" value={settings.dailyPatrolLimit || ''} onChange={e => handleSettingsChange('dailyPatrolLimit', Number(e.target.value))} />
                                    </div>
                                    <Button variant="secondary" onClick={handleResetPatrols} disabled={isResettingPatrols}>
                                        {isResettingPatrols ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCcw className="mr-2 h-4 w-4" />}
                                        Reset All Patrol Counts
                                    </Button>
                                </div>
                                 <Card>
                                    <CardHeader><CardTitle>Rewards & Music</CardTitle></CardHeader>
                                    <CardContent>
                                        <Tabs defaultValue="meadows">
                                            <TabsList className="grid w-full grid-cols-3">
                                                <TabsTrigger value="meadows">Meadows</TabsTrigger>
                                                <TabsTrigger value="badlands">Badlands</TabsTrigger>
                                                <TabsTrigger value="mountains">Mountains</TabsTrigger>
                                            </TabsList>
                                            {(['meadows', 'badlands', 'mountains'] as const).map(diff => (
                                                <TabsContent key={diff} value={diff} className="mt-4 space-y-4">
                                                    <div className="grid grid-cols-2 gap-4">
                                                        <div className="space-y-1">
                                                            <Label htmlFor={`${diff}-xp`}>XP Reward</Label>
                                                            <Input id={`${diff}-xp`} type="number" value={settings.rewards[diff]?.xp || ''} onChange={e => handleSettingsChange('rewards', { key: `${diff}.xp`, value: Number(e.target.value) })} />
                                                        </div>
                                                        <div className="space-y-1">
                                                            <Label htmlFor={`${diff}-gold`}>Gold Reward</Label>
                                                            <Input id={`${diff}-gold`} type="number" value={settings.rewards[diff]?.gold || ''} onChange={e => handleSettingsChange('rewards', { key: `${diff}.gold`, value: Number(e.target.value) })} />
                                                        </div>
                                                    </div>
                                                    <div className="space-y-2">
                                                        <Label htmlFor={`${diff}-music`}>Music (Optional)</Label>
                                                        <div className="p-4 border rounded-md space-y-2">
                                                            <div className="flex items-center gap-2">
                                                                <Label htmlFor={`${diff}-music-upload`} className={cn(buttonVariants({ variant: 'secondary' }), "cursor-pointer")}>
                                                                    <Upload className="mr-2 h-4 w-4" />
                                                                    Choose File
                                                                </Label>
                                                                <Input 
                                                                    id={`${diff}-music-upload`} 
                                                                    type="file" accept="audio/mpeg, audio/wav" 
                                                                    className="hidden" 
                                                                    disabled={isUploadingMusic === diff}
                                                                    onChange={(e) => {
                                                                        if (e.target.files && e.target.files[0]) {
                                                                            setMusicFiles(prev => ({ ...prev, [diff]: e.target.files![0] }));
                                                                        }
                                                                    }}
                                                                />
                                                                {musicFiles[diff] && (
                                                                    <>
                                                                        <Button onClick={() => handleMusicUpload(diff)} disabled={!musicFiles[diff] || !!isUploadingMusic}>
                                                                            {isUploadingMusic === diff ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                                                                            Upload
                                                                        </Button>
                                                                        <Button variant="ghost" size="icon" onClick={() => setMusicFiles(prev => ({ ...prev, [diff]: null }))}>
                                                                            <X className="h-4 w-4" />
                                                                        </Button>
                                                                    </>
                                                                )}
                                                            </div>
                                                            {musicFiles[diff] && <p className="text-sm text-muted-foreground">Selected: {musicFiles[diff]?.name}</p>}

                                                            {settings.music?.[diff] && (
                                                                <div className="pt-2">
                                                                    <Label className="text-xs">Current Music</Label>
                                                                    <audio src={settings.music[diff]} controls className="w-full mt-1 h-10"></audio>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </TabsContent>
                                            ))}
                                        </Tabs>
                                    </CardContent>
                                </Card>
                            </CardContent>
                        </Card>
                    </div>
                </main>
            </div>
        </>
    );
}

```
- src/hooks/use-dark-mode.ts:
```ts

import { useState, useEffect } from 'react';

export function useDarkMode() {
  const [isDarkMode, setIsDarkMode] = useState(false);

  useEffect(() => {
    // Check for saved preference in localStorage
    const savedMode = localStorage.getItem('darkMode');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const initialMode = savedMode !== null ? JSON.parse(savedMode) : prefersDark;

    setIsDarkMode(initialMode);

    if (initialMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, []);

  const toggleDarkMode = (checked: boolean) => {
    setIsDarkMode(checked);
    localStorage.setItem('darkMode', JSON.stringify(checked));
    if (checked) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  };

  return { isDarkMode, toggleDarkMode };
}

```
- src/hooks/use-fullscreen.ts:
```ts

'use client';

import { useState, useEffect, useCallback } from 'react';

export function useFullScreen() {
  const [isFullScreen, setIsFullScreen] = useState(false);

  const handleFullScreenChange = useCallback(() => {
    const isNowFullScreen = document.fullscreenElement !== null;
    setIsFullScreen(isNowFullScreen);
  }, []);

  useEffect(() => {
    document.addEventListener('fullscreenchange', handleFullScreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullScreenChange);
    };
  }, [handleFullScreenChange]);

  const toggleFullScreen = () => {
    if (!isFullScreen) {
      document.documentElement.requestFullscreen().catch(err => {
        console.error(`Error attempting to enable full-screen mode: ${err.message} (${err.name})`);
      });
    } else {
      document.exitFullscreen();
    }
  };

  return { isFullScreen, toggleFullScreen };
}

```
- src/hooks/use-teacher.ts:
```ts

import { useState, useEffect } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { useRouter } from 'next/navigation';
import type { Teacher } from '@/lib/data';

interface TeacherState {
  user: User | null;
  teacherData: Teacher | null;
  mainTeacherUid: string | null;
  loading: boolean;
  isCoTeacher: boolean;
}

export function useTeacher(): TeacherState {
  const [state, setState] = useState<TeacherState>({
    user: null,
    teacherData: null,
    mainTeacherUid: null,
    loading: true,
    isCoTeacher: false,
  });
  const router = useRouter();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        const teacherDocRef = doc(db, 'teachers', currentUser.uid);
        const teacherDocSnap = await getDoc(teacherDocRef);
        
        if (teacherDocSnap.exists()) {
          const data = teacherDocSnap.data() as Teacher;
          let mainUid = currentUser.uid;
          let isCo = false;
          if (data.accountType === 'co-teacher' && data.mainTeacherUid) {
            mainUid = data.mainTeacherUid;
            isCo = true;
          }
          
          setState({
            user: currentUser,
            teacherData: data,
            mainTeacherUid: mainUid,
            loading: false,
            isCoTeacher: isCo,
          });

          // Set up listener for real-time updates
          const unsubSnapshot = onSnapshot(teacherDocRef, (snap) => {
             if (snap.exists()) {
                 setState(prevState => ({...prevState, teacherData: snap.data() as Teacher}));
             }
          });
          return () => unsubSnapshot();

        } else {
          // If no teacher doc, they might be a student
          setState({ user: null, teacherData: null, mainTeacherUid: null, loading: false, isCoTeacher: false });
        }
      } else {
        setState({ user: null, teacherData: null, mainTeacherUid: null, loading: false, isCoTeacher: false });
      }
    });

    return () => unsubscribe();
  }, [router]);

  return state;
}

```
- src/lib/patrol-log.ts:
```ts
'use server';

import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';

export type PatrolLogEntry = {
    timestamp: any;
    message: string;
    isPlayerAction?: boolean; // To color code later
};

/**
 * Records an event to the active patrol's log subcollection.
 * @param teacherUid The UID of the teacher.
 * @param studentUid The UID of the student.
 * @param entry The log entry data.
 */
export async function logPatrolEvent(
  teacherUid: string,
  studentUid: string,
  entry: Omit<PatrolLogEntry, 'timestamp'>
): Promise<void> {
  if (!teacherUid || !studentUid) {
    console.error("Failed to log patrol event: IDs missing.");
    return;
  }
  try {
    const logRef = collection(db, 'teachers', teacherUid, 'students', studentUid, 'patrols', 'active_patrol', 'log');
    await addDoc(logRef, {
      ...entry,
      timestamp: serverTimestamp(),
    });
  } catch (error) {
    console.error("Failed to write to patrol log:", { error });
  }
}
```
- src/lib/patrols.ts:
```ts
export interface PatrolQuestion {
    id: string;
    text: string;
    idealAnswer: string;
    keywords?: string;
    difficulty: 'Meadows' | 'Badlands' | 'Mountains';
    sectionId: string;
}

export interface PatrolSection {
    id: string;
    name: string;
    difficulty: 'Meadows' | 'Badlands' | 'Mountains';
    questionCount: number;
    isActive: boolean;
    createdAt: any; // Firestore ServerTimestamp
    guildId?: string;
}

export interface PatrolSettings {
    isPatrolsEnabled?: boolean;
    dailyPatrolLimit?: number;
    rewards: {
        meadows: { xp: number; gold: number; };
        badlands: { xp: number; gold: number; };
        mountains: { xp: number; gold: number; };
    };
    music: {
        meadows?: string;
        badlands?: string;
        mountains?: string;
    };
    aiGradingSensitivity?: 'Lenient' | 'Standard' | 'Strict' | 'Expert';
    loot: {
        dropChance: number; // 0-100
        goldBonusMin: number; // percentage
        goldBonusMax: number; // percentage
        xpBonusMin: number; // percentage
        xpBonusMax: number; // percentage
    };
    scoreBonuses?: {
        isEnabled: boolean;
        bonus60to70: number;
        bonus70to80: number;
        bonus80to90: number;
        bonus90to99: number;
        bonus100: number;
    };
}
```
- src/lib/powers.ts:
```ts

import type { ClassType, Student } from "./data";

export type PowerType = 'damage' | 'support' | 'healing' | 'utility';

export interface Power {
    name: string;
    description: string;
    level: number;
    mpCost: number;
    type: PowerType;
    outOfCombat?: boolean; // Can this power be used from the dashboard?
    target?: 'ally' | 'fallen';
    targetCount?: number;
    targetSelf?: boolean;
    isMultiStep?: boolean;
}

interface ClassPowers {
    [key: string]: Power[];
}

export const classPowers: ClassPowers = {
  Mage: [
    {
      name: 'Wildfire',
      description: 'On a correct answer, deals 2d6 + your Level in damage to the boss. Damage is rolled when cast.',
      level: 1,
      mpCost: 3,
      type: 'damage',
    },
    {
      name: 'Psionic Aura',
      description: "You call upon the leylines to recharge the arcane potential of up to two allies. Each targeted ally restores MP equal to (1d6 + your level). Targets must be at or below 75% of their max MP.",
      level: 2,
      mpCost: 10,
      type: 'support',
      target: 'ally',
      targetSelf: false,
      targetCount: 2,
      outOfCombat: true,
    },
    {
      name: 'Sorcerer’s Intuition',
      description: "Your answer is considered correct this round. Additionally, the Oracle's insight randomly corrects the answers of one other ally who answered incorrectly, allowing their conditional powers (like Wildfire) to trigger.",
      level: 5,
      mpCost: 10,
      type: 'utility',
    },
    {
      name: 'Psychic Flare',
      description: "You channel a beam of restorative arcane energies into an ally, restoring them to full magic points. Target must be below 50% MP. This power costs 50% of your current Magic Points, with a minimum cost of 20 MP.",
      level: 9,
      mpCost: 20,
      type: 'support',
      target: 'ally',
      targetSelf: false,
      targetCount: 1,
      outOfCombat: true,
    },
     {
      name: 'Elemental Fusion',
      description: 'You pour elemental knowledge into your ally’s attacks, tripling the effectiveness of their strikes. This triples the power damage for the round. (Max 2 uses per player / per battle. Max 6 uses globally).',
      level: 13,
      mpCost: 24,
      type: 'damage',
    },
     {
      name: 'Arcane Shield',
      description: 'A barrier of arcane energy enfolds 3 allies of your choice for 2 rounds, protecting them from all damage.',
      level: 15,
      mpCost: 24,
      type: 'support',
      target: 'ally',
      targetCount: 3,
      targetSelf: true,
    },
    {
      name: 'Chaos Storm',
      description: 'You send a swirling storm of primordial chaos energy to smite your foe, dealing a high amount of damage.',
      level: 17,
      mpCost: 28,
      type: 'damage',
    },
    {
      name: 'Arcane Sacrifice',
      description: 'You become a conduit for raw magic, sacrificing your life force. Your HP and MP drop to zero and you cannot be revived. All other living allies gain +5 Max MP and restore 15 MP. The party receives a 25% XP bonus for the battle, but you forfeit all rewards. (Max 1 use per battle, entire party)',
      level: 20,
      mpCost: 0,
      type: 'utility',
    },
  ],
  Guardian: [
    {
      name: 'Guard',
      description: 'Shield up to 3 of your allied Mages or Healers from harm this round, redirecting any damage they would take to yourself.',
      level: 1,
      mpCost: 2,
      type: 'support',
      target: 'ally',
      targetCount: 3,
      targetSelf: false,
    },
    {
      name: 'Intercept',
      description: "Answer a question on a random teammate's behalf. If you are correct, you deal 5 additional base damage and your ally is considered correct. If you are wrong, you take their damage for them.",
      level: 2,
      mpCost: 4,
      type: 'damage',
    },
    {
      name: 'Absorb',
      description: 'Convert your own life force into magical energy. For every 2 HP sacrificed, you will gain 1 MP.',
      level: 5,
      mpCost: 0,
      type: 'support',
      isMultiStep: true,
      outOfCombat: true,
    },
    {
      name: 'Berserker Strike',
      description: 'Roll 1d20. On 6+, deal that much damage + your level. On 1-5, you take damage equal to your level. This damage cannot be blocked.',
      level: 7,
      mpCost: 18,
      type: 'damage',
    },
    {
        name: 'Arcane Redirect',
        description: 'Pledge to empower a number of allied Mages. For each empowered Mage that successfully casts Wildfire this round, their spell\'s damage is doubled and you pay 15 MP. If more Mages succeed than you pledged, targets are chosen randomly.',
        level: 9,
        mpCost: 15,
        type: 'support',
        isMultiStep: true,
    },
    {
      name: 'Zen Shield',
      description: "You enter a state of perfect focus, creating a Zen Shield around the entire party that protects them from all damage for one round. If more than 25% of your party answers incorrectly while the shield is active, the shield shatters, dealing 3d6 + your Level as bonus power damage to the boss! (Max 1 use per Guardian per battle)",
      level: 15,
      mpCost: 30,
      type: 'support',
    },
    {
      name: 'Inspiring Strike',
      description: "Your inspiring shout fills your allies with courage, tripling the power of their attacks! (Max 2 uses per Guardian per battle)",
      level: 17,
      mpCost: 35,
      type: 'damage',
    },
    {
      name: 'Martial Sacrifice',
      description: 'You make the ultimate sacrifice. Your HP and MP drop to zero and you cannot be revived this battle. You unleash a final, devastating blow, extend the duration of all allied shields by one round, and grant your party a 25% bonus to all XP and Gold earned. You will forfeit all personal rewards from this battle. (Max 1 use per battle, entire party)',
      level: 20,
      mpCost: 0,
      type: 'utility',
    },
  ],
  Healer: [
    {
      name: 'Nature’s Guidance',
      description: 'You call upon the spirits of nature. Has a base 20% chance to work, plus 1% per level you have. On success, one incorrect option is revealed. On failure, the power fizzles.',
      level: 1,
      mpCost: 3,
      type: 'utility',
    },
    {
      name: 'Lesser Heal',
      description: 'You call upon the powers of life to soothe your party’s wounds! Restore 2d6 + Level split between up to 2 targets',
      level: 2,
      mpCost: 3,
      type: 'healing',
      target: 'ally',
      targetCount: 2,
      targetSelf: true,
      outOfCombat: true,
    },
    {
      name: 'Solar Empowerment',
      description: "You intertwine the light of the sun into the energies of up to 3 allied Mages, temporarily increasing each target's Max HP and current HP by 50% of your level (rounded up) for the duration of the battle. (Max 1 use per Healer per battle)",
      level: 4,
      mpCost: 8,
      type: 'support',
      target: 'ally',
      targetCount: 3,
    },
    {
      name: 'Enduring Spirit',
      description: 'You pierce the veil of reality and return an ally’s spirit to their body.',
      level: 6,
      mpCost: 10,
      type: 'healing',
      target: 'fallen',
      targetCount: 1,
    },
    {
      name: 'Focused Restoration',
      description: 'You point your healing energy towards a single ally, restoring 3d8 + Caster level hit points to the target. Ally must have less than 50% health.',
      level: 8,
      mpCost: 12,
      type: 'healing',
      target: 'ally',
      targetSelf: true,
      targetCount: 1,
      outOfCombat: true,
    },
    {
      name: 'Divine Judgment',
      description: "Channel the party's collective will. A vote is called to either empower the party with a damage buff, or do a large amount of damage to the boss directly. Empower = +2 Additional Damage per corrent question for the duration of the battle. Damage = 4d20 + the caster's level. The effect triggers instantly after the vote. (Max 1 use per Healer per battle)",
      level: 10,
      mpCost: 15,
      type: 'utility',
    },
    {
      name: 'Regeneration Field',
      description: 'Heals all allies below max HP for 25% of your Level (rounded up). Excess healing is discarded.',
      level: 13,
      mpCost: 35,
      type: 'healing',
    },
    {
      name: 'Divine Sacrifice',
      description: 'You become a font of life, sacrificing your own essence. Your HP and MP drop to zero and you cannot be revived. All other living allies gain +5 Max HP, restore 15 HP, and receive a 25% XP bonus for the battle. You forfeit all personal rewards. (Max 1 use per battle, entire party)',
      level: 20,
      mpCost: 0,
      type: 'utility',
    },
  ],
};
```
- src/lib/presence.ts:
```ts
'use server';

import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';

/**
 * Updates a user's online status and location.
 * For 'offline' status, it uses `navigator.sendBeacon` if available to ensure the
 * request is sent even if the page is unloading. For 'online', it uses a standard
 * Firestore set operation.
 *
 * @param teacherUid The UID of the teacher for the class.
 * @param studentUid The UID of the student whose status is being updated.
 * @param location The student's current location or 'offline'.
 */
export async function updatePresence(
    teacherUid: string, 
    studentUid: string,
    location: string // e.g., 'Dashboard', 'In the Guild Hall', 'offline'
): Promise<void> {
    if (!teacherUid || !studentUid) {
        console.error("Failed to update presence: teacherUid or studentUid is missing.");
        return;
    }

    const isOffline = location === 'offline';
    
    const payload = {
        state: isOffline ? 'offline' : 'online',
        location: isOffline ? 'Offline' : location,
    };

    const presenceRef = doc(db, 'teachers', teacherUid, 'presence', 'online');

    try {
        await setDoc(presenceRef, {
            onlineStatus: {
                [studentUid]: {
                    ...payload,
                    lastSeen: serverTimestamp(),
                }
            }
        }, { merge: true });
    } catch (error) {
        console.error("Failed to update presence via Firestore SDK:", {
            teacherUid,
            studentUid,
            location,
            error,
        });
    }
}
```
- src/lib/transactions.ts:
```ts
'use server';

import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';

/**
 * Records a boon transaction to the log.
 * @param teacherUid The UID of the teacher.
 * @param studentUid The UID of the student.
 * @param characterName The character name of the student.
 * @param boonName The name of the boon.
 * @param transactionType 'purchase' or 'use'.
 * @param cost Optional cost for purchase transactions.
 * @param studentInstructions Optional instructions from the student when using a boon.
 */
export async function logBoonTransaction(
    teacherUid: string, 
    studentUid: string,
    characterName: string, 
    boonName: string, 
    transactionType: 'purchase' | 'use' | 'sell',
    cost?: number,
    studentInstructions?: string
): Promise<void> {
    if (!teacherUid) {
        console.error("Failed to log boon transaction: teacherUid is missing.");
        return;
    }
    try {
        const transactionData: any = {
            studentUid,
            characterName,
            boonName,
            transactionType,
            timestamp: serverTimestamp(),
        };

        if (transactionType === 'purchase' && cost !== undefined) {
            transactionData.cost = cost;
        }

        if (transactionType === 'use' && studentInstructions) {
            transactionData.studentInstructions = studentInstructions;
        }

        await addDoc(collection(db, 'teachers', teacherUid, 'boonTransactions'), transactionData);
    } catch (error) {
        console.error("Failed to write to boon transaction log:", { error });
    }
}
```
- src/lib/utils.ts:
```ts
import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function downloadCsv(data: any[][], headers: string[], filename: string) {
  const csvRows = [
    headers.join(','), // header row
    ...data.map(row => row.join(',')) // data rows
  ];

  const csvString = csvRows.join('\\n');
  const blob = new Blob([csvString], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.setAttribute('hidden', '');
  a.setAttribute('href', url);
a.setAttribute('download', filename);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
```
- src/middleware.ts:
```ts
import { NextResponse, type NextRequest } from 'next/server';
import { getGlobalSettings } from '@/ai/flows/manage-settings';

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  
  const noRedirectPaths = [
    '/maintenance',
    '/teacher/login',
    '/login',
    '/api',
    '/_next',
    '/static',
    '/favicon.ico',
    // Add any other paths that should always be accessible
  ];

  if (noRedirectPaths.some(p => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  try {
    const settings = await getGlobalSettings();
    if (settings.isMaintenanceModeOn) {
      const isWhitelisted = settings.maintenanceWhitelist?.includes(request.ip || '');
      // This logic will need to be improved to get the actual user UID if they are logged in.
      // For now, we'll just check IP, which is not reliable. A better solution would involve
      // checking a cookie or token if available.

      if (!isWhitelisted) {
        return NextResponse.redirect(new URL('/maintenance', request.url));
      }
    }
  } catch (error) {
    console.error("Middleware failed to fetch settings:", error);
    // If settings can't be fetched, fail open to avoid locking everyone out.
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // This matcher is intentionally broad to catch all requests.
    // We handle the path filtering inside the middleware itself.
    '/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)',
  ],
};

```
- tailwind.config.ts:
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
        body: ['var(--font-lora)', 'serif'],
        headline: ['var(--font-cinzel)', 'serif'],
        sans: ['Arial', 'Verdana', 'sans-serif'],
        serif: ['var(--font-lora)', 'Georgia', 'Times New Roman', 'serif'],
        medieval: ['MedievalSharp', 'cursive'],
        uncial: ['Uncial Antiqua', 'cursive'],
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
      textShadow: {
        'lg': '0 2px 10px rgba(0, 0, 0, 0.5)',
      }
    },
  },
  plugins: [require('tailwindcss-animate')],
} satisfies Config;
```
- tsconfig.json:
```json
{
  "compilerOptions": {
    "target": "ES2017",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [
      {
        "name": "next"
      }
    ],
    "paths": {
      "@/*": ["./src/*"]
    }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```