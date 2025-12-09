
'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, addDoc, query, orderBy, onSnapshot, doc, getDoc, serverTimestamp, updateDoc, increment } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { ForumTopic, ForumReply, Student, Teacher } from '@/lib/data';

import { DashboardHeader } from '@/components/dashboard/header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { Loader2, ArrowLeft } from 'lucide-react';
import { ClientOnlyTime } from '@/components/client-only-time';
import { cn } from '@/lib/utils';
import { TopicReplies } from '@/app/teacher/forum/topic-replies';

export default function StudentTopicPage() {
    const router = useRouter();
    const params = useParams();
    const topicId = params.topicId as string;
    const { toast } = useToast();

    const [user, setUser] = useState<User | null>(null);
    const [student, setStudent] = useState<Student | null>(null);
    const [mainTeacherUid, setMainTeacherUid] = useState<string | null>(null);
    const [topic, setTopic] = useState<ForumTopic | null>(null);
    const [teacherData, setTeacherData] = useState<Partial<Teacher> | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const studentMetaRef = doc(db, 'students', currentUser.uid);
                const studentMetaSnap = await getDoc(studentMetaRef);
                if (studentMetaSnap.exists()) {
                    const foundTeacherUid = studentMetaSnap.data().teacherUid;
                    setMainTeacherUid(foundTeacherUid);
                    
                    const studentRef = doc(db, 'teachers', foundTeacherUid, 'students', currentUser.uid);
                    const unsubStudent = onSnapshot(studentRef, (doc) => setStudent(doc.data() as Student));

                    const teacherRef = doc(db, 'teachers', foundTeacherUid);
                    const unsubTeacher = onSnapshot(teacherRef, (docSnap) => {
                         if(docSnap.exists()) setTeacherData(docSnap.data());
                    });
                    
                    return () => {
                        unsubStudent();
                        unsubTeacher();
                    };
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
        if (!mainTeacherUid || !topicId) return;
        setIsLoading(true);

        const topicRef = doc(db, 'teachers', mainTeacherUid, 'forumTopics', topicId);
        const unsubTopic = onSnapshot(topicRef, (docSnap) => {
            if (docSnap.exists()) {
                setTopic({ id: docSnap.id, ...docSnap.data() } as ForumTopic);
            } else {
                toast({ variant: 'destructive', title: 'Topic not found.' });
                router.push('/dashboard/forum');
            }
            setIsLoading(false);
        });

        return () => {
            unsubTopic();
        };

    }, [mainTeacherUid, topicId, router, toast]);

    if (isLoading || !topic || !student) {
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
            <DashboardHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-3xl mx-auto space-y-6">
                    <Button variant="outline" onClick={() => router.push('/dashboard/forum')} className="bg-background/80">
                        <ArrowLeft className="mr-2 h-4 w-4" /> Back to All Topics
                    </Button>

                    <Card className={cn("backdrop-blur-sm", topic.isTeacher ? 'bg-blue-100/50 dark:bg-blue-900/30 border-blue-300' : 'bg-card/80')}>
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
                                isTeacher={false}
                                characterName={student.characterName}
                                requireApproval={teacherData?.requireApproval}
                            />
                        </CardContent>
                    </Card>
                </div>
            </main>
        </div>
    );
}
