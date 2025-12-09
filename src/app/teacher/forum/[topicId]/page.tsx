
'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, addDoc, query, orderBy, onSnapshot, doc, getDoc, serverTimestamp, updateDoc, increment } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { ForumTopic, ForumReply, Teacher } from '@/lib/data';

import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { Loader2, ArrowLeft } from 'lucide-react';
import { ClientOnlyTime } from '@/components/client-only-time';
import { cn } from '@/lib/utils';
import { TopicReplies } from '../topic-replies';

export default function TeacherTopicPage() {
    const router = useRouter();
    const params = useParams();
    const topicId = params.topicId as string;
    const { toast } = useToast();

    const [user, setUser] = useState<User | null>(null);
    const [teacherData, setTeacherData] = useState<Teacher | null>(null);
    const [mainTeacherUid, setMainTeacherUid] = useState<string | null>(null);
    const [topic, setTopic] = useState<ForumTopic | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const teacherDocRef = doc(db, 'teachers', currentUser.uid);
                const teacherDocSnap = await getDoc(teacherDocRef);
                if (teacherDocSnap.exists()) {
                    const data = teacherDocSnap.data() as Teacher;
                    setTeacherData(data);
                    if (data.accountType === 'co-teacher' && data.mainTeacherUid) {
                        setMainTeacherUid(data.mainTeacherUid);
                    } else {
                        setMainTeacherUid(currentUser.uid);
                    }
                } else {
                    router.push('/teacher/login');
                }
            } else {
                router.push('/teacher/login');
            }
        });
        return () => unsubscribe();
    }, [router]);

    useEffect(() => {
        if (!mainTeacherUid || !topicId) return;
        setIsLoading(true);

        const topicRef = doc(db, 'teachers', mainTeacherUid, 'forumTopics', topicId);
        const unsubTopic = onSnapshot(topicRef, (docSnap) => {
            if (docSnap.exists()) {
                setTopic({ id: docSnap.id, ...docSnap.data() } as ForumTopic);
            } else {
                toast({ variant: 'destructive', title: 'Topic not found.' });
                router.push('/teacher/forum');
            }
            setIsLoading(false);
        });

        return () => {
            unsubTopic();
        };

    }, [mainTeacherUid, topicId, router, toast]);


    if (isLoading || !topic) {
        return (
            <div className="flex items-center justify-center min-h-screen">
                <Loader2 className="h-12 w-12 animate-spin text-primary" />
            </div>
        );
    }
    
    return (
         <div 
            className="flex min-h-screen w-full flex-col bg-cover bg-center"
            style={{ backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2Fenvato-labs-ai-a78eccd5-9dd1-4ce7-bad4-44d11234177c.jpg?alt=media&token=bfe048b0-1e6c-4281-9d4e-523263132966')`}}
        >
            <TeacherHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-3xl mx-auto space-y-6">
                    <Button variant="outline" onClick={() => router.push('/teacher/forum')} className="bg-background/80">
                        <ArrowLeft className="mr-2 h-4 w-4" /> Back to All Topics
                    </Button>

                    <Card className={cn("bg-card/90 backdrop-blur-sm", topic.isTeacher ? 'border-primary' : 'border-border')}>
                        <CardHeader>
                            <CardTitle className="text-3xl">{topic.title}</CardTitle>
                            <CardDescription>
                                Started by {topic.creatorName} {topic.isTeacher ? '(Guild Leader)' : ''} about <ClientOnlyTime date={new Date(topic.createdAt.seconds * 1000)} />
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                           <TopicReplies
                                teacherUid={mainTeacherUid!}
                                topic={topic}
                                user={user}
                                isTeacher={true}
                                characterName={teacherData?.characterName || teacherData?.name || 'Guild Leader'}
                            />
                        </CardContent>
                    </Card>
                </div>
            </main>
        </div>
    );
}
