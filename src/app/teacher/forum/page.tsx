
'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, query, orderBy, onSnapshot, doc, getDoc, updateDoc, writeBatch, getDocs, deleteDoc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { ForumTopic, Teacher, ForumReply } from '@/lib/data';

import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, PlusCircle, MessageSquare, Trash2, Loader2, ShieldAlert, Check, X, Edit } from 'lucide-react';
import Link from 'next/link';
import { useToast } from '@/hooks/use-toast';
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
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { deleteForumTopic, clearAllForumTopics } from '@/ai/flows/manage-forum';
import { format } from 'date-fns';
import { TopicReplies } from './topic-replies';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { cn } from '@/lib/utils';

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
    const [isProcessing, setIsProcessing] = useState<string | null>(null);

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
    
    const handleSettingChange = async (field: 'isForumEnabled' | 'canStudentsCreateTopics' | 'requireApproval', value: boolean) => {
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
    
    const handleApproval = async (collectionPath: string, docId: string, approve: boolean) => {
        if (!mainTeacherUid) return;
        setIsProcessing(docId);
        try {
            const docRef = doc(db, collectionPath, docId);
            if (approve) {
                await updateDoc(docRef, { isApproved: true });
            } else {
                await deleteDoc(docRef);
            }
            toast({ title: `Post ${approve ? 'Approved' : 'Denied'}` });
        } catch (error) {
            console.error('Error handling approval:', error);
            toast({ variant: 'destructive', title: 'Action Failed' });
        } finally {
            setIsProcessing(null);
        }
    }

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
            <TeacherHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-4xl mx-auto space-y-6">
                    <Button variant="outline" onClick={() => router.push('/teacher/dashboard')} className="bg-background/80">
                        <ArrowLeft className="mr-2 h-4 w-4" /> Back to Podium
                    </Button>

                    <Card className="bg-card/80 backdrop-blur-sm">
                        <CardHeader>
                            <CardTitle>Hall of Whispers Settings</CardTitle>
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
                             <div className="flex items-center space-x-2">
                                <Switch id="require-approval" checked={requireApproval} onCheckedChange={(c) => handleSettingChange('requireApproval', c)} disabled={isUpdatingSettings || !isForumEnabled} />
                                <Label htmlFor="require-approval">Posts Must be Approved by Guild Leader</Label>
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
                             {!isForumEnabled ? (
                                <Alert variant="destructive" className="max-w-md mx-auto">
                                    <ShieldAlert className="h-4 w-4" />
                                    <AlertTitle>Forum Disabled</AlertTitle>
                                    <AlertDescription>The Hall of Whispers is currently disabled for students.</AlertDescription>
                                </Alert>
                             ) : isLoading ? (
                                <div className="space-y-4">
                                    <Skeleton className="h-16 w-full" />
                                    <Skeleton className="h-16 w-full" />
                                    <Skeleton className="h-16 w-full" />
                                </div>
                            ) : topics.length === 0 ? (
                                <div className="text-center py-10">
                                    <p className="text-muted-foreground">The Hall of Whispers is quiet. Be the first to start a conversation!</p>
                                </div>
                            ) : (
                                <Accordion type="multiple" className="w-full">
                                    {topics.map(topic => (
                                        <AccordionItem value={topic.id} key={topic.id}>
                                            <div className={cn("flex items-center w-full", !topic.isApproved && !topic.isTeacher && "bg-yellow-100 dark:bg-yellow-900/50")}>
                                                <AccordionTrigger className="text-lg flex-grow hover:no-underline">
                                                    <div className="text-left">
                                                        <p className="font-bold flex items-center gap-2">
                                                            {topic.title}
                                                            {!topic.isApproved && !topic.isTeacher && <span className="text-xs text-yellow-600 font-bold">(Pending Approval)</span>}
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
                                                <div className="flex items-center gap-2 pr-4">
                                                     {!topic.isApproved && !topic.isTeacher && (
                                                         <>
                                                            <Button size="icon" className="h-7 w-7 bg-green-600 hover:bg-green-700" onClick={() => handleApproval(`teachers/${mainTeacherUid}/forumTopics`, topic.id, true)} disabled={isProcessing === topic.id}>
                                                                {isProcessing === topic.id ? <Loader2 className="h-4 w-4 animate-spin"/> : <Check className="h-4 w-4" />}
                                                            </Button>
                                                            <Button size="icon" variant="destructive" className="h-7 w-7" onClick={() => handleApproval(`teachers/${mainTeacherUid}/forumTopics`, topic.id, false)} disabled={isProcessing === topic.id}>
                                                                {isProcessing === topic.id ? <Loader2 className="h-4 w-4 animate-spin"/> : <X className="h-4 w-4" />}
                                                            </Button>
                                                        </>
                                                    )}
                                                    <Button variant="ghost" size="icon" onClick={() => router.push(`/teacher/forum/edit/${topic.id}`)}>
                                                        <Edit className="h-4 w-4" />
                                                    </Button>
                                                     <Button variant="ghost" size="icon" onClick={() => handleDeleteTopic(topic.id)} disabled={isDeleting === topic.id}>
                                                        {isDeleting === topic.id ? <Loader2 className="h-4 w-4 animate-spin"/> : <Trash2 className="h-4 w-4 text-destructive" />}
                                                    </Button>
                                                </div>
                                            </div>
                                            <AccordionContent className={cn(topic.isTeacher ? 'bg-blue-100/50 dark:bg-blue-900/30 border-blue-300' : 'bg-secondary/30', "p-4 border-b")}>
                                                 <TopicReplies
                                                    teacherUid={mainTeacherUid!}
                                                    topic={topic}
                                                    user={user}
                                                    isTeacher={true}
                                                    characterName={teacherData?.characterName || teacherData?.name || 'Guild Leader'}
                                                />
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
