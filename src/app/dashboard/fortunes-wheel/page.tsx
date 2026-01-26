
'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot, getDoc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { Student } from '@/lib/data';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { ArrowLeft, Loader2, Dices, Coins, Star } from 'lucide-react';
import Image from 'next/image';
import { spinFortunesWheel } from '@/ai/flows/fortunes-wheel';
import { getDuelSettings, type DuelSettings } from '@/ai/flows/manage-duels';

const rewardsTable = [
    { outcome: "Jackpot!", goldMultiplier: "5x", xpMultiplier: "5x", probability: 1, image: "https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Fortunes%20Wheel%2Fimage-gen%20(26).png?alt=media&token=f97e96f1-d718-4cc3-afcc-ef6c2723e9ed" },
    { outcome: "Major Win", goldMultiplier: "2.5x", xpMultiplier: "1.5x", probability: 4, image: "https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Fortunes%20Wheel%2Fimage-gen%20(22).png?alt=media&token=e2f5761f-11f4-48c5-9ae0-d424183172f3" },
    { outcome: "Standard Win", goldMultiplier: "1.5x", xpMultiplier: "1x", probability: 15, image: "https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Fortunes%20Wheel%2Fimage-gen%20(22).png?alt=media&token=e2f5761f-11f4-48c5-9ae0-d424183172f3" },
    { outcome: "Break Even", goldMultiplier: "1x", xpMultiplier: "0x", probability: 30, image: "https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Fortunes%20Wheel%2Fimage-gen%20(23).png?alt=media&token=22c7eb33-ac64-4a12-8f5c-2b079e1a3bbd" },
    { outcome: "Minor Loss", goldMultiplier: "0.5x", xpMultiplier: "0x", probability: 40, image: "https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Fortunes%20Wheel%2Fimage-gen%20(25).png?alt=media&token=8207aa22-3e49-42ad-996f-b75394620322" },
    { outcome: "Total Loss", goldMultiplier: "0x", xpMultiplier: "0x", probability: 10, image: "https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Fortunes%20Wheel%2Fimage-gen%20(24).png?alt=media&token=539e5a19-4dc6-4a30-a853-3cdea7e84c41" },
];

const betOptions = [50, 100, 200, 300, 400, 500];

export default function FortunesWheelPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [user, setUser] = useState<User | null>(null);
    const [student, setStudent] = useState<Student | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [duelSettings, setDuelSettings] = useState<DuelSettings | null>(null);

    const [isBetting, setIsBetting] = useState(false);
    const [isSpinning, setIsSpinning] = useState(false);
    const [spinResult, setSpinResult] = useState<{ outcome: string, winnings: { gold: number, xp: number }, netGoldChange: number, image: string } | null>(null);
    
    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const studentMetaRef = doc(db, 'students', currentUser.uid);
                const studentMetaSnap = await getDoc(studentMetaRef);
                if (studentMetaSnap.exists()) {
                    const teacherUid = studentMetaSnap.data().teacherUid;
                    const studentRef = doc(db, 'teachers', teacherUid, 'students', currentUser.uid);

                    const settings = await getDuelSettings(teacherUid);
                    setDuelSettings(settings);

                    const unsubStudent = onSnapshot(studentRef, (docSnap) => {
                        if (docSnap.exists()) {
                            setStudent({ uid: docSnap.id, teacherUid, ...docSnap.data() } as Student);
                        }
                        setIsLoading(false);
                    });
                    return () => unsubStudent();
                } else {
                    router.push('/dashboard');
                }
            } else {
                router.push('/');
            }
        });
        return () => unsubscribe();
    }, [router]);

    const handleSpin = async (betAmount: number) => {
        if (!student || !user) return;
        setIsBetting(false);
        setIsSpinning(true);
        setSpinResult(null);

        try {
            const result = await spinFortunesWheel({
                teacherUid: student.teacherUid,
                studentUid: user.uid,
                betAmount,
            });
            if (result.success && result.data) {
                setTimeout(() => { // Delay showing the result for dramatic effect
                    setSpinResult(result.data!);
                    setIsSpinning(false);
                }, 3000);
            } else {
                throw new Error(result.error || 'The wheel is stuck. Please try again.');
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Spin Failed', description: error.message });
            setIsSpinning(false);
        }
    };
    
    if (isLoading || !student) {
        return (
            <div className="flex items-center justify-center h-screen bg-gray-900">
                <Loader2 className="h-16 w-16 animate-spin text-primary" />
            </div>
        )
    }

    if (duelSettings && !duelSettings.isFortunesWheelEnabled) {
         return (
            <div className="relative flex min-h-screen w-full flex-col items-center justify-center p-4">
                <div 
                    className="absolute inset-0 -z-10"
                    style={{
                        backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Fortunes%20Wheel%2FImage_fx%20(35).png?alt=media&token=57b727cb-c4e3-493d-93d2-5089753df71b')`,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                        backgroundAttachment: 'fixed',
                    }}
                />
                <div className="absolute inset-0 -z-10 bg-black/50" />
                <Card className="text-center bg-card/80 backdrop-blur-sm max-w-lg">
                    <CardHeader>
                        <CardTitle>Fortune's Wheel is Closed</CardTitle>
                        <CardDescription>The Guild Leader has currently closed the Fortune's Wheel. Check back later!</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Button onClick={() => router.push('/dashboard')}>Return to Dashboard</Button>
                    </CardContent>
                </Card>
            </div>
        )
    }

    const spinsToday = student.dailyWheelSpins || 0;
    const spinsLeft = 5 - spinsToday;

    return (
        <div className="relative flex min-h-screen w-full flex-col">
            <div 
                className="absolute inset-0 -z-10"
                style={{
                    backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Fortunes%20Wheel%2FImage_fx%20(35).png?alt=media&token=57b727cb-c4e3-493d-93d2-5089753df71b')`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    backgroundAttachment: 'fixed',
                }}
            />
             <div className="absolute inset-0 -z-10 bg-black/50" />
            <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b border-gray-700 bg-background/30 px-4 backdrop-blur-sm md:px-6">
                <Button variant="outline" onClick={() => router.push('/dashboard')}>
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Return to Dashboard
                </Button>
            </header>
            <main className="flex-1 p-4 md:p-6 lg:p-8 flex flex-col items-center justify-center">
                <div className="w-full max-w-4xl space-y-6">
                    <Card className="text-center bg-card/80 backdrop-blur-sm">
                        <CardHeader>
                             <div className="flex justify-center mb-2">
                                <Dices className="h-12 w-12 text-primary" />
                            </div>
                            <CardTitle className="text-3xl">Fortune's Wheel</CardTitle>
                            <CardDescription>Test your luck! Place a bet and spin the wheel for a chance to win Gold and XP.</CardDescription>
                        </CardHeader>
                        <CardContent>
                             <div className="text-2xl font-bold mb-2">
                                Your Gold: <span className="text-amber-500">{student.gold.toLocaleString()}</span>
                            </div>
                            <div className="text-lg font-semibold mb-4">
                                Spins Left Today: <span className="text-primary">{spinsLeft} / 5</span>
                            </div>
                            <Button size="lg" className="text-lg py-8 px-12" onClick={() => setIsBetting(true)} disabled={isSpinning || spinsLeft <= 0}>
                                <Dices className="mr-2 h-6 w-6" />
                                {spinsLeft > 0 ? 'Place Your Bet & Spin!' : 'No Spins Left Today'}
                            </Button>
                        </CardContent>
                    </Card>

                    <Card className="bg-card/80 backdrop-blur-sm">
                        <CardHeader>
                            <CardTitle>Possible Outcomes</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Outcome</TableHead>
                                        <TableHead>Gold Multiplier</TableHead>
                                        <TableHead>XP Multiplier</TableHead>
                                        <TableHead>Probability</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {rewardsTable.map((row, i) => (
                                        <TableRow key={i}>
                                            <TableCell className="font-semibold">{row.outcome}</TableCell>
                                            <TableCell>{row.goldMultiplier}</TableCell>
                                            <TableCell>{row.xpMultiplier}</TableCell>
                                            <TableCell>{row.probability}%</TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </div>
            </main>
            
            <Dialog open={isBetting} onOpenChange={setIsBetting}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Place Your Bet</DialogTitle>
                        <DialogDescription>Choose how much gold you wish to wager.</DialogDescription>
                    </DialogHeader>
                    <div className="grid grid-cols-2 gap-4 py-4">
                        {betOptions.map(amount => (
                            <Button
                                key={amount}
                                variant="outline"
                                className="h-16 text-lg"
                                onClick={() => handleSpin(amount)}
                                disabled={student.gold < amount}
                            >
                                {amount} Gold
                            </Button>
                        ))}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isSpinning}>
                <DialogContent className="bg-transparent border-none shadow-none flex items-center justify-center p-0 max-w-lg">
                    <Image 
                        src="https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Fortunes%20Wheel%2FFortunes%20Wheel.gif?alt=media&token=82d1b2d6-8dd9-4e61-b752-726416a2aacb"
                        alt="Spinning wheel"
                        width={500}
                        height={500}
                        unoptimized
                    />
                </DialogContent>
            </Dialog>
            
            <Dialog open={!!spinResult} onOpenChange={() => setSpinResult(null)}>
                <DialogContent className="p-0 border-0 bg-transparent max-w-4xl">
                    <div className="relative aspect-square w-full rounded-lg overflow-hidden">
                        <Image src={spinResult?.image || ''} alt={spinResult?.outcome || ''} fill className="object-contain" />
                        <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center p-8 text-center text-white">
                            <h2 className="text-5xl font-headline text-shadow-lg">{spinResult?.outcome}</h2>
                            <div className="mt-4 text-2xl space-y-2">
                                <p className="flex items-center justify-center gap-2"><Coins className="h-6 w-6 text-amber-400" /> You {spinResult && spinResult.netGoldChange >= 0 ? 'won' : 'lost'} {Math.abs(spinResult?.netGoldChange || 0)} Gold!</p>
                                <p className="flex items-center justify-center gap-2"><Star className="h-6 w-6 text-yellow-300" /> You gained {spinResult?.winnings.xp || 0} XP!</p>
                            </div>
                            <Button className="mt-8" onClick={() => setSpinResult(null)}>Close</Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
