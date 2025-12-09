
'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, query, orderBy, onSnapshot, doc, getDoc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { ForumTopic, Student, Teacher } from '@/lib/data';

import { DashboardHeader } from '@/components/dashboard/header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, PlusCircle, MessageSquare, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { useToast } from '@/hooks/use-toast';
import { ClientOnlyTime } from '@/components/client-only-time';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

export default function StudentForumPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [user, setUser] = useState<User | null>(null);
    const [mainTeacherUid, setMainTeacherUid] = useState<string | null>(null);
    const [topics, setTopics] = useState<ForumTopic[]>([]);
    const [teacherData, setTeacherData] = useState<Partial<Teacher> | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const studentMetaRef = doc(db, 'students', currentUser.uid);
                const studentMetaSnap = await getDoc(studentMetaRef);
                if (studentMetaSnap.exists()) {
                    const uid = studentMetaSnap.data().teacherUid;
                    setMainTeacherUid(uid);
                } else {
                    toast({ variant: 'destructive', title: 'Error', description: 'Could not identify your guild.' });
                    router.push('/dashboard');
                }
            } else {
                router.push('/');
            }
        });
        return () => unsubscribe();
    }, [router, toast]);

    useEffect(() => {
        if (!mainTeacherUid) return;

        let unsubTopics: (() => void) | undefined;
        let unsubTeacher: (() => void) | undefined;

        const setupListeners = async () => {
            setIsLoading(true);
            try {
                // Listener for topics
                const topicsQuery = query(collection(db, 'teachers', mainTeacherUid, 'forumTopics'), orderBy('lastReplyAt', 'desc'));
                unsubTopics = onSnapshot(topicsQuery, (snapshot) => {
                    setTopics(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ForumTopic)));
                }, (error) => {
                    console.error("Error fetching topics:", error);
                    toast({ variant: 'destructive', title: 'Error', description: "Could not load topics from the Hall of Whispers." });
                });
                
                // Listener for teacher settings
                const teacherRef = doc(db, 'teachers', mainTeacherUid);
                unsubTeacher = onSnapshot(teacherRef, (docSnap) => {
                    if (docSnap.exists()) {
                        setTeacherData(docSnap.data());
                    }
                });

            } catch (error) {
                console.error("Error setting up listeners:", error);
            } finally {
                setIsLoading(false);
            }
        };

        setupListeners();
        
        return () => {
            unsubTopics?.();
            unsubTeacher?.();
        };

    }, [mainTeacherUid, toast]);

    const isForumEnabled = teacherData?.isForumEnabled ?? false;

    return (
        <div 
            className="flex min-h-screen w-full flex-col bg-cover bg-center"
            style={{ backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2Fenvato-labs-ai-a78eccd5-9dd1-4ce7-bad4-44d11234177c.jpg?alt=media&token=bfe048b0-1e6c-4281-9d4e-523263132966')`}}
        >
            <DashboardHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-4xl mx-auto space-y-6">
                    <Button variant="outline" onClick={() => router.push('/dashboard')} className="bg-background/80">
                        <ArrowLeft className="mr-2 h-4 w-4" /> Back to Dashboard
                    </Button>

                    <Card className="bg-card/80 backdrop-blur-sm">
                        <CardHeader className="flex flex-col md:flex-row md:items-center justify-between">
                            <div>
                                <CardTitle className="flex items-center gap-2 text-3xl">
                                    <MessageSquare className="h-8 w-8 text-primary" />
                                    The Hall of Whispers
                                </CardTitle>
                                <CardDescription>A place for all heroes to discuss their quests and findings.</CardDescription>
                            </div>
                            {isForumEnabled && (teacherData?.canStudentsCreateTopics ?? false) && (
                                <Link href="/dashboard/forum/new-topic" passHref>
                                    <Button className="mt-4 md:mt-0">
                                        <PlusCircle className="mr-2 h-4 w-4" />
                                        Create New Topic
                                    </Button>
                                </Link>
                            )}
                        </CardHeader>
                        <CardContent>
                             {!isForumEnabled ? (
                                <Alert variant="destructive" className="max-w-md mx-auto">
                                    <ShieldAlert className="h-4 w-4" />
                                    <AlertTitle>Forum Disabled</AlertTitle>
                                    <AlertDescription>The Guild Leader has currently disabled the Hall of Whispers.</AlertDescription>
                                </Alert>
                             ) : isLoading ? (
                                <div className="space-y-4">
                                    <Skeleton className="h-16 w-full" />
                                    <Skeleton className="h-16 w-full" />
                                    <Skeleton className="h-16 w-full" />
                                </div>
                            ) : topics.length === 0 ? (
                                <div className="text-center py-10">
                                    <p className="text-muted-foreground">The Hall of Whispers is quiet. Be the first to start a conversation!</p>
                                </div>
                            ) : (
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Topic</TableHead>
                                            <TableHead className="w-[100px] text-center">Replies</TableHead>
                                            <TableHead className="w-[200px] text-right">Last Reply</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {topics.map(topic => (
                                            <TableRow key={topic.id} className="cursor-pointer" onClick={() => router.push(`/dashboard/forum/${topic.id}`)}>
                                                <TableCell>
                                                    <p className="font-bold">{topic.title}</p>
                                                    <p className="text-sm text-muted-foreground">by {topic.creatorName} {topic.isTeacher ? '(Guild Leader)' : ''}</p>
                                                </TableCell>
                                                <TableCell className="text-center">{topic.replyCount || 0}</TableCell>
                                                <TableCell className="text-right text-sm text-muted-foreground">
                                                    {topic.lastReplyAt ? <ClientOnlyTime date={new Date(topic.lastReplyAt.seconds * 1000)} /> : <ClientOnlyTime date={new Date(topic.createdAt.seconds * 1000)} />}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </main>
        </div>
    );
}
