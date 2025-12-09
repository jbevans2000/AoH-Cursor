
'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, addDoc, serverTimestamp, doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { Student, Teacher } from '@/lib/data';

import { DashboardHeader } from '@/components/dashboard/header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ArrowLeft, Loader2, Save, ShieldAlert } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import RichTextEditor from '@/components/teacher/rich-text-editor';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

export default function NewStudentTopicPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [user, setUser] = useState<User | null>(null);
    const [student, setStudent] = useState<Student | null>(null);
    const [teacher, setTeacher] = useState<Teacher | null>(null);
    const [teacherUid, setTeacherUid] = useState<string | null>(null);

    const [title, setTitle] = useState('');
    const [content, setContent] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    
    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const metaRef = doc(db, 'students', currentUser.uid);
                const metaSnap = await getDoc(metaRef);
                if (metaSnap.exists()) {
                    const foundTeacherUid = metaSnap.data().teacherUid;
                    setTeacherUid(foundTeacherUid);
                    
                    const studentRef = doc(db, 'teachers', foundTeacherUid, 'students', currentUser.uid);
                    const unsubStudent = onSnapshot(studentRef, (doc) => setStudent(doc.data() as Student));
                    
                    const teacherRef = doc(db, 'teachers', foundTeacherUid);
                    const unsubTeacher = onSnapshot(teacherRef, (doc) => setTeacher(doc.data() as Teacher));

                    return () => {
                        unsubStudent();
                        unsubTeacher();
                    }
                } else {
                    router.push('/dashboard');
                }
            } else {
                router.push('/');
            }
        });
        return () => unsubscribe();
    }, [router]);

    const handleSave = async () => {
        if (!title.trim()) {
            toast({ variant: 'destructive', title: 'Missing Title', description: 'Please provide a title for your topic.' });
            return;
        }
        if (!user || !teacherUid || !student) {
            toast({ variant: 'destructive', title: 'Error', description: 'Could not identify user.' });
            return;
        }

        setIsSaving(true);
        try {
            const topicsRef = collection(db, 'teachers', teacherUid, 'forumTopics');
            await addDoc(topicsRef, {
                title,
                content,
                creatorUid: user.uid,
                creatorName: student.characterName,
                isTeacher: false, // Student replying
                createdAt: serverTimestamp(),
                lastReplyAt: serverTimestamp(),
                replyCount: 0,
            });
            toast({ title: 'Topic Posted!', description: 'Your topic is now live in the Hall of Whispers.' });
            router.push('/dashboard/forum');
        } catch (error) {
            console.error(error);
            toast({ variant: 'destructive', title: 'Error', description: 'Could not post your topic.' });
        } finally {
            setIsSaving(false);
        }
    };
    
    const canStudentsCreateTopics = teacher?.canStudentsCreateTopics ?? true;

    if (!canStudentsCreateTopics) {
        return (
             <div className="flex min-h-screen w-full flex-col">
                <DashboardHeader />
                 <main className="flex-1 p-4 md:p-6 lg:p-8 flex items-center justify-center">
                    <Card className="text-center max-w-lg">
                        <CardHeader>
                            <Alert variant="destructive">
                                <ShieldAlert className="h-4 w-4"/>
                                <AlertTitle>Permission Denied</AlertTitle>
                                <AlertDescription>
                                    Your Guild Leader has disabled topic creation for students. You can only reply to existing topics.
                                </AlertDescription>
                            </Alert>
                        </CardHeader>
                        <CardContent>
                            <Button onClick={() => router.push('/dashboard/forum')}>Return to Forum</Button>
                        </CardContent>
                    </Card>
                </main>
            </div>
        )
    }

    return (
        <div 
            className="flex min-h-screen w-full flex-col bg-cover bg-center"
            style={{ backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2Fenvato-labs-ai-a78eccd5-9dd1-4ce7-bad4-44d11234177c.jpg?alt=media&token=bfe048b0-1e6c-4281-9d4e-523263132966')`}}
        >
            <DashboardHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-4xl mx-auto space-y-6">
                     <Button variant="outline" onClick={() => router.push('/dashboard/forum')} className="bg-background/80">
                        <ArrowLeft className="mr-2 h-4 w-4" /> Back to The Hall of Whispers
                    </Button>
                    <Card className="bg-card/80 backdrop-blur-sm">
                        <CardHeader>
                            <CardTitle>Start a New Discussion</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                             <div className="space-y-2">
                                <Label htmlFor="title">Topic Title</Label>
                                <Input 
                                    id="title" 
                                    value={title} 
                                    onChange={(e) => setTitle(e.target.value)} 
                                    placeholder="e.g., Help with Chapter 3 Quest"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label>Content</Label>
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
