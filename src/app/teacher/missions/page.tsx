
'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, query, where, onSnapshot, getDoc, doc, orderBy } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { Mission } from '@/lib/missions';
import type { Student } from '@/lib/data';
import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { ArrowLeft, BookMarked, Loader2, PlusCircle, Trash2, BookOpen } from 'lucide-react';
import Link from 'next/link';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { deleteMission } from '@/ai/flows/manage-missions';
import { useGuild } from '@/context/GuildContext';

interface Submission {
    id: string;
    status: 'draft' | 'submitted' | 'completed';
}

interface MissionWithSubmission extends Mission {
    submissionStatus?: 'draft' | 'submitted' | 'completed' | 'Not Started';
}

export default function StudentMissionsPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [user, setUser] = useState<User | null>(null);
    const [allMissions, setAllMissions] = useState<Mission[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isDeleting, setIsDeleting] = useState<string | null>(null);
    const { activeGuild } = useGuild();
    const [mainTeacherUid, setMainTeacherUid] = useState<string | null>(null);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (user) => {
            if (user) {
                setUser(user);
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

        setIsLoading(true);
        const missionsRef = collection(db, 'teachers', mainTeacherUid, 'missions');
        const q = query(missionsRef, orderBy('createdAt', 'desc'));

        const unsubscribe = onSnapshot(q, (snapshot) => {
            setAllMissions(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Mission)));
            setIsLoading(false);
        }, (error) => {
            console.error("Error fetching missions: ", error);
            toast({ variant: 'destructive', title: 'Error', description: 'Could not load your missions.' });
            setIsLoading(false);
        });

        return () => unsubscribe();

    }, [mainTeacherUid, toast]);

    const missions = useMemo(() => {
        if (!activeGuild) return [];
        return allMissions.filter(mission => {
            if (activeGuild.isPrimary) {
                // Show missions with the primary guildId OR no guildId at all (for backward compatibility)
                return !mission.guildId || mission.guildId === 'primary';
            }
            // For other guilds, only show missions that strictly match the guildId
            return mission.guildId === activeGuild.id;
        });
    }, [allMissions, activeGuild]);
    
    const handleDeleteMission = async (missionId: string) => {
        if (!mainTeacherUid) return;
        setIsDeleting(missionId);
        try {
            const result = await deleteMission(mainTeacherUid, missionId);
            if (result.success) {
                toast({ title: 'Mission Deleted', description: 'The mission has been permanently removed.' });
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Delete Failed', description: error.message });
        } finally {
            setIsDeleting(null);
        }
    };


    return (
        <div 
            className="flex min-h-screen w-full flex-col bg-cover bg-center"
            style={{ backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2Fenvato-labs-ai-a78eccd5-9dd1-4ce7-bad4-44d11234177c.jpg?alt=media&token=bfe048b0-1e6c-4281-9d4e-523263132966')`}}
        >
            <TeacherHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-4xl mx-auto space-y-6">
                    <div className="flex items-center justify-between">
                        <Button variant="outline" onClick={() => router.push('/teacher/dashboard')} className="bg-background/80">
                            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Podium
                        </Button>
                        <Button onClick={() => router.push('/teacher/missions/new')}>
                            <PlusCircle className="mr-2 h-4 w-4" /> Create New Mission
                        </Button>
                    </div>

                    <Card className="bg-card/80 backdrop-blur-sm">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2"><BookOpen /> Special Missions for {activeGuild?.name}</CardTitle>
                            <CardDescription>Manage your custom assignments. Students will see assigned missions on their dashboard.</CardDescription>
                        </CardHeader>
                        <CardContent>
                             {isLoading ? (
                                <div className="space-y-4">
                                    <Skeleton className="h-20 w-full" />
                                    <Skeleton className="h-20 w-full" />
                                </div>
                            ) : missions.length === 0 ? (
                                <div className="text-center py-12">
                                    <p className="text-muted-foreground">You haven't created any special missions for this guild yet.</p>
                                    <Button onClick={() => router.push('/teacher/missions/new')} className="mt-4">Create Your First Mission</Button>
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    {missions.map(mission => (
                                        <Card key={mission.id} className="hover:bg-muted/50 transition-colors">
                                             <CardHeader className="flex flex-row items-center justify-between p-4">
                                                <div>
                                                    <CardTitle className="flex items-center gap-2">
                                                        {mission.title}
                                                        <Badge variant={mission.isAssigned ? 'default' : 'secondary'}>
                                                            {mission.isAssigned ? 'Assigned' : 'Draft'}
                                                        </Badge>
                                                    </CardTitle>
                                                    <CardDescription>Created on {mission.createdAt ? format(new Date(mission.createdAt.seconds * 1000), 'PP') : 'date unknown'}</CardDescription>
                                                </div>
                                                <div className="flex gap-2">
                                                    <Button variant="outline" size="sm" asChild>
                                                        <Link href={`/teacher/missions/edit/${mission.id}`}>Edit</Link>
                                                    </Button>
                                                     <Button variant="secondary" size="sm" asChild>
                                                        <Link href={`/teacher/missions/submissions/${mission.id}`}>Submissions</Link>
                                                    </Button>
                                                    <AlertDialog>
                                                        <AlertDialogTrigger asChild>
                                                            <Button variant="destructive" size="icon" disabled={isDeleting === mission.id}>
                                                                {isDeleting === mission.id ? <Loader2 className="h-4 w-4 animate-spin"/> : <Trash2 className="h-4 w-4" />}
                                                            </Button>
                                                        </AlertDialogTrigger>
                                                        <AlertDialogContent>
                                                            <AlertDialogHeader>
                                                                <AlertDialogTitle>Delete "{mission.title}"?</AlertDialogTitle>
                                                                <AlertDialogDescription>This will permanently delete this mission and all student submissions for it. This action cannot be undone.</AlertDialogDescription>
                                                            </AlertDialogHeader>
                                                            <AlertDialogFooter>
                                                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                                                <AlertDialogAction onClick={() => handleDeleteMission(mission.id)} className="bg-destructive hover:bg-destructive/90">Delete Mission</AlertDialogAction>
                                                            </AlertDialogFooter>
                                                        </AlertDialogContent>
                                                    </AlertDialog>
                                                </div>
                                            </CardHeader>
                                        </Card>
                                    ))}
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </main>
        </div>
    );
}
