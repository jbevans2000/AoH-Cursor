
'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, addDoc, query, orderBy, onSnapshot, doc, getDoc, serverTimestamp, updateDoc, increment } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { ForumTopic, ForumReply, Teacher } from '@/lib/data';
import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { Loader2, ArrowLeft } from 'lucide-react';
import { ClientOnlyTime } from '@/components/client-only-time';
import { cn } from '@/lib/utils';
import { GrandForumTopicReplies } from '../topic-replies';

export default function GrandForumTopicPage() {
    const router = useRouter();
    const params = useParams();
    const topicId = params.topicId as string;
    const { toast } = useToast();

    const [user, setUser] = useState<User | null>(null);
    const [teacherData, setTeacherData] = useState<Teacher | null>(null);
    const [topic, setTopic] = useState<ForumTopic | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const teacherDocRef = doc(db, 'teachers', currentUser.uid);
                const teacherDocSnap = await getDoc(teacherDocRef);
                if (teacherDocSnap.exists()) {
                    setTeacherData(teacherDocSnap.data() as Teacher);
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
        if (!topicId) return;
        setIsLoading(true);

        const topicRef = doc(db, 'grand_forum_topics', topicId);
        const unsubTopic = onSnapshot(topicRef, (docSnap) => {
            if (docSnap.exists()) {
                setTopic({ id: docSnap.id, ...docSnap.data() } as ForumTopic);
            } else {
                toast({ variant: 'destructive', title: 'Topic not found.' });
                router.push('/teacher/grand-forum');
            }
            setIsLoading(false);
        });

        return () => unsubTopic();

    }, [topicId, router, toast]);

    if (isLoading || !topic || !teacherData) {
        return (
            <div className="flex items-center justify-center min-h-screen">
                <Loader2 className="h-12 w-12 animate-spin text-primary" />
            </div>
        );
    }
    
    return (
         <div 
            className="flex min-h-screen w-full flex-col bg-cover bg-center"
            style={{ backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2FGrand%20Forum.png?alt=media&token=e93a3889-9a67-4633-8759-96894c256a42')`}}
        >
            <TeacherHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-3xl mx-auto space-y-6">
                    <Button variant="outline" onClick={() => router.push('/teacher/grand-forum')} className="bg-background/80">
                        <ArrowLeft className="mr-2 h-4 w-4" /> Back to All Topics
                    </Button>

                    <Card className="bg-card/90 backdrop-blur-sm">
                        <CardHeader>
                            <CardTitle className="text-3xl">{topic.title}</CardTitle>
                            <CardDescription>
                                Started by {topic.creatorName} about <ClientOnlyTime date={new Date(topic.createdAt.seconds * 1000)} />
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                           <GrandForumTopicReplies
                                topic={topic}
                                user={user}
                                teacherName={teacherData.name}
                            />
                        </CardContent>
                    </Card>
                </div>
            </main>
        </div>
    );
}
