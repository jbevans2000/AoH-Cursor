
'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, query, orderBy, onSnapshot, doc, getDoc, where } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { ForumTopic, Student, Teacher } from '@/lib/data';

import { DashboardHeader } from '@/components/dashboard/header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, PlusCircle, MessageSquare, ShieldAlert, Edit, CheckCircle } from 'lucide-react';
import Link from 'next/link';
import { useToast } from '@/hooks/use-toast';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { TopicReplies } from '@/app/teacher/forum/topic-replies';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';


export default function StudentForumPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [user, setUser] = useState<User | null>(null);
    const [student, setStudent] = useState<Student | null>(null);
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
                    
                    const studentRef = doc(db, 'teachers', uid, 'students', currentUser.uid);
                    const unsubStudent = onSnapshot(studentRef, (doc) => {
                        setStudent(doc.data() as Student);
                    });

                    // Set up listener for teacher data
                    const teacherRef = doc(db, 'teachers', uid);
                    const unsubTeacher = onSnapshot(teacherRef, (docSnap) => {
                        if (docSnap.exists()) {
                            setTeacherData(docSnap.data());
                        }
                    });

                    return () => {
                        unsubStudent();
                        unsubTeacher();
                    };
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

        setIsLoading(true);
        const topicsQuery = query(collection(db, 'teachers', mainTeacherUid, 'forumTopics'), orderBy('lastReplyAt', 'desc'));
        const unsubTopics = onSnapshot(topicsQuery, (snapshot) => {
            setTopics(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ForumTopic)));
            setIsLoading(false);
        }, (error) => {
            console.error("Error fetching topics:", error);
            toast({ variant: 'destructive', title: 'Error', description: "Could not load topics from the Hall of Whispers." });
            setIsLoading(false);
        });
        
        return () => {
            unsubTopics();
        };

    }, [mainTeacherUid, toast]);

    const visibleTopics = useMemo(() => {
        if (!user) return [];
        return topics.filter(topic => {
            if (topic.isTeacher) return true;
            if (topic.creatorUid === user.uid) return true;
            return topic.isApproved === true;
        });
    }, [topics, user]);

    const isForumEnabled = teacherData?.isForumEnabled ?? false;
    const canStudentsCreateTopics = teacherData?.canStudentsCreateTopics ?? false;
    const requireApproval = teacherData?.requireApproval ?? false;

    return (
        <div className="relative flex min-h-screen w-full flex-col">
             <div 
                className="absolute inset-0 -z-10"
                style={{
                    backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2FHallof%20Whispers.png?alt=media&token=bc37b9b7-8b04-4191-b917-3a89ae1d1fe6')`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    backgroundAttachment: 'fixed',
                }}
            />
             <div className="absolute inset-0 -z-10 bg-black/25" />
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
                            {isForumEnabled && canStudentsCreateTopics && (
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
                            ) : visibleTopics.length === 0 ? (
                                <div className="text-center py-10">
                                    <p className="text-muted-foreground">The Hall of Whispers is quiet. Be the first to start a conversation!</p>
                                </div>
                            ) : (
                                <Accordion type="multiple" className="w-full">
                                    {visibleTopics.map(topic => (
                                        <AccordionItem value={topic.id} key={topic.id}>
                                            <div className={cn("flex items-center w-full", topic.creatorUid === user?.uid && !topic.isApproved ? "bg-yellow-100/10" : "")}>
                                                <AccordionTrigger className="text-lg flex-grow hover:no-underline">
                                                    <div className="text-left">
                                                        <p className="font-bold flex items-center gap-2">
                                                            {topic.title}
                                                            {topic.creatorUid === user?.uid && !topic.isTeacher && (
                                                                topic.isApproved 
                                                                    ? <CheckCircle className="h-4 w-4 text-green-500" title="Approved" />
                                                                    : <span className="text-xs text-yellow-600 font-bold">(Pending Approval)</span>
                                                            )}
                                                        </p>
                                                        <p className="text-sm text-muted-foreground">
                                                            by {topic.creatorName} {topic.isTeacher ? '(Guild Leader)' : ''}
                                                            <span className="mx-2">|</span>
                                                            {topic.replyCount || 0} replies
                                                            <span className="mx-2">|</span>
                                                            Last Activity: {topic.lastReplyAt ? format(new Date(topic.lastReplyAt.seconds * 1000), 'Pp') : 'N/A'}
                                                        </p>
                                                    </div>
                                                </AccordionTrigger>
                                                 {user?.uid === topic.creatorUid && (
                                                    <Button variant="ghost" size="icon" className="mr-2" onClick={(e) => { e.stopPropagation(); router.push(`/dashboard/forum/edit/${topic.id}`); }}>
                                                        <Edit className="h-4 w-4" />
                                                    </Button>
                                                )}
                                            </div>
                                            <AccordionContent>
                                                <div className={cn(topic.isTeacher ? 'bg-blue-100/50 dark:bg-blue-900/30 border-blue-300' : 'bg-secondary/30', "p-4 border rounded-b-md")}>
                                                    <TopicReplies
                                                        teacherUid={mainTeacherUid!}
                                                        topic={topic}
                                                        user={user}
                                                        isTeacher={false}
                                                        characterName={student?.characterName || 'Hero'}
                                                        requireApproval={requireApproval}
                                                    />
                                                </div>
                                            </AccordionContent>
                                        </AccordionItem>
                                    ))}
                                </Accordion>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </main>
        </div>
    );
}
