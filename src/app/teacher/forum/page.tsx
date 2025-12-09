
'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, query, orderBy, onSnapshot, doc, getDoc, updateDoc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { ForumTopic, Teacher } from '@/lib/data';

import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, PlusCircle, MessageSquare, Trash2, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useToast } from '@/hooks/use-toast';
import { ClientOnlyTime } from '@/components/client-only-time';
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
import { deleteForumTopic, clearAllForumTopics } from '@/ai/flows/manage-forum';

export default function TeacherForumPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [user, setUser] = useState<User | null>(null);
    const [mainTeacherUid, setMainTeacherUid] = useState<string | null>(null);
    const [topics, setTopics] = useState<ForumTopic[]>([]);
    const [teacherData, setTeacherData] = useState<Partial<Teacher> | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isUpdatingSettings, setIsUpdatingSettings] = useState(false);
    const [isDeleting, setIsDeleting] = useState<string | null>(null);
    const [isClearingAll, setIsClearingAll] = useState(false);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const teacherDocRef = doc(db, 'teachers', currentUser.uid);
                const teacherDocSnap = await getDoc(teacherDocRef);
                if (teacherDocSnap.exists()) {
                    const data = teacherDocSnap.data() as Teacher;
                    if (data.accountType === 'co-teacher' && data.mainTeacherUid) {
                        setMainTeacherUid(data.mainTeacherUid);
                    } else {
                        setMainTeacherUid(currentUser.uid);
                    }
                }
            } else {
                router.push('/teacher/login');
            }
        });
        return () => unsubscribe();
    }, [router]);

    useEffect(() => {
        if (!mainTeacherUid) return;

        let unsubTopics: (() => void) | undefined;
        let unsubTeacher: (() => void) | undefined;

        const setupListeners = async () => {
            setIsLoading(true);
            try {
                const topicsQuery = query(collection(db, 'teachers', mainTeacherUid, 'forumTopics'), orderBy('lastReplyAt', 'desc'));
                unsubTopics = onSnapshot(topicsQuery, (snapshot) => {
                    setTopics(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ForumTopic)));
                }, (error) => {
                    console.error("Error fetching topics:", error);
                    toast({ variant: 'destructive', title: 'Error', description: "Could not load topics from the Hall of Whispers." });
                });
                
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
    
    const handleSettingChange = async (field: 'isForumEnabled' | 'canStudentsCreateTopics', value: boolean) => {
        if (!mainTeacherUid) return;
        setIsUpdatingSettings(true);
        const teacherRef = doc(db, 'teachers', mainTeacherUid);
        try {
            await updateDoc(teacherRef, { [field]: value });
            toast({ title: "Setting Updated" });
        } catch (error) {
            console.error("Error updating setting:", error);
            toast({ variant: 'destructive', title: 'Update Failed' });
        } finally {
            setIsUpdatingSettings(false);
        }
    }
    
    const handleDeleteTopic = async (topicId: string) => {
        if (!mainTeacherUid) return;
        setIsDeleting(topicId);
        try {
            await deleteForumTopic({ teacherUid: mainTeacherUid, topicId });
            toast({ title: 'Topic Deleted' });
        } catch (error) {
            toast({ variant: 'destructive', title: 'Delete Failed' });
        } finally {
            setIsDeleting(null);
        }
    }
    
    const handleClearAll = async () => {
        if (!mainTeacherUid) return;
        setIsClearingAll(true);
        try {
            await clearAllForumTopics({ teacherUid: mainTeacherUid });
            toast({ title: 'Forum Cleared', description: 'All topics and replies have been deleted.'});
        } catch (error) {
            toast({ variant: 'destructive', title: 'Clear Failed' });
        } finally {
            setIsClearingAll(false);
        }
    }

    const isForumEnabled = teacherData?.isForumEnabled ?? false;
    const canStudentsCreateTopics = teacherData?.canStudentsCreateTopics ?? false;

    return (
        <div 
            className="flex min-h-screen w-full flex-col bg-cover bg-center"
            style={{ backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2Fenvato-labs-ai-a78eccd5-9dd1-4ce7-bad4-44d11234177c.jpg?alt=media&token=bfe048b0-1e6c-4281-9d4e-523263132966')`}}
        >
            <TeacherHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-4xl mx-auto space-y-6">
                    <Button variant="outline" onClick={() => router.push('/teacher/dashboard')} className="bg-background/80">
                        <ArrowLeft className="mr-2 h-4 w-4" /> Back to Podium
                    </Button>

                    <Card className="bg-card/80 backdrop-blur-sm">
                        <CardHeader>
                            <CardTitle className="text-3xl">Hall of Whispers Settings</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="flex items-center space-x-2">
                                <Switch id="forum-enabled" checked={isForumEnabled} onCheckedChange={(c) => handleSettingChange('isForumEnabled', c)} disabled={isUpdatingSettings} />
                                <Label htmlFor="forum-enabled">Enable Forum for Students</Label>
                            </div>
                            <div className="flex items-center space-x-2">
                                <Switch id="students-create-topics" checked={canStudentsCreateTopics} onCheckedChange={(c) => handleSettingChange('canStudentsCreateTopics', c)} disabled={isUpdatingSettings || !isForumEnabled} />
                                <Label htmlFor="students-create-topics">Allow Students to Create New Topics</Label>
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="bg-card/80 backdrop-blur-sm">
                        <CardHeader className="flex flex-col md:flex-row md:items-center justify-between">
                            <div>
                                <CardTitle className="flex items-center gap-2 text-3xl">
                                    <MessageSquare className="h-8 w-8 text-primary" />
                                    The Hall of Whispers
                                </CardTitle>
                                <CardDescription>View and manage all topics in your guild's forum.</CardDescription>
                            </div>
                            <div className="flex gap-2 mt-4 md:mt-0">
                                <AlertDialog>
                                    <AlertDialogTrigger asChild>
                                        <Button variant="destructive" disabled={topics.length === 0 || isClearingAll}>
                                            {isClearingAll ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
                                            Clear All Topics
                                        </Button>
                                    </AlertDialogTrigger>
                                    <AlertDialogContent>
                                        <AlertDialogHeader><AlertDialogTitle>Are you sure?</AlertDialogTitle><AlertDialogDescription>This will permanently delete all topics and replies. This action cannot be undone.</AlertDialogDescription></AlertDialogHeader>
                                        <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={handleClearAll} className="bg-destructive hover:bg-destructive/90">Delete All</AlertDialogAction></AlertDialogFooter>
                                    </AlertDialogContent>
                                </AlertDialog>
                                <Link href="/teacher/forum/new-topic" passHref>
                                    <Button>
                                        <PlusCircle className="mr-2 h-4 w-4" />
                                        Create New Topic
                                    </Button>
                                </Link>
                            </div>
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
                                    <p className="text-muted-foreground">The forum is empty. Create the first topic to start a discussion!</p>
                                </div>
                            ) : (
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Topic</TableHead>
                                            <TableHead className="w-[100px] text-center">Replies</TableHead>
                                            <TableHead className="w-[200px] text-right">Last Activity</TableHead>
                                            <TableHead className="w-[100px] text-right">Actions</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {topics.map(topic => (
                                            <TableRow key={topic.id}>
                                                <TableCell>
                                                    <Link href={`/teacher/forum/${topic.id}`} className="font-bold hover:underline">{topic.title}</Link>
                                                    <p className="text-sm text-muted-foreground">by {topic.creatorName} {topic.isTeacher ? '(Guild Leader)' : ''}</p>
                                                </TableCell>
                                                <TableCell className="text-center">{topic.replyCount || 0}</TableCell>
                                                <TableCell className="text-right text-sm text-muted-foreground">
                                                    {topic.lastReplyAt ? <ClientOnlyTime date={new Date(topic.lastReplyAt.seconds * 1000)} /> : <ClientOnlyTime date={new Date(topic.createdAt.seconds * 1000)} />}
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    <Button variant="ghost" size="icon" onClick={() => handleDeleteTopic(topic.id)} disabled={isDeleting === topic.id}>
                                                        {isDeleting === topic.id ? <Loader2 className="h-4 w-4 animate-spin"/> : <Trash2 className="h-4 w-4 text-destructive" />}
                                                    </Button>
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
