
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
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useToast } from '@/hooks/use-toast';
import { Loader2, ArrowLeft, Send } from 'lucide-react';
import { ClientOnlyTime } from '@/components/client-only-time';
import { cn } from '@/lib/utils';

export default function TeacherTopicPage() {
    const router = useRouter();
    const params = useParams();
    const topicId = params.topicId as string;
    const { toast } = useToast();

    const [user, setUser] = useState<User | null>(null);
    const [teacherData, setTeacherData] = useState<Teacher | null>(null);
    const [mainTeacherUid, setMainTeacherUid] = useState<string | null>(null);
    const [topic, setTopic] = useState<ForumTopic | null>(null);
    const [replies, setReplies] = useState<ForumReply[]>([]);
    const [newReply, setNewReply] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [isReplying, setIsReplying] = useState(false);
    const messagesEndRef = useRef<HTMLDivElement>(null);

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

        const repliesQuery = query(collection(topicRef, 'replies'), orderBy('createdAt', 'asc'));
        const unsubReplies = onSnapshot(repliesQuery, (snapshot) => {
            setReplies(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ForumReply)));
        });

        return () => {
            unsubTopic();
            unsubReplies();
        };

    }, [mainTeacherUid, topicId, router, toast]);

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    };

    useEffect(scrollToBottom, [replies]);

    const handleReply = async () => {
        if (!newReply.trim() || !mainTeacherUid || !user || !teacherData) return;
        setIsReplying(true);
        try {
            const topicRef = doc(db, 'teachers', mainTeacherUid, 'forumTopics', topicId);
            const repliesRef = collection(topicRef, 'replies');

            await addDoc(repliesRef, {
                content: newReply,
                creatorUid: user.uid,
                creatorName: teacherData.characterName || teacherData.name,
                isTeacher: true,
                createdAt: serverTimestamp(),
            });
            
            await updateDoc(topicRef, {
                replyCount: increment(1),
                lastReplyAt: serverTimestamp()
            });

            setNewReply('');
        } catch (error) {
            toast({ variant: 'destructive', title: 'Error', description: 'Could not post your reply.' });
        } finally {
            setIsReplying(false);
        }
    };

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

                    <Card className="bg-blue-100/50 dark:bg-blue-900/30 backdrop-blur-sm border-blue-300">
                        <CardHeader>
                            <CardTitle className="text-3xl">{topic.title}</CardTitle>
                            <CardDescription>
                                Started by {topic.creatorName} {topic.isTeacher ? '(Guild Leader)' : ''} about <ClientOnlyTime date={new Date(topic.createdAt.seconds * 1000)} />
                            </CardDescription>
                        </CardHeader>
                        {topic.content && (
                            <CardContent>
                                <p className="whitespace-pre-wrap text-lg">{topic.content}</p>
                            </CardContent>
                        )}
                    </Card>
                    
                     <div className="space-y-4 max-h-[50vh] overflow-y-auto pr-4">
                        {replies.map(reply => (
                            <Card key={reply.id} className={cn("bg-card/80", reply.isTeacher ? 'border-primary' : '')}>
                                <CardHeader className="p-4 flex flex-row items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <p className="font-semibold">{reply.creatorName} {reply.isTeacher && '(Guild Leader)'}</p>
                                    </div>
                                    <p className="text-xs text-muted-foreground"><ClientOnlyTime date={new Date(reply.createdAt.seconds * 1000)} /></p>
                                </CardHeader>
                                <CardContent className="p-4 pt-0">
                                    <p className="whitespace-pre-wrap">{reply.content}</p>
                                </CardContent>
                            </Card>
                        ))}
                        <div ref={messagesEndRef} />
                    </div>

                    <Card className="bg-card/90">
                        <CardHeader>
                            <CardTitle>Post a Reply</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <Textarea 
                                value={newReply}
                                onChange={e => setNewReply(e.target.value)}
                                placeholder="Share your thoughts..."
                                rows={4}
                            />
                        </CardContent>
                        <CardFooter className="flex justify-end">
                            <Button onClick={handleReply} disabled={isReplying || !newReply.trim()}>
                                {isReplying ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Send className="mr-2 h-4 w-4" />}
                                Post Reply
                            </Button>
                        </CardFooter>
                    </Card>
                </div>
            </main>
        </div>
    );
}
