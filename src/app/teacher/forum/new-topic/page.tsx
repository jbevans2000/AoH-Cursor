
'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, addDoc, serverTimestamp, doc, getDoc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { Teacher } from '@/lib/data';

import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ArrowLeft, Loader2, Save } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import RichTextEditor from '@/components/teacher/rich-text-editor';
import type { Editor as TinyMCEEditor } from 'tinymce';

export default function NewTopicPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [user, setUser] = useState<User | null>(null);
    const [teacher, setTeacher] = useState<Teacher | null>(null);
    const [teacherUidToUse, setTeacherUidToUse] = useState<string | null>(null);

    const [title, setTitle] = useState('');
    const [content, setContent] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    
    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const teacherDocRef = doc(db, 'teachers', currentUser.uid);
                const teacherDocSnap = await getDoc(teacherDocRef);
                if (teacherDocSnap.exists()) {
                    const data = teacherDocSnap.data() as Teacher;
                    setTeacher(data);
                    if (data.accountType === 'co-teacher' && data.mainTeacherUid) {
                        setTeacherUidToUse(data.mainTeacherUid);
                    } else {
                        setTeacherUidToUse(currentUser.uid);
                    }
                }
            } else {
                router.push('/teacher/login');
            }
        });
        return () => unsubscribe();
    }, [router]);

    const handleSave = async () => {
        if (!title.trim()) {
            toast({ variant: 'destructive', title: 'Missing Title', description: 'Please provide a title for your topic.' });
            return;
        }
        if (!user || !teacherUidToUse) {
            toast({ variant: 'destructive', title: 'Authentication Error', description: 'Could not identify the user.' });
            return;
        }

        setIsSaving(true);
        try {
            const topicsRef = collection(db, 'teachers', teacherUidToUse, 'forumTopics');
            await addDoc(topicsRef, {
                title,
                content,
                creatorUid: user.uid,
                creatorName: teacher?.name || 'Guild Leader',
                isTeacher: true,
                createdAt: serverTimestamp(),
                lastReplyAt: serverTimestamp(),
                replyCount: 0,
                isPinned: false,
                isLocked: false,
            });
            toast({ title: 'Topic Created!', description: 'Your new topic has been posted.' });
            router.push('/teacher/forum');
        } catch (error) {
            console.error(error);
            toast({ variant: 'destructive', title: 'Error', description: 'Could not save your topic.' });
        } finally {
            setIsSaving(false);
        }
    };

    return (
         <div 
            className="flex min-h-screen w-full flex-col bg-cover bg-center"
            style={{ backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2Fenvato-labs-ai-a78eccd5-9dd1-4ce7-bad4-44d11234177c.jpg?alt=media&token=bfe048b0-1e6c-4281-9d4e-523263132966')`}}
        >
            <TeacherHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-4xl mx-auto space-y-6">
                     <Button variant="outline" onClick={() => router.push('/teacher/forum')} className="bg-background/80">
                        <ArrowLeft className="mr-2 h-4 w-4" /> Back to The Hall of Whispers
                    </Button>
                    <Card className="bg-card/80 backdrop-blur-sm">
                        <CardHeader>
                            <CardTitle>Create New Topic</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                             <div className="space-y-2">
                                <Label htmlFor="title">Topic Title</Label>
                                <Input 
                                    id="title" 
                                    value={title} 
                                    onChange={(e) => setTitle(e.target.value)} 
                                    placeholder="e.g., Week 3 Quest Discussion"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label>Topic Content</Label>
                                <RichTextEditor value={content} onChange={setContent} />
                            </div>
                        </CardContent>
                        <CardFooter className="justify-end">
                            <Button onClick={handleSave} disabled={isSaving || !title.trim()}>
                                {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Save className="mr-2 h-4 w-4"/>}
                                Post Topic
                            </Button>
                        </CardFooter>
                    </Card>
                </div>
            </main>
        </div>
    );
}
