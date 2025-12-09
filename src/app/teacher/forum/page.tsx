
'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, onSnapshot, query, orderBy, getDoc, doc, updateDoc, deleteDoc, writeBatch } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { ForumTopic, Teacher } from '@/lib/data';

import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, BookHeart, MessageSquare, PlusCircle, Lock, Unlock, Pin, PinOff, Trash2, Loader2, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { ClientOnlyTime } from '@/components/client-only-time';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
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
import { clearAllForumTopics } from '@/ai/flows/manage-forum';
import { useGuild } from '@/context/GuildContext';

export default function TeacherForumPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [user, setUser] = useState<User | null>(null);
    const [teacher, setTeacher] = useState<Teacher | null>(null);
    const [mainTeacherUid, setMainTeacherUid] = useState<string | null>(null);
    const [allTopics, setAllTopics] = useState<ForumTopic[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isUpdating, setIsUpdating] = useState<string | null>(null);
    const [topicToDelete, setTopicToDelete] = useState<ForumTopic | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [isClearingAll, setIsClearingAll] = useState(false);
    const [isClearAllConfirmOpen, setIsClearAllConfirmOpen] = useState(false);
    const { activeGuild } = useGuild();

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const teacherDocRef = doc(db, 'teachers', currentUser.uid);
                const teacherDocSnap = await getDoc(teacherDocRef);
                if (teacherDocSnap.exists()) {
                    const data = teacherDocSnap.data() as Teacher;
                    setTeacher(data);
                    // Determine the correct UID to use for fetching data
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
        if (!mainTeacherUid) return;

        let unsubTopics: (() => void) | undefined;
        const teacherRef = doc(db, 'teachers', mainTeacherUid);
        
        const unsubTeacher = onSnapshot(teacherRef, (docSnap) => {
            if (docSnap.exists()) {
                setTeacher(prev => ({ ...prev, ...docSnap.data() } as Teacher));
            }
        });

        // This query now correctly fetches all topics for the main teacher account.
        const topicsRef = collection(db, 'teachers', mainTeacherUid, 'forumTopics');
        const q = query(
            topicsRef,
            orderBy('isPinned', 'desc'),
            orderBy('lastReplyAt', 'desc')
        );
        unsubTopics = onSnapshot(q, (snapshot) => {
            setAllTopics(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ForumTopic)));
            setIsLoading(false);
        }, (error) => {
             console.error("Error fetching topics: ", error);
             setIsLoading(false);
        });
        
        return () => {
            if (unsubTopics) unsubTopics();
            unsubTeacher();
        };
    }, [mainTeacherUid]);
    
    const topics = useMemo(() => {
        if (!activeGuild) return [];
        return allTopics.filter(topic => (topic.guildId || 'primary') === activeGuild.id);
    }, [allTopics, activeGuild]);

    const handleToggle = async (field: 'isForumEnabled' | 'canStudentsCreateTopics', value: boolean) => {
        if (!mainTeacherUid) return;
        const teacherRef = doc(db, 'teachers', mainTeacherUid);
        await updateDoc(teacherRef, { [field]: value });
        const feature = field === 'isForumEnabled' ? 'Forum' : 'Student Topic Creation';
        toast({ title: 'Setting Updated', description: `${feature} is now ${value ? 'ENABLED' : 'DISABLED'}.` });
    };

    const handleTopicToggle = async (topicId: string, field: 'isPinned' | 'isLocked', value: boolean) => {
        if (!mainTeacherUid) return;
        setIsUpdating(topicId);
        const topicRef = doc(db, 'teachers', mainTeacherUid, 'forumTopics', topicId);
        try {
            await updateDoc(topicRef, { [field]: value });
        } catch (error) {
            console.error("Error updating topic:", error);
            toast({ variant: 'destructive', title: 'Error', description: 'Could not update the topic setting.' });
        } finally {
            setIsUpdating(null);
        }
    };
    
    const handleDeleteTopic = async () => {
        if(!mainTeacherUid || !topicToDelete) return;
        setIsDeleting(true);
        try {
            const repliesRef = collection(db, 'teachers', mainTeacherUid, 'forumTopics', topicToDelete.id, 'replies');
            const repliesSnapshot = await getDocs(repliesRef);
            
            const batch = writeBatch(db);
            repliesSnapshot.forEach(replyDoc => {
                batch.delete(replyDoc.ref);
            });
            batch.delete(doc(db, 'teachers', mainTeacherUid, 'forumTopics', topicToDelete.id));

            await batch.commit();

            toast({ title: 'Topic Deleted', description: `"${topicToDelete.title}" and all its replies have been removed.` });
            setTopicToDelete(null);
        } catch (error) {
             toast({ variant: 'destructive', title: 'Error', description: 'Could not delete the topic.' });
        } finally {
            setIsDeleting(false);
        }
    }
    
    const handleClearAll = async () => {
        if (!mainTeacherUid) return;
        setIsClearingAll(true);
        try {
            const result = await clearAllForumTopics({ teacherUid: mainTeacherUid });
            if (result.success) {
                toast({ title: 'All Topics Cleared', description: 'The Hall of Whispers is now empty.' });
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsClearingAll(false);
            setIsClearAllConfirmOpen(false);
        }
    };


    if (isLoading || !teacher) {
        return (
             <div className="flex min-h-screen w-full flex-col">
                <TeacherHeader />
                <main className="flex-1 p-4 md:p-6 lg:p-8 flex items-center justify-center">
                    <Loader2 className="h-12 w-12 animate-spin" />
                </main>
            </div>
        );
    }
    
    const isForumEnabled = teacher.isForumEnabled ?? true;
    const canStudentsCreateTopics = teacher.canStudentsCreateTopics ?? true;

    return (
        <div 
            className="flex min-h-screen w-full flex-col bg-cover bg-center"
            style={{ backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2Fenvato-labs-ai-a78eccd5-9dd1-4ce7-bad4-44d11234177c.jpg?alt=media&token=bfe048b0-1e6c-4281-9d4e-523263132966')`}}
        >
            <TeacherHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-4xl mx-auto space-y-6">
                     <div className="flex items-center justify-between">
                        <Button variant="outline" onClick={() => router.push('/teacher/dashboard')} className="bg-background/80">
                            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Podium
                        </Button>
                         <div className="flex gap-2">
                             <AlertDialog open={isClearAllConfirmOpen} onOpenChange={setIsClearAllConfirmOpen}>
                                <AlertDialogTrigger asChild>
                                     <Button variant="destructive" onClick={() => setIsClearAllConfirmOpen(true)} disabled={topics.length === 0}>
                                        <Trash2 className="mr-2 h-4 w-4" /> Clear All Topics
                                    </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                    <AlertDialogHeader>
                                        <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                                        <AlertDialogDescription>This will permanently delete all topics and replies from the Hall of Whispers. This action cannot be undone.</AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                                        <AlertDialogAction onClick={handleClearAll} disabled={isClearingAll} className="bg-destructive hover:bg-destructive/90">
                                            {isClearingAll && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}
                                            Yes, Delete Everything
                                        </AlertDialogAction>
                                    </AlertDialogFooter>
                                </AlertDialogContent>
                            </AlertDialog>
                             <Link href="/teacher/forum/new-topic" passHref>
                                <Button className="bg-primary hover:bg-primary/90 text-primary-foreground">
                                    <PlusCircle className="mr-2 h-4 w-4" /> Create New Topic
                                </Button>
                            </Link>
                         </div>
                    </div>

                     <Card className="bg-card/80 backdrop-blur-sm">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2"><BookHeart /> Forum Management</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                             <div className="flex items-center space-x-2">
                                <Switch id="forum-enabled" checked={isForumEnabled} onCheckedChange={(c) => handleToggle('isForumEnabled', c)} />
                                <Label htmlFor="forum-enabled">Forum is {isForumEnabled ? 'Enabled' : 'Disabled'}</Label>
                            </div>
                            <div className="flex items-center space-x-2">
                                <Switch id="student-topics" checked={canStudentsCreateTopics} onCheckedChange={(c) => handleToggle('canStudentsCreateTopics', c)} />
                                <Label htmlFor="student-topics">Students can {canStudentsCreateTopics ? 'create new topics' : 'only reply'}</Label>
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="bg-card/80 backdrop-blur-sm">
                        <CardHeader>
                            <CardTitle>Topics in {activeGuild?.name}</CardTitle>
                            <CardDescription>Manage all topics in The Hall of Whispers.</CardDescription>
                        </CardHeader>
                        <CardContent>
                             {topics.length === 0 ? (
                                <div className="text-center py-10 text-muted-foreground">
                                    <p>The hall is quiet. Be the first to start a conversation!</p>
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    {topics.map(topic => (
                                        <Card key={topic.id} className="p-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                                            <div className="flex-grow">
                                                <Link href={`/teacher/forum/${topic.id}`} className="hover:underline">
                                                    <h3 className="font-semibold text-lg flex items-center gap-2">
                                                        {topic.isPinned && <Badge variant="default">Pinned</Badge>}
                                                        {topic.isLocked && <Badge variant="destructive">Locked</Badge>}
                                                        {topic.title}
                                                    </h3>
                                                </Link>
                                                <p className="text-sm text-muted-foreground">
                                                    Started by {topic.creatorName} &bull; {topic.replyCount || 0} replies
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                <Button size="sm" variant="outline" onClick={() => handleTopicToggle(topic.id, 'isPinned', !topic.isPinned)} disabled={isUpdating === topic.id}>
                                                    {topic.isPinned ? <PinOff className="mr-2 h-4 w-4"/> : <Pin className="mr-2 h-4 w-4"/>}
                                                    {topic.isPinned ? 'Unpin' : 'Pin'}
                                                </Button>
                                                <Button size="sm" variant="outline" onClick={() => handleTopicToggle(topic.id, 'isLocked', !topic.isLocked)} disabled={isUpdating === topic.id}>
                                                     {topic.isLocked ? <Unlock className="mr-2 h-4 w-4"/> : <Lock className="mr-2 h-4 w-4"/>}
                                                     {topic.isLocked ? 'Unlock' : 'Lock'}
                                                </Button>
                                                <Button size="sm" variant="destructive" onClick={() => setTopicToDelete(topic)}>
                                                    <Trash2 className="mr-2 h-4 w-4"/>
                                                    Delete
                                                </Button>
                                            </div>
                                        </Card>
                                    ))}
                                </div>
                            )}
                        </CardContent>
                    </Card>

                </div>
            </main>
             <AlertDialog open={!!topicToDelete} onOpenChange={() => setTopicToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete Topic?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will permanently delete "{topicToDelete?.title}" and all of its replies. This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDeleteTopic} disabled={isDeleting} className="bg-destructive hover:bg-destructive/90">
                             {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                             Delete Topic
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}
