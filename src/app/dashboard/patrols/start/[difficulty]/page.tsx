
'use client';

import { useState, useEffect, useCallback, Suspense, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc, setDoc, collection, getDocs, writeBatch, deleteDoc } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import type { Student } from '@/lib/data';
import type { Monster, PatrolQuestion } from '@/lib/patrols';
import { generateGearingUpText, getPatrolEncounter } from '@/ai/flows/patrol-encounter-flow';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Loader2, ArrowLeft, ArrowRight, BookOpen } from 'lucide-react';
import Image from 'next/image';
import { getPatrolSettings } from '@/ai/flows/manage-patrols';

interface EncounterData {
    monster: Monster;
    question: PatrolQuestion;
    encounterText: string;
}

const locationData = {
    meadows: {
        bg: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Patrols%2FImage_fx.png?alt=media&token=991323a3-b09b-44dc-8885-69a56f490746',
        name: 'Meadows'
    },
    badlands: {
        bg: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Patrols%2FImage_fx%20(1).png?alt=media&token=a94604c5-3a4f-427c-b766-9d0860227111',
        name: 'Badlands'
    },
    mountains: {
        bg: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Patrols%2FImage_fx%20(2).png?alt=media&token=5b652c0c-2701-4e8d-96dd-88e37be151eb',
        name: 'Mountains'
    }
};

function PatrolStartContent() {
    const router = useRouter();
    const params = useParams();
    const { toast } = useToast();
    const difficulty = params.difficulty as keyof typeof locationData;

    const [step, setStep] = useState<'loading' | 'gearingUp' | 'encounter' | 'error'>('loading');
    const [flavorText, setFlavorText] = useState('');
    const [encounterData, setEncounterData] = useState<EncounterData | null>(null);
    const [errorMessage, setErrorMessage] = useState('');
    const [user, setUser] = useState<User | null>(null);
    const [teacherUid, setTeacherUid] = useState<string | null>(null);
    const [student, setStudent] = useState<Student | null>(null);
    const gearingUpTextFetched = useRef(false);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const studentMetaRef = doc(db, 'students', currentUser.uid);
                const metaSnap = await getDoc(studentMetaRef);
                if (metaSnap.exists()) {
                    const studentTeacherUid = metaSnap.data().teacherUid;
                    setTeacherUid(studentTeacherUid);
                    const studentRef = doc(db, 'teachers', studentTeacherUid, 'students', currentUser.uid);
                    const studentSnap = await getDoc(studentRef);
                    if (studentSnap.exists()) {
                        setStudent(studentSnap.data() as Student);
                    } else {
                        setErrorMessage("Your hero's data could not be found.");
                        setStep('error');
                    }
                } else {
                    setErrorMessage("Could not find your student data.");
                    setStep('error');
                }
            } else {
                router.push('/');
            }
        });
        return () => unsubscribe();
    }, [router]);

    useEffect(() => {
        if (!difficulty || gearingUpTextFetched.current || !teacherUid || !user || !student) return;
        gearingUpTextFetched.current = true;

        const fetchGearingUpText = async () => {
            try {
                const settings = await getPatrolSettings(teacherUid);
                
                if ((student.dailyPatrols || 0) >= (settings.dailyPatrolLimit || 5)) {
                    throw new Error(`You have already completed your daily limit of ${settings.dailyPatrolLimit || 5} patrols.`);
                }
                
                if (student.hp <= 0) {
                    throw new Error("You are too injured to go on patrol. You must be healed first.");
                }

                const locationName = locationData[difficulty]?.name || 'the wilderness';
                const text = await generateGearingUpText({ difficulty: locationName });
                setFlavorText(text);
                setStep('gearingUp');
            } catch (err: any) {
                setErrorMessage(err.message || "Failed to prepare the patrol.");
                setStep('error');
            }
        };

        fetchGearingUpText();
    }, [difficulty, teacherUid, user, student]);

    const handleProceed = async () => {
        if (!teacherUid || !student) return;
        setStep('loading');
        try {
            const locationName = locationData[difficulty]?.name as 'Meadows' | 'Badlands' | 'Mountains';
            if (!locationName) throw new Error("Invalid patrol location.");
            
            const data = await getPatrolEncounter({
                difficulty: locationName,
                teacherUid
            });
            setEncounterData(data);
            setFlavorText(data.encounterText);
            setStep('encounter');
        } catch (err: any) {
            setErrorMessage(err.message || "Failed to find an encounter.");
            setStep('error');
        }
    };
    
    const handleBeginCombat = async () => {
        if (!teacherUid || !user || !encounterData) return;
        setStep('loading');
        try {
            const studentRef = doc(db, 'teachers', teacherUid, 'students', user.uid);
            const patrolDocRef = doc(studentRef, 'patrols', 'active_patrol');

            // --- MORE ROBUST CLEANUP ---
            const oldPatrolSnap = await getDoc(patrolDocRef);
            if (oldPatrolSnap.exists()) {
                // Delete the log subcollection first
                const logRef = collection(patrolDocRef, 'log');
                const logSnapshot = await getDocs(logRef);
                const batch = writeBatch(db);
                logSnapshot.forEach(logDoc => batch.delete(logDoc.ref));
                await batch.commit(); // Commit deletions of subcollection
                
                // Now delete the main document
                await deleteDoc(patrolDocRef);
            }
            // --- END CLEANUP ---

            // Recreate the document with fresh data
            await setDoc(patrolDocRef, {
                ...encounterData,
                monsterCurrentHp: encounterData.monster.maxHp,
                startedAt: new Date(),
                usedQuestionIds: [encounterData.question.id],
                history: [],
                damageBuff: 0,
                defenseBuff: 0,
                shieldAmount: 0,
                powerUsersThisRound: [],
                queuedDamage: 0,
            });
            router.push('/dashboard/patrols/combat');
        } catch (err: any) {
            setErrorMessage(err.message || "Could not start combat session.");
            setStep('error');
        }
    };

    const locationInfo = locationData[difficulty];

    if (!locationInfo) {
        return (
            <div className="flex items-center justify-center min-h-screen">
                <Card className="max-w-lg text-center">
                    <CardHeader>
                        <CardTitle>Invalid Patrol Zone</CardTitle>
                        <CardDescription>The area you're trying to enter does not exist.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Button onClick={() => router.push('/dashboard/patrols')}>Back to Patrol Selection</Button>
                    </CardContent>
                </Card>
            </div>
        )
    }

    const renderContent = () => {
        switch (step) {
            case 'loading':
                return <Loader2 className="h-16 w-16 animate-spin text-primary" />;
            case 'error':
                return (
                    <>
                        <CardTitle className="text-destructive">An Error Occurred</CardTitle>
                        <p className="text-muted-foreground">{errorMessage}</p>
                        <Button onClick={() => router.push('/dashboard/patrols')}>Back to Patrol Selection</Button>
                    </>
                );
            case 'gearingUp':
                return (
                    <>
                        <CardTitle className="text-3xl font-headline">Gearing Up</CardTitle>
                        <p className="text-lg text-muted-foreground">{flavorText}</p>
                        <Button onClick={handleProceed} size="lg">
                            Proceed <ArrowRight className="ml-2 h-5 w-5" />
                        </Button>
                    </>
                );
            case 'encounter':
                return (
                    <>
                         <CardTitle className="text-3xl font-headline">Encounter!</CardTitle>
                        <p className="text-lg text-muted-foreground">{flavorText}</p>
                        <Button onClick={handleBeginCombat} size="lg">
                            Begin Combat! <BookOpen className="ml-2 h-5 w-5" />
                        </Button>
                    </>
                );
        }
    };

    return (
        <div 
            className="relative flex min-h-screen w-full flex-col items-center justify-center p-4"
        >
            <Image
                src={locationInfo.bg}
                alt={`${locationInfo.name} background`}
                fill
                className="object-cover -z-10"
                priority
            />
             <div className="absolute inset-0 bg-black/60 -z-10" />
            <div className="absolute top-4 left-4">
                <Button variant="outline" onClick={() => router.push('/dashboard/patrols')}>
                    <ArrowLeft className="mr-2 h-4 w-4" /> Cancel Patrol
                </Button>
            </div>
            <Card className="max-w-2xl text-center bg-card/80 backdrop-blur-sm p-8 space-y-6">
                {renderContent()}
            </Card>
        </div>
    );
}

export default function Page() {
    return (
        <Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="h-16 w-16 animate-spin"/></div>}>
            <PatrolStartContent />
        </Suspense>
    )
}
