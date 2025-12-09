
'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { ForumTopic, Student } from '@/lib/data';

import { DashboardHeader } from '@/components/dashboard/header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { Loader2, ArrowLeft, Save } from 'lucide-react';
import { updateForumTopic } from '@/ai/flows/manage-forum';

export default function EditStudentTopicPage() {
    const router = useRouter();
    const params = useParams();
    const topicId = params.id as string;
    const { toast } = useToast();
    const [user, setUser] = useState<User | null>(null);
    const [mainTeacherUid, setMainTeacherUid] = useState<string | null>(null);
    const [topic, setTopic] = useState<ForumTopic | null>(null);
    const [title, setTitle] = useState('');
    const [content, setContent] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [isAuthorized, setIsAuthorized] = useState(false);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const studentMetaRef = doc(db, 'students', currentUser.uid);
                const studentMetaSnap = await getDoc(studentMetaRef);
                if (studentMetaSnap.exists()) {
                    setMainTeacherUid(studentMetaSnap.data().teacherUid);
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
        if (!mainTeacherUid || !topicId || !user) return;

        const fetchTopic = async () => {
            setIsLoading(true);
            try {
                const topicRef = doc(db, 'teachers', mainTeacherUid, 'forumTopics', topicId);
                const topicSnap = await getDoc(topicRef);
                if (topicSnap.exists()) {
                    const topicData = { id: topicSnap.id, ...topicSnap.data() } as ForumTopic;
                    
                    if (topicData.creatorUid === user.uid) {
                         setIsAuthorized(true);
                         setTopic(topicData);
                         setTitle(topicData.title);
                         setContent(topicData.content);
                    } else {
                        setIsAuthorized(false);
                         toast({ variant: 'destructive', title: 'Unauthorized', description: "You can only edit your own topics." });
                         router.back();
                    }

                } else {
                    toast({ variant: 'destructive', title: 'Not Found' });
                    router.back();
                }
            } catch (error) {
                console.error("Error fetching topic:", error);
                 toast({ variant: 'destructive', title: 'Error', description: 'Could not load the topic for editing.' });
            } finally {
                setIsLoading(false);
            }
        };
        fetchTopic();
    }, [mainTeacherUid, topicId, user, router, toast]);

    const handleSave = async () => {
        if (!mainTeacherUid || !topicId || !title.trim()) return;
        setIsSaving(true);
        try {
            const result = await updateForumTopic({
                teacherUid: mainTeacherUid,
                topicId,
                title,
                content,
            });
            if (result.success) {
                toast({ title: 'Topic Updated' });
                router.back();
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Save Failed', description: error.message });
        } finally {
            setIsSaving(false);
        }
    };
    
    if (isLoading || !isAuthorized) {
        return (
            <div className="flex min-h-screen w-full flex-col">
                <DashboardHeader />
                <main className="flex-1 p-8"><Loader2 className="h-12 w-12 animate-spin" /></main>
            </div>
        )
    }

    return (
        <div className="flex min-h-screen w-full flex-col bg-muted/40">
            <DashboardHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-2xl mx-auto space-y-6">
                    <Button variant="outline" onClick={() => router.back()}>
                        <ArrowLeft className="mr-2 h-4 w-4" /> Back to Forum
                    </Button>
                    <Card>
                        <CardHeader>
                            <CardTitle>Edit Topic</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="space-y-2">
                                <Label htmlFor="title">Topic Title</Label>
                                <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="content">Content (Optional)</Label>
                                <Textarea id="content" value={content} onChange={(e) => setContent(e.target.value)} rows={8} />
                            </div>
                        </CardContent>
                        <CardFooter className="flex justify-end">
                             <Button onClick={handleSave} disabled={isSaving}>
                                {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Save className="mr-2 h-4 w-4" />}
                                Save Changes
                            </Button>
                        </CardFooter>
                    </Card>
                </div>
            </main>
        </div>
    )
}
