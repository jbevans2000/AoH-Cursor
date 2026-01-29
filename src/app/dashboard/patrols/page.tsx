
'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { Student } from '@/lib/data';
import type { PatrolSettings } from '@/lib/patrols';
import { getPatrolSettings } from '@/ai/flows/manage-patrols';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, Loader2, Star, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import { cn } from '@/lib/utils';
import { DashboardHeader } from '@/components/dashboard/header';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"

const locationData = {
    Meadows: {
        xp: 0,
        image: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Patrols%2FImage_fx.png?alt=media&token=991323a3-b09b-44dc-8885-69a56f490746',
        description: 'A calm and relatively safe area, perfect for new heroes.'
    },
    Badlands: {
        xp: 0,
        image: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Patrols%2FImage_fx%20(1).png?alt=media&token=a94604c5-3a4f-427c-b766-9d0860227111',
        description: 'A rugged and dangerous wasteland with tougher foes.'
    },
    Mountains: {
        xp: 0,
        image: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Patrols%2FImage_fx%20(2).png?alt=media&token=5b652c0c-2701-4e8d-96dd-88e37be151eb',
        description: 'The treacherous peaks, home to the most formidable monsters.'
    }
};

type Difficulty = keyof typeof locationData;

export default function PatrolsPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [user, setUser] = useState<User | null>(null);
    const [student, setStudent] = useState<Student | null>(null);
    const [teacherUid, setTeacherUid] = useState<string | null>(null);
    const [settings, setSettings] = useState<PatrolSettings | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const studentMetaRef = doc(db, 'students', currentUser.uid);
                const metaSnap = await onSnapshot(studentMetaRef, (docSnap) => {
                    if (docSnap.exists()) {
                        setTeacherUid(docSnap.data().teacherUid);
                    } else {
                        toast({ variant: 'destructive', title: 'Error', description: 'Student data not found.' });
                        router.push('/dashboard');
                    }
                });
                return () => metaSnap();
            } else {
                router.push('/');
            }
        });
        return () => unsubscribe();
    }, [router, toast]);
    
    useEffect(() => {
        if (!teacherUid) return;

        let unsubStudent: () => void;
        const fetchInitialData = async () => {
             try {
                const fetchedSettings = await getPatrolSettings(teacherUid);
                setSettings(fetchedSettings);
                
                if (user) {
                    const studentRef = doc(db, 'teachers', teacherUid, 'students', user.uid);
                    unsubStudent = onSnapshot(studentRef, (docSnap) => {
                        if (docSnap.exists()) {
                            setStudent({ uid: docSnap.id, ...docSnap.data() } as Student);
                        }
                    });
                }
            } catch (error) {
                console.error("Error fetching patrol settings:", error);
                toast({ variant: 'destructive', title: 'Error', description: 'Could not load patrol settings.' });
            } finally {
                setIsLoading(false);
            }
        }

        fetchInitialData();
        
        return () => {
            if (unsubStudent) unsubStudent();
        }

    }, [teacherUid, user, toast]);

    if (isLoading || !settings || !student) {
        return (
             <div className="flex flex-col min-h-screen">
                <DashboardHeader />
                <main className="flex-1 p-4 md:p-6 lg:p-8 flex items-center justify-center">
                    <Loader2 className="h-16 w-16 animate-spin text-primary" />
                </main>
            </div>
        )
    }

    if (!settings.isPatrolsEnabled) {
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
                        <CardTitle>Patrols are Currently Paused</CardTitle>
                        <CardDescription>The Guild Leader has currently closed the patrol routes. Check back later!</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Button onClick={() => router.push('/dashboard')}>Return to Dashboard</Button>
                    </CardContent>
                </Card>
            </div>
        )
    }

    const patrolsLeft = (settings.dailyPatrolLimit || 5) - (student.dailyPatrols || 0);

    return (
        <TooltipProvider>
            <div className="flex min-h-screen w-full flex-col">
                <div className="absolute inset-0 -z-10 bg-black/50" />
                <DashboardHeader />
                <main className="flex-1 p-4 md:p-6 lg:p-8">
                    <div className="max-w-6xl mx-auto space-y-6">
                        <Button variant="outline" onClick={() => router.push('/dashboard')}>
                            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Dashboard
                        </Button>
                        <Card className="text-center">
                            <CardHeader>
                                <CardTitle className="text-3xl font-headline">Patrol the Realm</CardTitle>
                                <CardDescription>Venture into the wilds to test your knowledge against fierce beasts.</CardDescription>
                                <p className="pt-2 font-bold text-lg">Daily Patrols Remaining: {patrolsLeft > 0 ? patrolsLeft : 0} / {settings.dailyPatrolLimit || 5}</p>
                            </CardHeader>
                        </Card>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            {(Object.keys(locationData) as Difficulty[]).map(difficulty => {
                                const data = locationData[difficulty];
                                const xp = settings.rewards[difficulty.toLowerCase() as keyof typeof settings.rewards]?.xp || 0;
                                const isDisabled = patrolsLeft <= 0 || student.hp <= 0;
                                return (
                                     <Tooltip key={difficulty}>
                                        <TooltipTrigger asChild>
                                            <Link href={isDisabled ? '#' : `/dashboard/patrols/${difficulty.toLowerCase()}/start`} passHref>
                                                <Card className={cn(
                                                    "overflow-hidden relative h-80 flex flex-col justify-end text-white group",
                                                    isDisabled ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:scale-105 transition-transform"
                                                )}>
                                                    <Image src={data.image} alt={difficulty} fill className="object-cover z-0 transition-transform group-hover:scale-110"/>
                                                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent z-10" />
                                                    <CardHeader className="z-20">
                                                        <CardTitle className="text-3xl font-headline text-shadow-lg">{difficulty}</CardTitle>
                                                        <CardDescription className="text-white/80">{data.description}</CardDescription>
                                                    </CardHeader>
                                                    <CardContent className="z-20">
                                                        <div className="flex items-center justify-center gap-2 text-xl font-bold">
                                                            <Star className="h-6 w-6 text-yellow-400" />
                                                            <span>{xp} XP per Monster</span>
                                                        </div>
                                                    </CardContent>
                                                </Card>
                                            </Link>
                                        </TooltipTrigger>
                                        {isDisabled && (
                                            <TooltipContent>
                                                <p>
                                                    {student.hp <= 0
                                                        ? "You are too injured to patrol. You must be healed first!"
                                                        : "You have reached your daily patrol limit."}
                                                </p>
                                            </TooltipContent>
                                        )}
                                    </Tooltip>
                                )
                            })}
                        </div>
                    </div>
                </main>
            </div>
        </TooltipProvider>
    )
}
