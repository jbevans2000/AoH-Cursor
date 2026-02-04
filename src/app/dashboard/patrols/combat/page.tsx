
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
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { PatrolLog } from '@/components/battle/patrol-log';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";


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
            if (audio) {
              audio.pause();
            }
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
    <div className="text-center p-4 space-y-4 animate-in fade-in-50">
        <h3 className="text-2xl font-bold">Round Result</h3>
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
         <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-left text-sm mt-4">
            {/* Damage Dealt Breakdown */}
            <div className="space-y-1 rounded-md border p-3">
                <h4 className="font-bold text-center">Damage Dealt Breakdown</h4>
                <div className="flex justify-between"><span>Base Player Damage:</span> <span>{result.basePlayerDamage}</span></div>
                <div className="flex justify-between"><span>Damage Buff:</span> <span>+ {result.playerDamageBuff}</span></div>
                <div className="flex justify-between border-t pt-1"><strong>Subtotal:</strong> <strong>{(result.basePlayerDamage || 0) + (result.playerDamageBuff || 0)}</strong></div>
                <div className="flex justify-between"><span>Monster Vulnerability:</span> <span>x {result.monsterVulnerability}%</span></div>
                <div className="flex justify-between border-t pt-1 text-base"><strong>Final Damage Dealt:</strong> <strong className="text-green-400">{result.damageDealt}</strong></div>
            </div>

            {/* Damage Taken Breakdown */}
            <div className="space-y-1 rounded-md border p-3">
                <h4 className="font-bold text-center">Damage Taken Breakdown</h4>
                <div className="flex justify-between"><span>Base Monster Damage:</span> <span>{result.baseMonsterDamage}</span></div>
                <div className="flex justify-between"><span>Monster Power Damage:</span> <span>+ {result.monsterPowerDamage}</span></div>
                <div className="flex justify-between border-t pt-1"><strong>Subtotal:</strong> <strong>{(result.baseMonsterDamage || 0) + (result.monsterPowerDamage || 0)}</strong></div>
                <div className="flex justify-between"><span>Defense Buff:</span> <span>- {result.playerDefenseBuff}</span></div>
                <div className="flex justify-between"><span>Damage Shielded:</span> <span>- {result.damageShielded}</span></div>
                <div className="flex justify-between border-t pt-1 text-base"><strong>Final Damage Taken:</strong> <strong className="text-red-400">{result.damageTaken}</strong></div>
            </div>
        </div>
        {result.monsterPowerUsed && (
            <div className="p-2 bg-purple-900/50 rounded">
                <p className="font-bold text-purple-300">{result.monsterPowerUsed.name}</p>
                <p className="text-sm">{result.monsterPowerUsed.description}</p>
            </div>
        )}
        <div className="flex justify-center gap-4 pt-4">
            <Button onClick={onContinue}>Continue</Button>
            <Button variant="destructive" onClick={onFlee}>Flee</Button>
        </div>
    </div>
);

const VictoryDisplay = ({ result, router }: { result: PatrolTurnResult, router: any }) => (
    <div className="text-center p-4 space-y-4 animate-in fade-in-50">
        <Trophy className="h-16 w-16 text-yellow-400 mx-auto"/>
        <h3 className="text-4xl font-headline">Victory!</h3>
        <p>You have defeated the {result.monsterName}!</p>
        <div className="p-4 rounded-lg bg-green-100 dark:bg-green-900/50 text-center">
            <h4 className="font-semibold">Rewards</h4>
            <div className="flex justify-center gap-6 text-xl font-bold mt-2">
                <span className="flex items-center gap-2 text-yellow-500"><Star className="h-6 w-6"/> +{result.xpGained || 0} XP</span>
                <span className="flex items-center gap-2 text-amber-600"><Coins className="h-6 w-6"/> +{result.goldGained || 0} Gold</span>
            </div>
        </div>
        <Button onClick={() => router.push(`/dashboard/patrols/summary/${result.summaryId}`)}>View Summary</Button>
    </div>
);

const DefeatDisplay = ({ result, monsterName, router }: { result: { summaryId?: string; defeatText?: string }, monsterName: string, router: any }) => (
    <div className="text-center p-4 space-y-4 animate-in fade-in-50">
        <Skull className="h-16 w-16 text-destructive mx-auto"/>
        <h3 className="text-4xl font-headline">Defeated!</h3>
        <p>You were overcome by the {monsterName}.</p>
        {result.defeatText && (
            <blockquote className="p-4 bg-secondary border-l-4 border-muted-foreground italic">
                "{result.defeatText}"
            </blockquote>
        )}
        <Button onClick={() => router.push(`/dashboard/patrols/summary/${result.summaryId}`)}>
            View Summary
        </Button>
    </div>
);

const DrawDisplay = ({ result, router }: { result: PatrolTurnResult, router: any }) => (
    <div className="text-center p-4 space-y-4 animate-in fade-in-50">
        <div className="flex justify-center"><Swords className="h-16 w-16 text-amber-500"/></div>
        <h3 className="text-4xl font-headline">A Valiant End!</h3>
        <p>You defeated the {result.monsterName}, but fell in the same moment.</p>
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
        <Button onClick={() => router.push(`/dashboard/patrols/summary/${result.summaryId}`)}>View Summary</Button>
    </div>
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
        <TooltipProvider>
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
                                                <Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <div className="flex justify-between text-sm cursor-help">
                                                            <Label className="font-semibold flex items-center gap-1"><Zap className="h-4 w-4"/> Base Damage</Label>
                                                            <span>{patrol.monster.baseDamage}</span>
                                                        </div>
                                                    </TooltipTrigger>
                                                    <TooltipContent>
                                                        <p>The base damage the monster deals when you answer a question incorrectly.</p>
                                                    </TooltipContent>
                                                </Tooltip>
                                                <Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <div className="flex justify-between text-sm cursor-help">
                                                            <Label className="font-semibold flex items-center gap-1"><Shield className="h-4 w-4"/> Vulnerability</Label>
                                                            <span>{patrol.monster.vulnerability}%</span>
                                                        </div>
                                                    </TooltipTrigger>
                                                    <TooltipContent>
                                                        <p>The percentage of your base answer damage that the monster takes when you answer correctly.</p>
                                                    </TooltipContent>
                                                </Tooltip>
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
                                <Tooltip>
                                    <TooltipTrigger className="space-y-2 cursor-help">
                                        <Label className="flex items-center justify-center gap-2"><Swords className="text-gray-400"/> Base Attack</Label>
                                        <p className="text-2xl font-bold">{student.level * 5}</p>
                                    </TooltipTrigger>
                                    <TooltipContent>
                                        <p>Your base damage dealt on a 100% correct answer. Calculated as: Your Level * 5.</p>
                                    </TooltipContent>
                                </Tooltip>
                                <Tooltip>
                                    <TooltipTrigger className="space-y-2 cursor-help">
                                        <Label className="flex items-center justify-center gap-2 text-yellow-500"><Shield/> Damage Buff</Label>
                                        <p className="text-2xl font-bold">{patrol.damageBuff || 0}</p>
                                    </TooltipTrigger>
                                    <TooltipContent>
                                        <p>Temporary damage added to your attacks from powers or items.</p>
                                    </TooltipContent>
                                </Tooltip>
                                <Tooltip>
                                    <TooltipTrigger className="space-y-2 cursor-help">
                                        <Label className="flex items-center justify-center gap-2"><Shield className="text-gray-400"/> Defense Buff</Label>
                                        <p className="text-2xl font-bold">{patrol.defenseBuff || 0}</p>
                                    </TooltipTrigger>
                                    <TooltipContent>
                                        <p>Temporary defense that reduces incoming damage from the monster.</p>
                                    </TooltipContent>
                                </Tooltip>
                                <Tooltip>
                                    <TooltipTrigger className="space-y-2 cursor-help">
                                        <Label className={cn("flex items-center justify-center gap-2", (patrol.shieldAmount || 0) > 0 && "text-sky-400")}><Shield/> Shield</Label>
                                        <p className={cn("text-2xl font-bold", (patrol.shieldAmount || 0) > 0 && "animate-pulse text-sky-400")}>{patrol.shieldAmount || 0}</p>
                                    </TooltipTrigger>
                                    <TooltipContent>
                                        <p>A temporary barrier that absorbs a set amount of damage before your HP is affected.</p>
                                    </TooltipContent>
                                </Tooltip>
                            </div>
                        </CardContent>
                         <CardFooter className="justify-center gap-4 pt-4">
                            <Button variant="outline" onClick={() => onPowerClick()} disabled={isSubmitting || hasUsedPowerThisRound}>
                                <Sparkles className="mr-2 h-4 w-4"/> Use Power
                            </Button>
                            <Button variant="outline" onClick={() => onItemClick()} disabled={isSubmitting}>
                                <Book className="mr-2 h-4 w-4"/> Use Item
                            </Button>
                        </CardFooter>
                    </Card>
                </div>
            </div>
        </TooltipProvider>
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
    
    // Dialog state
    const [isItemUseOpen, setIsItemUseOpen] = useState(false);
    const [isPowerUseOpen, setIsPowerUseOpen] = useState(false);
    const [isFleeConfirmOpen, setIsFleeConfirmOpen] = useState(false);
    const [isFleeing, setIsFleeing] = useState(false);
    
    const [powerUseMessage, setPowerUseMessage] = useState<string | null>(null);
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
            if (unsubStudent) unsubStudent();
            if (unsubPatrol) unsubPatrol();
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
        setVictorySummary(null);
        setDefeatInfo(null);

        try {
            const result = await handlePatrolTurn({
                teacherUid,
                studentUid: user.uid,
                answer,
            });
            
            setAnswer('');

            if (result.success) {
                setTurnResult(result);
            } else {
                throw new Error(result.error);
            }
        } catch (err: any) {
            toast({ variant: 'destructive', title: 'Action Failed', description: err.message });
            setIsSubmitting(false); // Only reset if there's an error during submission
        }
    }, [answer, toast, teacherUid, user, onFirstInteraction]);


    const handleContinue = () => {
        if (!turnResult) return;

        if (turnResult.outcome === 'victory') {
            setVictorySummary(turnResult);
        } else if (turnResult.outcome === 'defeat') {
            setDefeatInfo({ summaryId: turnResult.summaryId!, defeatText: turnResult.defeatText! });
        } else if (turnResult.outcome === 'draw') {
            setDrawInfo(turnResult);
        }
        
        setTurnResult(null);
        
        if(turnResult.outcome === 'continue') {
            setIsSubmitting(false);
        }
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
            <Card className="bg-card/80 backdrop-blur-sm w-full max-w-6xl p-6">
                <div className="relative w-full space-y-4">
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
                    ) : (
                        <div className="min-h-[60vh] flex items-center justify-center">
                            {victorySummary ? (
                                <VictoryDisplay result={victorySummary} router={router} />
                            ) : defeatInfo ? (
                                <DefeatDisplay result={defeatInfo} monsterName={patrol.monster.name} router={router} />
                            ) : drawInfo ? (
                                <DrawDisplay result={drawInfo} router={router} />
                            ) : (
                                turnResult && <TurnResultDisplay result={turnResult} onContinue={handleContinue} onFlee={() => setIsFleeConfirmOpen(true)} />
                            )}
                        </div>
                    )}
                </div>
            </Card>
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
    
