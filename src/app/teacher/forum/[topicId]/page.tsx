
'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, doc, onSnapshot, query, orderBy, addDoc, serverTimestamp, updateDoc, increment, deleteDoc, getDoc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { ForumTopic, ForumReply, Student, Teacher } from '@/lib/data';

import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, Loader2, Send, Trash2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Textarea } from '@/components/ui/textarea';
import { ClientOnlyTime } from '@/components/client-only-time';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const Post = ({ post, author, isTopicPost, onDelete }: { 
    post: ForumTopic | ForumReply, 
    author: Student | Teacher | null, 
    isTopicPost: boolean,
    onDelete?: (id: string) => void,
}) => {
    const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);

    return (
        <>
            <AlertDialog open={isDeleteConfirmOpen} onOpenChange={setIsDeleteConfirmOpen}>
                 <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>This will permanently delete this post. This action cannot be undone.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={() => onDelete && onDelete(post.id)} className="bg-destructive hover:bg-destructive/90">Delete Post</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            <Card className={isTopicPost ? "border-primary border-2" : ""}>
                <CardHeader className="flex flex-row items-start justify-between gap-4">
                     <div className="flex items-center gap-4">
                        <Avatar className="h-12 w-12">
                            <AvatarImage src={(author as any)?.avatarUrl || ''} />
                            <AvatarFallback>{post.creatorName?.charAt(0) || '?'}</AvatarFallback>
                        </Avatar>
                        <div>
                            <CardTitle>{post.creatorName}</CardTitle>
                            <CardDescription><ClientOnlyTime date={new Date(post.createdAt?.seconds * 1000)} /></CardDescription>
                        </div>
                    </div>
                    {onDelete && (
                        <Button variant="ghost" size="icon" onClick={() => setIsDeleteConfirmOpen(true)}>
                            <Trash2 className="h-4 w-4 text-destructive"/>
                        </Button>
                    )}
                </CardHeader>
                <CardContent>
                    <div className="prose dark:prose-invert max-w-none" dangerouslySetInnerHTML={{ __html: post.content }} />
                </CardContent>
            </Card>
        </>
    )
}

export default function TeacherTopicPage() {
    const router = useRouter();
    const params = useParams();
    const { toast } = useToast();
    const topicId = params.topicId as string;

    const [user, setUser] = useState<User | null>(null);
    const [teacher, setTeacher] = useState<Teacher | null>(null);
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
                const teacherRef = doc(db, 'teachers', currentUser.uid);
                const teacherSnap = await getDoc(teacherRef);
                if (teacherSnap.exists()) {
                    setTeacher(teacherSnap.data() as Teacher);
                }
            } else {
                router.push('/teacher/login');
            }
        });
        return () => unsubscribe();
    }, [router]);
    
    useEffect(() => {
        if (!topicId) return;

        const topicRef = doc(db, 'forumTopics', topicId);
        const unsubTopic = onSnapshot(topicRef, (docSnap) => {
            if (docSnap.exists()) {
                setTopic({ id: docSnap.id, ...docSnap.data() } as ForumTopic);
            } else {
                router.push('/teacher/forum');
            }
        });

        const repliesRef = collection(db, 'forumTopics', topicId, 'replies');
        const q = query(repliesRef, orderBy('createdAt', 'asc'));
        const unsubReplies = onSnapshot(q, async (snapshot) => {
            const repliesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ForumReply));
            setReplies(repliesData);

            const authorIds = [
                ...new Set([
                    ...repliesData.map(r => r.creatorUid),
                    topic?.creatorUid
                ].filter(Boolean))
            ] as string[];
            
            if (authorIds.length > 0) {
                const newAuthors: Record<string, Student | Teacher> = {};
                for (const id of authorIds) {
                     // Need to check both students and teachers collections
                     const studentDocRef = doc(db, 'students', id);
                     const studentDocSnap = await getDoc(studentDocRef);
                     if (studentDocSnap.exists()){
                         const teacherUid = studentDocSnap.data().teacherUid;
                         if (teacherUid) {
                            const fullStudentRef = doc(db, 'teachers', teacherUid, 'students', id);
                            const fullStudentSnap = await getDoc(fullStudentRef);
                            if(fullStudentSnap.exists()) newAuthors[id] = fullStudentSnap.data() as Student;
                         }
                     } else {
                        const teacherDocRef = doc(db, 'teachers', id);
                        const teacherDocSnap = await getDoc(teacherDocRef);
                        if (teacherDocSnap.exists()) newAuthors[id] = teacherDocSnap.data() as Teacher;
                     }
                }
                setAuthors(prev => ({ ...prev, ...newAuthors }));
            }
            setIsLoading(false);
        });

        return () => {
            unsubTopic();
            unsubReplies();
        };

    }, [topicId, router, topic?.creatorUid]);

    const handleReply = async () => {
        if (!replyContent.trim() || !user || !topic) return;
        setIsReplying(true);
        try {
            const repliesRef = collection(db, 'forumTopics', topicId, 'replies');
            await addDoc(repliesRef, {
                content: replyContent,
                creatorUid: user.uid,
                creatorName: teacher?.name || 'Guild Leader',
                isTeacher: true,
                createdAt: serverTimestamp(),
            });
            
            const topicRef = doc(db, 'forumTopics', topicId);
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
    
    const handleDeleteReply = async (replyId: string) => {
        try {
            await deleteDoc(doc(db, 'forumTopics', topicId, 'replies', replyId));
            await updateDoc(doc(db, 'forumTopics', topicId), {
                replyCount: increment(-1),
            });
             toast({ title: 'Reply Deleted' });
        } catch(error) {
             toast({ variant: 'destructive', title: 'Error', description: 'Could not delete the reply.' });
        }
    }

    if (isLoading || !topic) {
        return (
             <div className="flex min-h-screen w-full flex-col">
                <TeacherHeader />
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
            <TeacherHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-3xl mx-auto space-y-6">
                    <Button variant="outline" onClick={() => router.push('/teacher/forum')}>
                        <ArrowLeft className="mr-2 h-4 w-4" /> Back to The Hall of Whispers
                    </Button>
                    <Post post={topic} author={authors[topic.creatorUid]} isTopicPost={true} />
                    <Separator />
                    {replies.map(reply => (
                        <Post key={reply.id} post={reply} author={authors[reply.creatorUid]} isTopicPost={false} onDelete={handleDeleteReply} />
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
                                disabled={isReplying || topic.isLocked}
                            />
                             {topic.isLocked && <p className="text-sm text-destructive mt-2">This topic has been locked and no longer accepts replies.</p>}
                        </CardContent>
                        <CardFooter className="justify-end">
                            <Button onClick={handleReply} disabled={isReplying || !replyContent.trim() || topic.isLocked}>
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
