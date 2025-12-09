
'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, onSnapshot, query, orderBy, getDoc, doc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { ForumTopic, Student, Teacher } from '@/lib/data';

import { DashboardHeader } from '@/components/dashboard/header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, BookHeart, MessageSquare, PlusCircle } from 'lucide-react';
import Link from 'next/link';
import { ClientOnlyTime } from '@/components/client-only-time';
import { Badge } from '@/components/ui/badge';

export default function ForumPage() {
    const router = useRouter();
    const [user, setUser] = useState<User | null>(null);
    const [teacherUid, setTeacherUid] = useState<string | null>(null);
    const [student, setStudent] = useState<Student | null>(null);
    const [allTopics, setAllTopics] = useState<ForumTopic[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isForumEnabled, setIsForumEnabled] = useState(true);
    const [canStudentsCreateTopics, setCanStudentsCreateTopics] = useState(true);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const studentMetaRef = doc(db, 'students', currentUser.uid);
                const metaSnap = await getDoc(studentMetaRef);
                if (metaSnap.exists()) {
                    const foundTeacherUid = metaSnap.data().teacherUid;
                    setTeacherUid(foundTeacherUid);
                    const studentRef = doc(db, 'teachers', foundTeacherUid, 'students', currentUser.uid);
                    onSnapshot(studentRef, (doc) => setStudent(doc.data() as Student));

                } else {
                    router.push('/dashboard');
                }
            } else {
                router.push('/');
            }
        });
        return () => unsubscribe();
    }, [router]);

    useEffect(() => {
        if (!teacherUid) return;

        const teacherRef = doc(db, 'teachers', teacherUid);
        const unsubTeacher = onSnapshot(teacherRef, (docSnap) => {
            if (docSnap.exists()) {
                const data = docSnap.data() as Teacher;
                setIsForumEnabled(data.isForumEnabled ?? true);
                setCanStudentsCreateTopics(data.canStudentsCreateTopics ?? true);
            }
        });

        const topicsRef = collection(db, 'teachers', teacherUid, 'forumTopics');
        const q = query(topicsRef, orderBy('isPinned', 'desc'), orderBy('lastReplyAt', 'desc'));
        const unsubTopics = onSnapshot(q, (snapshot) => {
            setAllTopics(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ForumTopic)));
            setIsLoading(false);
        }, (error) => {
             console.error("Error fetching topics: ", error);
             setIsLoading(false);
        });

        return () => {
            unsubTeacher();
            unsubTopics();
        };

    }, [teacherUid]);

    const topics = useMemo(() => {
        if (!student) return [];
        const studentGuildId = student.guildId || 'primary';
        return allTopics.filter(topic => (topic.guildId || 'primary') === studentGuildId);
    }, [allTopics, student]);
    
    if (!isForumEnabled && !isLoading) {
        return (
             <div className="flex min-h-screen w-full flex-col">
                <DashboardHeader />
                 <main className="flex-1 p-4 md:p-6 lg:p-8 flex items-center justify-center">
                    <Card className="text-center">
                        <CardHeader>
                            <CardTitle>The Hall of Whispers is Closed</CardTitle>
                            <CardDescription>Your Guild Leader has currently disabled the forum.</CardDescription>
                        </CardHeader>
                        <CardContent>
                             <Button onClick={() => router.push('/dashboard')}>Return to Dashboard</Button>
                        </CardContent>
                    </Card>
                </main>
            </div>
        )
    }

    return (
        <div 
            className="flex min-h-screen w-full flex-col bg-cover bg-center"
            style={{ backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2Fenvato-labs-ai-a78eccd5-9dd1-4ce7-bad4-44d11234177c.jpg?alt=media&token=bfe048b0-1e6c-4281-9d4e-523263132966')`}}
        >
            <DashboardHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-4xl mx-auto space-y-6">
                     <div className="flex items-center justify-between">
                        <Button variant="outline" onClick={() => router.push('/dashboard')} className="bg-background/80">
                            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Dashboard
                        </Button>
                        {canStudentsCreateTopics && (
                            <Link href="/dashboard/forum/new-topic" passHref>
                                <Button className="bg-primary hover:bg-primary/90 text-primary-foreground">
                                    <PlusCircle className="mr-2 h-4 w-4" /> Create New Topic
                                </Button>
                            </Link>
                        )}
                    </div>

                    <Card className="bg-card/80 backdrop-blur-sm">
                        <CardHeader className="text-center">
                            <BookHeart className="h-12 w-12 mx-auto text-primary" />
                            <CardTitle className="text-3xl font-headline mt-2">The Hall of Whispers</CardTitle>
                            <CardDescription>Discuss quests, strategies, and tales with your fellow guild members.</CardDescription>
                        </CardHeader>
                        <CardContent>
                             {isLoading ? (
                                <div className="space-y-4">
                                    <Skeleton className="h-20 w-full" />
                                    <Skeleton className="h-20 w-full" />
                                    <Skeleton className="h-20 w-full" />
                                </div>
                            ) : topics.length === 0 ? (
                                <div className="text-center py-10 text-muted-foreground">
                                    <p>The hall is quiet. Be the first to start a conversation!</p>
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    {topics.map(topic => (
                                        <Link key={topic.id} href={`/dashboard/forum/${topic.id}`} passHref>
                                            <div className="block border p-4 rounded-lg hover:bg-primary/10 transition-colors cursor-pointer">
                                                <div className="flex justify-between items-start">
                                                    <div>
                                                        <h3 className="font-semibold text-lg flex items-center gap-2">
                                                            {topic.isPinned && <Badge variant="default">Pinned</Badge>}
                                                            {topic.isLocked && <Badge variant="destructive">Locked</Badge>}
                                                            {topic.title}
                                                        </h3>
                                                        <p className="text-sm text-muted-foreground">
                                                            Started by {topic.creatorName}
                                                        </p>
                                                    </div>
                                                    <div className="text-right text-sm">
                                                        <div className="flex items-center gap-2 text-muted-foreground">
                                                            <MessageSquare className="h-4 w-4"/>
                                                            {topic.replyCount || 0} replies
                                                        </div>
                                                        <p className="text-xs">
                                                            Last reply <ClientOnlyTime date={new Date(topic.lastReplyAt?.seconds * 1000)} />
                                                        </p>
                                                    </div>
                                                </div>
                                            </div>
                                        </Link>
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
