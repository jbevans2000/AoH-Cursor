
'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot, getDoc, updateDoc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { Student } from '@/lib/data';
import { getPatrolPowerSettings } from '@/ai/flows/manage-patrol-powers';
import type { PatrolPower, ClassPatrolPowers, PatrolPowerType } from '@/lib/patrol-powers';
import { DashboardHeader } from '@/components/dashboard/header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, Loader2, Sparkles, Wand2, Shield, Heart, HelpCircle, Check, Dna, Zap } from 'lucide-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Tooltip, TooltipProvider, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { unlockPatrolPower } from '@/ai/flows/unlock-patrol-power';

const tierRequirementMessages = [
    '', // Tier 1 (index 0)
    'Unlock all Tier I powers to access Tier II.',
    'Unlock all Tier II powers to access Tier III.',
    'Unlock all Tier III powers to access Tier IV.',
];

const powerTypeIcons: { [key in PatrolPowerType]: React.ReactNode } = {
    heal: <Heart className="h-6 w-6 text-green-400" />,
    attack_buff: <Wand2 className="h-6 w-6 text-red-400" />,
    defense_buff: <Shield className="h-6 w-6 text-blue-400" />,
    damage: <Zap className="h-6 w-6 text-yellow-400" />,
    shield: <Shield className="h-6 w-6 text-sky-400" />,
};

function PowerCard({ power, student, onUnlock, isLocked, isAvailable, isProcessing }: {
    power: PatrolPower;
    student: Student;
    onUnlock: (power: PatrolPower) => void;
    isLocked: boolean;
    isAvailable: boolean;
    isProcessing: boolean;
}) {
    const isUnlocked = (student.unlockedPatrolPowers || []).includes(power.name);
    
    return (
        <Card className={cn(
            "flex flex-col text-center transition-all",
            isUnlocked && "bg-primary/20 border-primary",
            isLocked && "bg-muted/50 opacity-60",
            isAvailable && "border-primary ring-2 ring-primary/50"
        )}>
            <CardHeader className="p-3">
                <div className="flex justify-center items-center gap-2">
                    {powerTypeIcons[power.type]}
                    <CardTitle className="text-lg">{power.name}</CardTitle>
                </div>
                <CardDescription className="text-xs h-10">{power.description}</CardDescription>
            </CardHeader>
            <CardContent className="p-3 flex-grow flex items-center justify-center">
                <p className="font-bold text-lg text-blue-400">{power.mpCost} MP</p>
            </CardContent>
            <CardFooter className="p-3">
                {isUnlocked ? (
                    <div className="flex items-center justify-center w-full text-green-500 font-bold">
                        <Check className="mr-2 h-5 w-5" /> Learned
                    </div>
                ) : isAvailable ? (
                    <Button className="w-full" onClick={() => onUnlock(power)} disabled={isProcessing}>
                        {isProcessing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                        Unlock
                    </Button>
                ) : (
                    <Button className="w-full" disabled>Locked</Button>
                )}
            </CardFooter>
        </Card>
    );
}

export default function PatrolPowersPage() {
    const router = useRouter();
    const { toast } = useToast();
    
    const [user, setUser] = useState<User | null>(null);
    const [student, setStudent] = useState<Student | null>(null);
    const [powerSettings, setPowerSettings] = useState<ClassPatrolPowers | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    const [powerToUnlock, setPowerToUnlock] = useState<PatrolPower | null>(null);
    const [isConfirming, setIsConfirming] = useState(false);
    const [isProcessingUnlock, setIsProcessingUnlock] = useState(false);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const studentMetaRef = doc(db, 'students', currentUser.uid);
                const studentMetaSnap = await getDoc(studentMetaRef);
                if (studentMetaSnap.exists()) {
                    const teacherUid = studentMetaSnap.data().teacherUid;
                    const studentRef = doc(db, 'teachers', teacherUid, 'students', currentUser.uid);
                    
                    const unsubStudent = onSnapshot(studentRef, (doc) => {
                        if (doc.exists()) {
                            const studentData = doc.data() as Student;
                             if (!studentData.hasOwnProperty('unspentPatrolPowerPoints')) {
                                const pointsToGrant = studentData.level || 1;
                                updateDoc(doc.ref, {
                                    unspentPatrolPowerPoints: pointsToGrant
                                }).then(() => {
                                    toast({
                                        title: "Power Points Granted!",
                                        description: `You have been awarded ${pointsToGrant} Power Points! Spend them here to learn new abilities.`
                                    });
                                });
                            }
                            setStudent(studentData);
                        } else {
                            router.push('/dashboard');
                        }
                    });

                    return () => unsubStudent();
                }
            } else {
                router.push('/');
            }
        });
        return () => unsubscribe();
    }, [router, toast]);
    
    useEffect(() => {
        getPatrolPowerSettings().then(settings => {
            setPowerSettings(settings);
        }).finally(() => setIsLoading(false));
    }, []);

    const classPowers = student && powerSettings ? powerSettings[student.class] : undefined;
    
    const unlockedTierCount = useMemo(() => {
        const counts: { [tier: number]: number } = { 1: 0, 2: 0, 3: 0, 4: 0 };
        if (!classPowers || !student?.unlockedPatrolPowers) return counts;
        const allClassPowers = Object.values(classPowers).flat();
        student.unlockedPatrolPowers.forEach(powerName => {
            const power = allClassPowers.find(p => p.name === powerName);
            if (power) {
                counts[power.tier]++;
            }
        });
        return counts;
    }, [student?.unlockedPatrolPowers, classPowers]);

    if (isLoading || !student || !powerSettings) {
        return (
            <div className="flex items-center justify-center min-h-screen">
                <Loader2 className="h-16 w-16 animate-spin text-primary" />
            </div>
        )
    }

    const handleUnlockClick = (power: PatrolPower) => {
        if ((student?.unspentPatrolPowerPoints || 0) < 1) {
            toast({ variant: 'destructive', title: 'No Points', description: 'You have no Power Points to spend.' });
            return;
        }
        setPowerToUnlock(power);
        setIsConfirming(true);
    };

    const handleConfirmUnlock = async () => {
        if (!powerToUnlock || !student?.teacherUid || !user) return;
        setIsProcessingUnlock(true);
        setIsConfirming(false);
        
        try {
            const result = await unlockPatrolPower({
                teacherUid: student.teacherUid,
                studentUid: user.uid,
                powerName: powerToUnlock.name
            });

            if (result.success) {
                toast({ title: 'Power Unlocked!', description: result.message });
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Unlock Failed', description: error.message });
        } finally {
            setIsProcessingUnlock(false);
            setPowerToUnlock(null);
        }
    };
    
    const tiers = [1, 2, 3, 4];
    
    return (
        <>
            <AlertDialog open={isConfirming} onOpenChange={setIsConfirming}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Unlock "{powerToUnlock?.name}"?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will spend 1 Power Point. This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleConfirmUnlock}>Confirm</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            <div className="flex min-h-screen w-full flex-col">
                <DashboardHeader />
                <main className="flex-1 p-4 md:p-6 lg:p-8">
                    <div className="max-w-5xl mx-auto space-y-6">
                        <Button variant="outline" onClick={() => router.push('/dashboard')}>
                            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Dashboard
                        </Button>
                        <Card>
                             <CardHeader className="flex flex-row items-center justify-between">
                                <div>
                                    <CardTitle className="text-3xl font-headline flex items-center gap-2"><Dna /> Patrol Powers</CardTitle>
                                    <CardDescription>Spend Power Points to unlock new abilities for Patrols.</CardDescription>
                                </div>
                                <div className="text-center p-3 bg-secondary rounded-lg">
                                    <p className="text-sm font-semibold text-muted-foreground">Available Points</p>
                                    <p className="text-4xl font-bold">{student.unspentPatrolPowerPoints || 0}</p>
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-8">
                                {tiers.map(tier => {
                                    if (!classPowers) return null;
                                    const powersInTier = Object.values(classPowers).flat().filter(p => p.tier === tier);
                                    const isTierLocked = tier > 1 && unlockedTierCount[tier - 1] < 5;
                                    
                                    return (
                                        <div key={tier}>
                                            <div className="flex items-center gap-4 mb-2">
                                                <h3 className="text-2xl font-bold font-headline">Tier {tier}</h3>
                                                {isTierLocked && (
                                                     <TooltipProvider>
                                                        <Tooltip>
                                                            <TooltipTrigger>
                                                                <span className="text-xs text-muted-foreground flex items-center gap-1 cursor-help">
                                                                    <HelpCircle className="h-4 w-4" /> {tierRequirementMessages[tier-1]}
                                                                </span>
                                                            </TooltipTrigger>
                                                            <TooltipContent>
                                                                <p>{tierRequirementMessages[tier-1]}</p>
                                                            </TooltipContent>
                                                        </Tooltip>
                                                    </TooltipProvider>
                                                )}
                                            </div>
                                            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                                                {powersInTier.map(power => (
                                                    <PowerCard 
                                                        key={power.name} 
                                                        power={power} 
                                                        student={student}
                                                        onUnlock={handleUnlockClick}
                                                        isLocked={isTierLocked}
                                                        isAvailable={!isTierLocked && (student.unspentPatrolPowerPoints || 0) > 0}
                                                        isProcessing={isProcessingUnlock}
                                                    />
                                                ))}
                                            </div>
                                        </div>
                                    )
                                })}
                            </CardContent>
                        </Card>
                    </div>
                </main>
            </div>
        </>
    );
}
