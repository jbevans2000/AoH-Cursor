
'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, doc, onSnapshot, query, orderBy, addDoc, serverTimestamp, updateDoc, increment, getDoc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { ForumTopic, ForumReply, Student, Teacher } from '@/lib/data';

import { DashboardHeader } from '@/components/dashboard/header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, Loader2, Send } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Textarea } from '@/components/ui/textarea';
import { ClientOnlyTime } from '@/components/client-only-time';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';

const Post = ({ post, author, isTopicPost }: { post: ForumTopic | ForumReply, author: Student | Teacher | null, isTopicPost: boolean }) => {
    return (
        <Card className={isTopicPost ? "border-primary border-2" : ""}>
            <CardHeader className="flex flex-row items-center gap-4">
                <Avatar className="h-12 w-12">
                    <AvatarImage src={(author as any)?.avatarUrl || ''} />
                    <AvatarFallback>{post.creatorName?.charAt(0) || '?'}</AvatarFallback>
                </Avatar>
                <div>
                    <CardTitle>{post.creatorName}</CardTitle>
                    <CardDescription><ClientOnlyTime date={new Date(post.createdAt?.seconds * 1000)} /></CardDescription>
                </div>
            </CardHeader>
            <CardContent>
                <div className="prose dark:prose-invert max-w-none" dangerouslySetInnerHTML={{ __html: post.content }} />
            </CardContent>
        </Card>
    )
}

export default function TopicPage() {
    const router = useRouter();
    const params = useParams();
    const { toast } = useToast();
    const topicId = params.topicId as string;

    const [user, setUser] = useState<User | null>(null);
    const [teacherUid, setTeacherUid] = useState<string | null>(null);
    const [topic, setTopic] = useState<ForumTopic | null>(null);
    const [replies, setReplies] = useState<ForumReply[]>([]);
    const [authors, setAuthors] = useState<Record<string, Student | Teacher>>({});
    const [isLoading, setIsLoading] = useState(true);

    const [replyContent, setReplyContent] = useState('');
    const [isReplying, setIsReplying] = useState(false);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const metaRef = doc(db, 'students', currentUser.uid);
                const metaSnap = await getDoc(metaRef);
                if (metaSnap.exists()) {
                    setTeacherUid(metaSnap.data().teacherUid);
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
        if (!teacherUid || !topicId) return;
    
        const topicRef = doc(db, 'teachers', teacherUid, 'forumTopics', topicId);
        const unsubTopic = onSnapshot(topicRef, (docSnap) => {
            if (docSnap.exists()) {
                setTopic({ id: docSnap.id, ...docSnap.data() } as ForumTopic);
            } else {
                router.push('/dashboard/forum');
            }
        });
    
        const repliesRef = collection(db, 'teachers', teacherUid, 'forumTopics', topicId, 'replies');
        const q = query(repliesRef, orderBy('createdAt', 'asc'));
        const unsubReplies = onSnapshot(q, (snapshot) => {
            const repliesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ForumReply));
            setReplies(repliesData);
            // This is the key change: move loading state change here
            // It ensures we don't get stuck if author fetching has an issue or is slow.
            setIsLoading(false);
        });
    
        return () => {
            unsubTopic();
            unsubReplies();
        };
    
    }, [teacherUid, topicId, router]);
    
    // New separate effect for fetching authors efficiently
    useEffect(() => {
        if (!teacherUid || (replies.length === 0 && !topic)) return;

        const fetchAuthors = async () => {
            const authorIdsInView = new Set([
                ...replies.map(r => r.creatorUid),
                topic?.creatorUid
            ].filter(Boolean));
            
            const authorsToFetch = Array.from(authorIdsInView).filter(id => !authors[id]);
    
            if (authorsToFetch.length > 0) {
                const newAuthors: Record<string, Student | Teacher> = {};
                for (const id of authorsToFetch) {
                    try {
                        let authorDoc = await getDoc(doc(db, 'teachers', teacherUid, 'students', id));
                        if (authorDoc.exists()) {
                            newAuthors[id] = authorDoc.data() as Student;
                        } else {
                            authorDoc = await getDoc(doc(db, 'teachers', id));
                            if (authorDoc.exists()) {
                                newAuthors[id] = authorDoc.data() as Teacher;
                            }
                        }
                    } catch (e) {
                        console.error("Failed to fetch author document for ID:", id, e);
                    }
                }
                setAuthors(prev => ({ ...prev, ...newAuthors }));
            }
        };

        fetchAuthors();

    }, [replies, topic, teacherUid, authors]);


    const handleReply = async () => {
        if (!replyContent.trim() || !user || !teacherUid || !topic) return;
        setIsReplying(true);
        try {
            const repliesRef = collection(db, 'teachers', teacherUid, 'forumTopics', topicId, 'replies');
            await addDoc(repliesRef, {
                content: replyContent,
                creatorUid: user.uid,
                creatorName: user.displayName,
                isTeacher: false, // Student replying
                createdAt: serverTimestamp(),
            });
            
            const topicRef = doc(db, 'teachers', teacherUid, 'forumTopics', topicId);
            await updateDoc(topicRef, {
                replyCount: increment(1),
                lastReplyAt: serverTimestamp(),
            });
            
            setReplyContent('');
        } catch (error) {
            toast({ variant: 'destructive', title: 'Error', description: 'Could not post your reply.' });
        } finally {
            setIsReplying(false);
        }
    };

    if (isLoading || !topic) {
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
                <div className="max-w-3xl mx-auto space-y-6">
                    <Button variant="outline" onClick={() => router.push('/dashboard/forum')}>
                        <ArrowLeft className="mr-2 h-4 w-4" /> Back to The Hall of Whispers
                    </Button>
                    <Post post={topic} author={authors[topic.creatorUid]} isTopicPost={true} />
                    <Separator />
                    {replies.map(reply => (
                        <Post key={reply.id} post={reply} author={authors[reply.creatorUid]} isTopicPost={false} />
                    ))}

                    <Card>
                        <CardHeader>
                            <CardTitle>Post a Reply</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <Textarea
                                value={replyContent}
                                onChange={(e) => setReplyContent(e.target.value)}
                                placeholder="Share your thoughts..."
                                rows={5}
                                disabled={isReplying}
                            />
                        </CardContent>
                        <CardFooter className="justify-end">
                            <Button onClick={handleReply} disabled={isReplying || !replyContent.trim()}>
                                {isReplying ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Send className="mr-2 h-4 w-4"/>}
                                Post Reply
                            </Button>
                        </CardFooter>
                    </Card>
                </div>
            </main>
        </div>
    )
}
