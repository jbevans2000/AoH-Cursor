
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
import { ArrowLeft, CheckCircle, Coins, Loader2, Skull, Star, Trophy, XCircle, Download } from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import Image from 'next/image';
import { cn } from '@/lib/utils';
import { ClientOnlyTime } from '@/components/client-only-time';
import jsPDF from 'jspdf';
import { Separator } from '@/components/ui/separator';


interface PatrolSummary extends ActivePatrol {
    result: 'victory' | 'defeat';
    xpGained?: number;
    goldGained?: number;
    baseXp?: number;
    baseGold?: number;
    scoreBonusXp?: number;
    scoreBonusGold?: number;
    lootBonusXp?: number;
    lootBonusGold?: number;
    endedAt: any;
    defeatText?: string;
    averageScore?: number;
    scoreBonusPercent?: number;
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

    const handleDownloadPdf = () => {
        if (!summary) return;

        const doc = new jsPDF();
        const margin = 15;
        let yPos = margin;

        const addText = (text: string, x: number, y: number, options?: any) => {
            const splitText = doc.splitTextToSize(text, 180);
            if (y + (splitText.length * 5) > 280) { // Check if text will overflow page
                doc.addPage();
                yPos = margin;
                y = yPos;
            }
            doc.text(splitText, x, y, options);
            yPos += (splitText.length * 5);
        };

        doc.setFontSize(18);
        addText(`Patrol Summary: ${summary.monster.name}`, margin, yPos);
        yPos += 10;
        
        doc.setFontSize(12);
        const date = summary.endedAt ? new Date(summary.endedAt.seconds * 1000).toLocaleString() : 'Date unknown';
        addText(`Completed on: ${date}`, margin, yPos);
        yPos += 10;

        if (summary.result === 'victory') {
            addText(`Result: VICTORY!`, margin, yPos);
            yPos += 5;
            addText(`Total XP Gained: ${summary.xpGained || 0}`, margin, yPos);
            yPos += 5;
            addText(`Total Gold Gained: ${summary.goldGained || 0}`, margin, yPos);
        } else {
            addText(`Result: DEFEAT`, margin, yPos);
        }
        yPos += 15;
        
        doc.setFontSize(14);
        addText('Battle Log:', margin, yPos);
        yPos += 8;
        doc.setFontSize(10);
        
        summary.history?.forEach((round, index) => {
            if (yPos > 260) {
                doc.addPage();
                yPos = margin;
            }
            
            doc.setFont(undefined, 'bold');
            addText(`Round ${index + 1}: ${round.question.text}`, margin, yPos);
            yPos += 2;
            doc.setFont(undefined, 'normal');

            addText(`Your Answer: ${round.answer}`, margin, yPos);
            yPos += 2;
            addText(`Feedback: ${round.feedback}`, margin, yPos);
            yPos += 2;
            addText(`Result: ${round.score ? (round.score * 100).toFixed(0) : '0'}% correct. Dealt ${round.damageDealt || 0} damage, took ${round.damageTaken || 0} damage.`, margin, yPos);

            if (round.monsterPowerUsed) {
                yPos += 2;
                 doc.setFont(undefined, 'italic');
                 addText(`${round.monsterPowerUsed.name}: ${round.monsterPowerUsed.description}`, margin + 5, yPos);
                 doc.setFont(undefined, 'normal');
            }
            yPos += 10;
        });

        doc.save(`Patrol_Summary_${summary.monster.name.replace(/ /g, '_')}.pdf`);
    };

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
                        <Card className="bg-card/80">
                            <CardHeader>
                                <CardTitle className="text-2xl text-center">Rewards Breakdown</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-3">
                                <div className="flex justify-between items-center p-2 bg-secondary rounded-md">
                                    <span>Base Reward</span>
                                    <span className="font-semibold">{summary.baseXp || 0} XP, {summary.baseGold || 0} Gold</span>
                                </div>
                                {summary.scoreBonusXp > 0 && (
                                    <div className="flex justify-between items-center p-2 bg-secondary rounded-md">
                                        <span>Performance Bonus ({summary.averageScore?.toFixed(1)}% score)</span>
                                        <span className="font-semibold text-green-500">+{summary.scoreBonusXp} XP, +{summary.scoreBonusGold} Gold</span>
                                    </div>
                                )}
                                {summary.lootBonusXp > 0 && (
                                    <div className="flex justify-between items-center p-2 bg-secondary rounded-md">
                                        <span>Loot Drop Bonus!</span>
                                        <span className="font-semibold text-yellow-500">+{summary.lootBonusXp} XP, +{summary.lootBonusGold} Gold</span>
                                    </div>
                                )}
                                <Separator />
                                <div className="flex justify-between items-center p-2">
                                    <span className="font-bold text-lg">Total</span>
                                    <span className="font-bold text-lg">{summary.xpGained || 0} XP, {summary.goldGained || 0} Gold</span>
                                </div>
                            </CardContent>
                        </Card>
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
                                            <p><span className="font-semibold">Feedback:</span> {round.feedback}</p>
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
                    <Button variant="secondary" onClick={handleDownloadPdf}>
                        <Download className="mr-2 h-4 w-4" /> Download Summary
                    </Button>
                    <Button variant="outline" onClick={() => router.push('/dashboard')}>
                         <ArrowLeft className="mr-2 h-4 w-4" /> Return to Dashboard
                    </Button>
                </CardFooter>
            </Card>
        </div>
    )
}
