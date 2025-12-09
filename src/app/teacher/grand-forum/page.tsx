
'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, query, orderBy, onSnapshot, getDoc, doc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { ForumTopic, Teacher } from '@/lib/data';
import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, PlusCircle, MessageSquare, Trash2, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { deleteGrandForumTopic } from '@/ai/flows/manage-grand-forum';


export default function GrandForumPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [user, setUser] = useState<User | null>(null);
    const [topics, setTopics] = useState<ForumTopic[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [topicToDelete, setTopicToDelete] = useState<ForumTopic | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
            } else {
                router.push('/teacher/login');
            }
        });
        return () => unsubscribe();
    }, [router]);

    useEffect(() => {
        if (!user) return;

        setIsLoading(true);
        const topicsQuery = query(collection(db, 'grand_forum_topics'), orderBy('lastReplyAt', 'desc'));
        const unsubscribe = onSnapshot(topicsQuery, (snapshot) => {
            setTopics(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ForumTopic)));
            setIsLoading(false);
        }, (error) => {
            console.error("Error fetching grand forum topics:", error);
            toast({ variant: 'destructive', title: 'Error', description: "Could not load topics from The Grand Forum." });
            setIsLoading(false);
        });
        
        return () => unsubscribe();

    }, [user, toast]);

    const handleDelete = async () => {
        if (!topicToDelete) return;
        setIsDeleting(true);
        try {
            const result = await deleteGrandForumTopic(topicToDelete.id);
            if (result.success) {
                toast({ title: 'Topic Deleted' });
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsDeleting(false);
            setTopicToDelete(null);
        }
    }

    return (
        <>
            <AlertDialog open={!!topicToDelete} onOpenChange={() => setTopicToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will permanently delete the topic "{topicToDelete?.title}" and all of its replies. This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDelete} disabled={isDeleting} className="bg-destructive hover:bg-destructive/90">
                           {isDeleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : null} Delete
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            <div className="relative flex min-h-screen w-full flex-col">
                 <div 
                    className="absolute inset-0 -z-10"
                    style={{
                        backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2FGrand%20Forum.png?alt=media&token=e93a3889-9a67-4633-8759-96894c256a42')`,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                        backgroundAttachment: 'fixed',
                    }}
                />
                 <div className="absolute inset-0 -z-10 bg-black/25" />
                <TeacherHeader />
                <main className="flex-1 p-4 md:p-6 lg:p-8">
                    <div className="max-w-4xl mx-auto space-y-6">
                        <Button variant="outline" onClick={() => router.push('/teacher/help')} className="bg-background/80">
                            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Help
                        </Button>

                        <Card className="bg-card/80 backdrop-blur-sm">
                            <CardHeader className="flex flex-col md:flex-row md:items-center justify-between">
                                <div>
                                    <CardTitle className="flex items-center gap-2 text-3xl">
                                        <MessageSquare className="h-8 w-8 text-primary" />
                                        The Grand Forum
                                    </CardTitle>
                                    <CardDescription>A collaborative space for all Guild Leaders.</CardDescription>
                                </div>
                                <Link href="/teacher/grand-forum/new-topic" passHref>
                                    <Button className="mt-4 md:mt-0">
                                        <PlusCircle className="mr-2 h-4 w-4" />
                                        Create New Topic
                                    </Button>
                                </Link>
                            </CardHeader>
                            <CardContent>
                                 {isLoading ? (
                                    <div className="space-y-4">
                                        <Skeleton className="h-16 w-full" />
                                        <Skeleton className="h-16 w-full" />
                                        <Skeleton className="h-16 w-full" />
                                    </div>
                                ) : topics.length === 0 ? (
                                    <div className="text-center py-10">
                                        <p className="text-muted-foreground">The Grand Forum is empty. Be the first to start a discussion!</p>
                                    </div>
                                ) : (
                                    <div className="space-y-4">
                                        {topics.map(topic => (
                                            <div key={topic.id} className="block border p-4 rounded-lg hover:bg-primary/10 transition-colors">
                                                <div className="flex justify-between items-center">
                                                    <Link href={`/teacher/grand-forum/${topic.id}`} className="flex-grow">
                                                        <h3 className="font-semibold text-lg">{topic.title}</h3>
                                                        <p className="text-sm text-muted-foreground">
                                                            by {topic.creatorName}
                                                            <span className="mx-2">|</span>
                                                            {topic.replyCount || 0} replies
                                                            <span className="mx-2">|</span>
                                                            Last Activity: {topic.lastReplyAt ? format(new Date(topic.lastReplyAt.seconds * 1000), 'Pp') : 'N/A'}
                                                        </p>
                                                    </Link>
                                                    {user?.uid === topic.creatorUid && (
                                                        <Button variant="ghost" size="icon" onClick={() => setTopicToDelete(topic)}>
                                                            <Trash2 className="h-4 w-4 text-destructive"/>
                                                        </Button>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    </div>
                </main>
            </div>
        </>
    );
}
