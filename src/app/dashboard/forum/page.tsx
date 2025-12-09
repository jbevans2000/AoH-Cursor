
'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, onSnapshot, query, orderBy, getDoc, doc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { ForumTopic } from '@/lib/data';
import { DashboardHeader } from '@/components/dashboard/header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, BookHeart, MessageSquare, PlusCircle, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { ClientOnlyTime } from '@/components/client-only-time';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';

export default function ForumPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [user, setUser] = useState<User | null>(null);
    const [teacherUid, setTeacherUid] = useState<string | null>(null);
    const [topics, setTopics] = useState<ForumTopic[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const metaRef = doc(db, 'students', currentUser.uid);
                const metaSnap = await getDoc(metaRef);
                if (metaSnap.exists()) {
                    setTeacherUid(metaSnap.data().teacherUid);
                } else {
                    toast({ variant: 'destructive', title: 'Error', description: 'Could not find your guild information.' });
                    router.push('/dashboard');
                }
            } else {
                router.push('/');
            }
        });
        return () => unsubscribe();
    }, [router, toast]);

    useEffect(() => {
        if (!teacherUid) {
            if (!isLoading) setIsLoading(true);
            return;
        };

        const topicsRef = collection(db, 'teachers', teacherUid, 'forumTopics');
        const q = query(topicsRef, orderBy('isPinned', 'desc'), orderBy('lastReplyAt', 'desc'));
        
        const unsubscribe = onSnapshot(q, (snapshot) => {
            setTopics(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ForumTopic)));
            setIsLoading(false);
        }, (error) => {
            console.error("Error fetching topics: ", error);
            toast({ variant: 'destructive', title: 'Error', description: 'Could not load topics from the Hall of Whispers.' });
            setIsLoading(false);
        });

        return () => unsubscribe();
    }, [teacherUid, toast]);

    if (isLoading) {
        return (
             <div className="flex min-h-screen w-full flex-col">
                <DashboardHeader />
                <main className="flex-1 p-4 md:p-6 lg:p-8 flex items-center justify-center">
                    <Loader2 className="h-12 w-12 animate-spin" />
                </main>
            </div>
        );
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
                        <Link href="/dashboard/forum/new-topic" passHref>
                            <Button className="bg-primary hover:bg-primary/90 text-primary-foreground">
                                <PlusCircle className="mr-2 h-4 w-4" /> Create New Topic
                            </Button>
                        </Link>
                    </div>

                    <Card className="bg-card/80 backdrop-blur-sm">
                        <CardHeader className="text-center">
                            <BookHeart className="h-12 w-12 mx-auto text-primary" />
                            <CardTitle className="text-3xl font-headline mt-2">The Hall of Whispers</CardTitle>
                            <CardDescription>Discuss quests, strategies, and tales with your fellow guild members.</CardDescription>
                        </CardHeader>
                        <CardContent>
                             {topics.length === 0 ? (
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
